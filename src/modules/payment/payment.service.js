import crypto from 'node:crypto';
import fs from 'node:fs';
import { queryOne, queryAll, execute, transaction } from '../../db/database.js';
import { paymentAdapter } from '../../adapters/payment.adapter.js';
import { billingAdapter } from '../../adapters/billing.adapter.js';
import { generateBillPdf } from '../../utils/pdf-generator.js';
import { auditService } from '../audit/audit.service.js';
import { dashboardService } from '../dashboard/dashboard.service.js';

export class PaymentService {
    // POST /recharges { connection_id, amount, method }
    async recharge({ connectionId, amount, method = 'card', idempotencyKey = null, user }) {
        if (!connectionId || !amount || amount <= 0) {
            throw { status: 400, message: 'connection_id and valid amount are required' };
        }

        const conn = queryOne('SELECT c.*, a.id as account_id, a.customer_id FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.id = ?', [connectionId]);
        if (!conn) {
            throw { status: 404, message: 'Connection not found' };
        }

        const paymentKey = idempotencyKey || `recharge-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

        // 1. Process payment via adapter
        const chargeResult = await paymentAdapter.charge({
            amount: parseFloat(amount),
            paymentMethod: method
        });

        if (chargeResult.status !== 'SUCCESS') {
            throw {
                status: 400,
                message: `Payment failed: ${chargeResult.failureReason || 'Declined'}`
            };
        }

        // 2. Record payment
        const paymentId = `pay-${Date.now()}`;
        execute(`
            INSERT INTO payments (id, account_id, purpose, amount, gateway_ref, status, idempotency_key)
            VALUES (?, ?, 'recharge', ?, ?, 'SUCCESS', ?)
        `, [paymentId, conn.account_id, amount, chargeResult.gatewayRef, paymentKey]);

        // 3. Update account balance and record recharge
        transaction((db) => {
            db.prepare("UPDATE accounts SET balance = balance + ?, updated_at = datetime('now') WHERE id = ?")
                .run(parseFloat(amount), conn.account_id);

            const rechargeId = `rec-${Date.now()}`;
            db.prepare(`
                INSERT INTO recharges (id, connection_id, amount, payment_id, status)
                VALUES (?, ?, ?, ?, 'COMPLETED')
            `).run(rechargeId, connectionId, parseFloat(amount), paymentId);
        });

        dashboardService.invalidateCache(connectionId);

        auditService.log({
            actorId: user?.customerId || conn.customer_id,
            role: user?.role || 'Subscriber',
            action: 'RECHARGE_COMPLETED',
            entity: 'ACCOUNT',
            afterVal: { connectionId, amount, paymentId }
        });

        const updatedAccount = queryOne('SELECT balance FROM accounts WHERE id = ?', [conn.account_id]);

        return {
            success: true,
            rechargeAmount: parseFloat(amount),
            newBalance: updatedAccount.balance,
            gatewayRef: chargeResult.gatewayRef,
            message: `Recharge of $${parseFloat(amount).toFixed(2)} completed successfully.`
        };
    }

    // GET /bills?months=12
    async getBills(accountId, months = 12) {
        const monthsCount = Math.min(parseInt(months, 10) || 12, 12); // Maximum 12 months

        // Block requests looking beyond 12 months
        if (parseInt(months, 10) > 12) {
            throw {
                status: 400,
                message: 'Historical bill queries are restricted to the last 12 months under telecom data retention policy.'
            };
        }

        // 12 months threshold calculation
        const twelveMonthsAgo = new Date();
        twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - monthsCount);
        const cutoffDate = twelveMonthsAgo.toISOString().split('T')[0];

        const bills = queryAll(`
            SELECT * FROM bills 
            WHERE account_id = ? AND date(cycle_end) >= date(?)
            ORDER BY cycle_end DESC
        `, [accountId, cutoffDate]);

        return bills;
    }

    // GET /bills/{id}
    async getBillById(billId, accountId = null) {
        let sql = 'SELECT * FROM bills WHERE id = ?';
        const params = [billId];
        if (accountId) {
            sql += ' AND account_id = ?';
            params.push(accountId);
        }
        const bill = queryOne(sql, params);
        if (!bill) {
            throw { status: 404, message: 'Bill not found' };
        }

        // Verify if older than 12 months
        const billDate = new Date(bill.cycle_end);
        const twelveMonthsAgo = new Date();
        twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);
        if (billDate < twelveMonthsAgo) {
            throw { status: 403, message: 'Access denied: Bill is older than 12 months archive limit.' };
        }

        return bill;
    }

    // GET /bills/{id}/pdf
    async getBillPdf(billId, accountId = null) {
        const bill = await this.getBillById(billId, accountId);

        const account = queryOne('SELECT * FROM accounts WHERE id = ?', [bill.account_id]);
        const customer = queryOne('SELECT * FROM customers WHERE id = ?', [account.customer_id]);
        const connection = queryOne('SELECT * FROM connections WHERE account_id = ? AND role = \'owner\'', [bill.account_id])
            || queryOne('SELECT * FROM connections WHERE account_id = ?', [bill.account_id]);

        // Get usage records for itemized usage section of bill
        const usageRecords = connection ? queryAll(`
            SELECT * FROM usage_records 
            WHERE connection_id = ? AND date(started_at) >= date(?) AND date(started_at) <= date(?)
            ORDER BY started_at DESC LIMIT 20
        `, [connection.id, bill.cycle_start, bill.cycle_end]) : [];

        const pdfPath = await generateBillPdf({
            bill,
            customer,
            account,
            connection,
            usageRecords
        });

        return {
            filePath: pdfPath,
            fileName: `bill_${bill.id}.pdf`
        };
    }

    // POST /bills/{id}/pay
    async payBill({ billId, method = 'card', idempotencyKey = null, user }) {
        const bill = queryOne('SELECT * FROM bills WHERE id = ?', [billId]);
        if (!bill) {
            throw { status: 404, message: 'Bill not found' };
        }

        if (bill.status === 'PAID') {
            return { success: true, message: 'Bill is already paid', bill };
        }

        // Check if older than 12 months
        const billDate = new Date(bill.cycle_end);
        const twelveMonthsAgo = new Date();
        twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);
        if (billDate < twelveMonthsAgo) {
            throw { status: 400, message: 'Cannot pay archived bills older than 12 months' };
        }

        // Process payment
        const chargeResult = await paymentAdapter.charge({
            amount: bill.amount,
            paymentMethod: method
        });

        if (chargeResult.status !== 'SUCCESS') {
            throw { status: 400, message: `Payment failed: ${chargeResult.failureReason}` };
        }

        const paymentId = `pay-${Date.now()}`;
        execute(`
            INSERT INTO payments (id, account_id, purpose, amount, gateway_ref, status, idempotency_key)
            VALUES (?, ?, 'bill_payment', ?, ?, 'SUCCESS', ?)
        `, [paymentId, bill.account_id, bill.amount, chargeResult.gatewayRef, idempotencyKey]);

        // Mark bill paid
        execute(`
            UPDATE bills 
            SET status = 'PAID', overdue_days = 0, updated_at = datetime('now')
            WHERE id = ?
        `, [billId]);

        auditService.log({
            actorId: user?.customerId || bill.account_id,
            role: user?.role || 'Subscriber',
            action: 'BILL_PAID',
            entity: 'BILL',
            afterVal: { billId, amount: bill.amount, paymentId }
        });

        const updatedBill = queryOne('SELECT * FROM bills WHERE id = ?', [billId]);
        return {
            success: true,
            bill: updatedBill,
            message: `Bill of $${bill.amount.toFixed(2)} paid successfully`
        };
    }

    // Webhook receiver with HMAC signature verification
    async handleWebhook({ payload, signature }) {
        if (!signature || !paymentAdapter.verifySignature(payload, signature)) {
            throw { status: 401, message: 'Invalid webhook signature' };
        }

        const event = typeof payload === 'string' ? JSON.parse(payload) : payload;

        // Idempotency: verify if webhook event has already been processed
        const existing = queryOne('SELECT id FROM payments WHERE gateway_ref = ?', [event.gatewayRef]);
        if (existing) {
            return { received: true, duplicate: true };
        }

        // Process event
        return { received: true };
    }
}

export const paymentService = new PaymentService();
