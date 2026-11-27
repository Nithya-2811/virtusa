import { queryOne, queryAll, execute, transaction } from '../../db/database.js';
import { auditService } from '../audit/audit.service.js';
import { smsAdapter } from '../../adapters/sms.adapter.js';

const DEFAULT_GOODWILL_THRESHOLD = 50.0; // Over $50 requires supervisor approval (AC-08)

export class AgentService {
    // Mask PII: 9876543210 -> 98XXXXX210, john.doe@email.com -> j***e@email.com
    maskPii(str, type = 'phone') {
        if (!str) return '';
        if (type === 'phone') {
            return str.replace(/^(\d{2})\d+(\d{3})$/, '$1XXXXX$2');
        }
        if (type === 'email') {
            return str.replace(/^(.{1,2})(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.max(2, b.length))}${c}`);
        }
        return str;
    }

    // Agent Unmask Action (Logged in AuditLog)
    async unmaskPii(staffUser, { customerId, field, ip = '127.0.0.1' }) {
        const cust = queryOne('SELECT * FROM customers WHERE id = ?', [customerId]);
        if (!cust) throw { status: 404, message: 'Customer not found' };

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'UNMASK_CUSTOMER_PII',
            entity: 'CUSTOMER',
            ip,
            afterVal: { customerId, unmaskedField: field }
        });

        return {
            customerId,
            field,
            unmaskedValue: cust[field] || 'N/A'
        };
    }

    // Customer 360 Search by MSISDN, Name, or Ticket Number
    async searchCustomer(query, { unmask = false, staffUser = null } = {}) {
        if (!query || !query.trim()) return [];

        const term = `%${query.trim()}%`;
        const customers = queryAll(`
            SELECT DISTINCT c.id, c.name, c.email, c.type, c.status, c.created_at,
                   conn.msisdn, conn.id as primary_connection_id, conn.role as conn_role,
                   acc.id as account_id, acc.account_type, acc.balance
            FROM customers c
            JOIN accounts acc ON c.id = acc.customer_id
            JOIN connections conn ON acc.id = conn.account_id
            LEFT JOIN tickets t ON c.id = t.customer_id
            WHERE conn.msisdn LIKE ? 
               OR c.name LIKE ? 
               OR c.email LIKE ? 
               OR t.ticket_number LIKE ?
            LIMIT 20
        `, [term, term, term, term]);

        return customers.map(c => ({
            ...c,
            msisdn: unmask ? c.msisdn : this.maskPii(c.msisdn, 'phone'),
            email: unmask ? c.email : this.maskPii(c.email, 'email'),
            isMasked: !unmask
        }));
    }

    // Customer 360 Full Profile
    async getCustomer360(customerId, { unmask = false, staffUser = null } = {}) {
        const customer = queryOne('SELECT * FROM customers WHERE id = ?', [customerId]);
        if (!customer) throw { status: 404, message: 'Customer not found' };

        const accounts = queryAll('SELECT * FROM accounts WHERE customer_id = ?', [customerId]);
        const connections = queryAll(`
            SELECT c.*, s.id as subscription_id, p.name as plan_name, p.price as plan_price,
                   s.start_date, s.end_date
            FROM connections c
            JOIN accounts a ON c.account_id = a.id
            LEFT JOIN subscriptions s ON c.id = s.connection_id AND s.status = 'ACTIVE'
            LEFT JOIN plans p ON s.plan_id = p.id
            WHERE a.customer_id = ?
        `, [customerId]);

        const primaryConnId = connections[0]?.id;

        // Fetch usage buckets for active connection
        const buckets = primaryConnId ? queryAll(`
            SELECT ub.*, ROUND((ub.used / ub.allowance) * 100, 1) as percent
            FROM usage_buckets ub
            JOIN subscriptions s ON ub.subscription_id = s.id
            WHERE s.connection_id = ? AND s.status = 'ACTIVE'
        `, [primaryConnId]) : [];

        // Bills
        const bills = accounts.length > 0 ? queryAll(`
            SELECT * FROM bills WHERE account_id = ? ORDER BY cycle_end DESC LIMIT 6
        `, [accounts[0].id]) : [];

        // Payments
        const payments = accounts.length > 0 ? queryAll(`
            SELECT * FROM payments WHERE account_id = ? ORDER BY created_at DESC LIMIT 10
        `, [accounts[0].id]) : [];

        // Tickets
        const tickets = queryAll(`
            SELECT * FROM tickets WHERE customer_id = ? ORDER BY created_at DESC LIMIT 10
        `, [customerId]);

        // Service Requests
        const serviceRequests = primaryConnId ? queryAll(`
            SELECT * FROM service_requests WHERE connection_id = ? ORDER BY created_at DESC LIMIT 10
        `, [primaryConnId]) : [];

        // Goodwill history
        const goodwillCredits = primaryConnId ? queryAll(`
            SELECT * FROM goodwill_credits WHERE connection_id = ? ORDER BY created_at DESC
        `, [primaryConnId]) : [];

        // Interaction timeline from AuditLog
        const timeline = queryAll(`
            SELECT * FROM audit_logs 
            WHERE actor_id = ? OR entity = 'CUSTOMER' OR on_behalf_of = ?
            ORDER BY timestamp DESC LIMIT 25
        `, [customerId, customerId]);

        return {
            customer: {
                ...customer,
                email: unmask ? customer.email : this.maskPii(customer.email, 'email'),
                isMasked: !unmask
            },
            accounts,
            connections: connections.map(conn => ({
                ...conn,
                msisdn: unmask ? conn.msisdn : this.maskPii(conn.msisdn, 'phone'),
                altContact: unmask ? conn.alt_contact : this.maskPii(conn.alt_contact, 'phone')
            })),
            buckets,
            bills,
            payments,
            tickets,
            serviceRequests,
            goodwillCredits,
            timeline
        };
    }

    // POST /goodwill { connection_id, amount, reason } (AC-08)
    async applyGoodwillCredit(staffUser, { connectionId, amount, reason }) {
        if (!connectionId || !amount || amount <= 0 || !reason) {
            throw { status: 400, message: 'connection_id, amount, and reason are required' };
        }

        const conn = queryOne('SELECT c.*, a.id as account_id, a.customer_id, a.account_type FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.id = ?', [connectionId]);
        if (!conn) throw { status: 404, message: 'Connection not found' };

        const creditAmount = parseFloat(amount);
        const goodwillId = `gw-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

        // Get configurable threshold from database or default ($50)
        const thresholdCfg = queryOne("SELECT value FROM system_config WHERE key = 'GOODWILL_APPROVAL_THRESHOLD'");
        const threshold = thresholdCfg ? parseFloat(thresholdCfg.value) : DEFAULT_GOODWILL_THRESHOLD;

        // AC-08: If amount > threshold, status = PendingApproval and appears in supervisor queue
        if (creditAmount > threshold) {
            execute(`
                INSERT INTO goodwill_credits (id, connection_id, amount, reason, status, agent_id)
                VALUES (?, ?, ?, ?, 'PendingApproval', ?)
            `, [goodwillId, connectionId, creditAmount, reason, staffUser.staffId]);

            auditService.log({
                actorId: staffUser.staffId,
                role: staffUser.role,
                action: 'GOODWILL_CREDIT_SUBMITTED_FOR_APPROVAL',
                entity: 'GOODWILL',
                onBehalfOf: conn.customer_id,
                afterVal: { goodwillId, amount: creditAmount, threshold, status: 'PendingApproval' }
            });

            return {
                id: goodwillId,
                amount: creditAmount,
                status: 'PendingApproval', // AC-08!
                threshold,
                message: `Credit amount of $${creditAmount.toFixed(2)} exceeds agent limit ($${threshold.toFixed(2)}). Request queued for Supervisor approval.`
            };
        }

        // Amount <= threshold: Applied immediately
        transaction((db) => {
            db.prepare(`
                INSERT INTO goodwill_credits (id, connection_id, amount, reason, status, agent_id, approver_id)
                VALUES (?, ?, ?, ?, 'Approved', ?, ?)
            `).run(goodwillId, connectionId, creditAmount, reason, staffUser.staffId, staffUser.staffId);

            if (conn.account_type === 'prepaid') {
                db.prepare("UPDATE accounts SET balance = balance + ?, updated_at = datetime('now') WHERE id = ?")
                    .run(creditAmount, conn.account_id);
            }
        });

        await smsAdapter.send(
            conn.msisdn,
            `Customer Care Goodwill Credit: $${creditAmount.toFixed(2)} has been credited to your account. Reason: ${reason}.`,
            'NOTIFICATION'
        );

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: 'GOODWILL_CREDIT_APPLIED_IMMEDIATELY',
            entity: 'GOODWILL',
            onBehalfOf: conn.customer_id,
            afterVal: { goodwillId, amount: creditAmount, status: 'Approved' }
        });

        return {
            id: goodwillId,
            amount: creditAmount,
            status: 'Approved',
            message: `Goodwill credit of $${creditAmount.toFixed(2)} applied immediately.`
        };
    }

    // POST /goodwill/{id}/decision (Supervisor only, agent cannot self-approve)
    async decideGoodwillCredit(staffUser, goodwillId, { decision, decisionReason = '' }) {
        if (!['Approved', 'Rejected'].includes(decision)) {
            throw { status: 400, message: 'Decision must be Approved or Rejected' };
        }

        const credit = queryOne('SELECT * FROM goodwill_credits WHERE id = ?', [goodwillId]);
        if (!credit) throw { status: 404, message: 'Goodwill request not found' };

        if (credit.status !== 'PendingApproval') {
            throw { status: 400, message: `Request is already in status '${credit.status}'` };
        }

        // Business rule: An agent cannot approve their own request!
        if (credit.agent_id === staffUser.staffId) {
            throw { status: 403, message: 'Conflict of Interest: Agents and supervisors cannot approve their own credit requests.' };
        }

        // Must be Supervisor or Admin
        if (staffUser.role !== 'Supervisor' && staffUser.role !== 'Admin') {
            throw { status: 403, message: 'Only Supervisors and Administrators can approve goodwill credits exceeding threshold.' };
        }

        const conn = queryOne('SELECT c.*, a.id as account_id, a.account_type FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.id = ?', [credit.connection_id]);

        if (decision === 'Approved') {
            transaction((db) => {
                db.prepare(`
                    UPDATE goodwill_credits 
                    SET status = 'Approved', approver_id = ?, decision_reason = ?, updated_at = datetime('now')
                    WHERE id = ?
                `).run(staffUser.staffId, decisionReason, goodwillId);

                if (conn && conn.account_type === 'prepaid') {
                    db.prepare("UPDATE accounts SET balance = balance + ?, updated_at = datetime('now') WHERE id = ?")
                        .run(credit.amount, conn.account_id);
                }
            });

            if (conn) {
                await smsAdapter.send(
                    conn.msisdn,
                    `Supervisor Approved: Goodwill credit of $${credit.amount.toFixed(2)} has been credited to your account.`,
                    'NOTIFICATION'
                );
            }
        } else {
            execute(`
                UPDATE goodwill_credits 
                SET status = 'Rejected', approver_id = ?, decision_reason = ?, updated_at = datetime('now')
                WHERE id = ?
            `, [staffUser.staffId, decisionReason, goodwillId]);
        }

        auditService.log({
            actorId: staffUser.staffId,
            role: staffUser.role,
            action: `GOODWILL_CREDIT_${decision.toUpperCase()}`,
            entity: 'GOODWILL',
            afterVal: { goodwillId, decision, approverId: staffUser.staffId }
        });

        return {
            id: goodwillId,
            status: decision,
            decisionReason,
            message: `Goodwill request ${decision.toLowerCase()} by supervisor.`
        };
    }

    // GET /goodwill/queue (Supervisor Queue for pending requests)
    async getGoodwillQueue() {
        return queryAll(`
            SELECT gw.*, c.msisdn, su.name as requested_by_agent_name
            FROM goodwill_credits gw
            JOIN connections c ON gw.connection_id = c.id
            JOIN staff_users su ON gw.agent_id = su.id
            WHERE gw.status = 'PendingApproval'
            ORDER BY gw.created_at ASC
        `);
    }
}

export const agentService = new AgentService();
