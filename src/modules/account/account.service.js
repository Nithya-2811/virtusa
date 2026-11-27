import { queryOne, queryAll, execute } from '../../db/database.js';
import { auditService } from '../audit/audit.service.js';

export class AccountService {
    // GET /accounts/me
    async getMyAccount(user) {
        const account = queryOne(`
            SELECT a.*, c.name as customer_name, c.email as customer_email, c.type as customer_type
            FROM accounts a
            JOIN customers c ON a.customer_id = c.id
            WHERE a.id = ?
        `, [user.accountId]);

        if (!account) {
            throw { status: 404, message: 'Account not found' };
        }

        const connections = queryAll(`
            SELECT c.*, p.name as current_plan_name, p.code as current_plan_code
            FROM connections c
            LEFT JOIN subscriptions s ON c.id = s.connection_id AND s.status = 'ACTIVE'
            LEFT JOIN plans p ON s.plan_id = p.id
            WHERE c.account_id = ?
        `, [user.accountId]);

        return {
            account,
            connections: user.role === 'AccountOwner' || user.role === 'Admin'
                ? connections
                : connections.filter(c => c.id === user.connectionId)
        };
    }

    // GET /connections
    async getConnections(user) {
        if (user.role === 'AccountOwner' || user.role === 'Admin') {
            return queryAll(`
                SELECT c.*, p.name as current_plan_name, p.price as current_plan_price,
                       s.id as subscription_id, s.end_date as cycle_end
                FROM connections c
                LEFT JOIN subscriptions s ON c.id = s.connection_id AND s.status = 'ACTIVE'
                LEFT JOIN plans p ON s.plan_id = p.id
                WHERE c.account_id = ?
            `, [user.accountId]);
        }

        // Subscriber / Member role can only see their own line
        return queryAll(`
            SELECT c.*, p.name as current_plan_name, p.price as current_plan_price,
                   s.id as subscription_id, s.end_date as cycle_end
            FROM connections c
            LEFT JOIN subscriptions s ON c.id = s.connection_id AND s.status = 'ACTIVE'
            LEFT JOIN plans p ON s.plan_id = p.id
            WHERE c.id = ? AND c.account_id = ?
        `, [user.connectionId, user.accountId]);
    }

    // POST /connections/{id}/invite (Owner only)
    async inviteMember(user, { msisdn, altContact = null }) {
        if (user.role !== 'AccountOwner' && user.role !== 'Admin') {
            throw { status: 403, message: 'Only account owners can invite or add family members' };
        }

        // Check if MSISDN already in use
        const existing = queryOne('SELECT id FROM connections WHERE msisdn = ?', [msisdn]);
        if (existing) {
            throw { status: 409, message: 'MSISDN is already registered' };
        }

        const newId = `conn-${Date.now()}`;
        execute(`
            INSERT INTO connections (id, account_id, msisdn, role, sim_status, activated_on, alt_contact)
            VALUES (?, ?, ?, 'member', 'ACTIVE', date('now'), ?)
        `, [newId, user.accountId, msisdn, altContact]);

        auditService.log({
            actorId: user.customerId,
            role: user.role,
            action: 'INVITE_MEMBER_CONNECTION',
            entity: 'CONNECTION',
            afterVal: { connectionId: newId, msisdn }
        });

        return queryOne('SELECT * FROM connections WHERE id = ?', [newId]);
    }

    // DELETE /connections/{id} (Owner only)
    async removeMember(user, connectionId) {
        if (user.role !== 'AccountOwner' && user.role !== 'Admin') {
            throw { status: 403, message: 'Only account owners can remove member connections' };
        }

        const conn = queryOne('SELECT * FROM connections WHERE id = ? AND account_id = ?', [connectionId, user.accountId]);
        if (!conn) {
            throw { status: 404, message: 'Connection not found in your account' };
        }

        if (conn.role === 'owner') {
            throw { status: 400, message: 'Cannot remove primary owner connection' };
        }

        execute('DELETE FROM connections WHERE id = ?', [connectionId]);

        auditService.log({
            actorId: user.customerId,
            role: user.role,
            action: 'REMOVE_MEMBER_CONNECTION',
            entity: 'CONNECTION',
            beforeVal: conn
        });

        return { success: true, message: 'Member connection removed' };
    }

    // Validate authorization for connection access
    validateConnectionAccess(user, connectionId) {
        const conn = queryOne('SELECT * FROM connections WHERE id = ?', [connectionId]);
        if (!conn) {
            throw { status: 404, message: 'Connection not found' };
        }

        // Staff / Admin bypass
        if (['Agent', 'Supervisor', 'ProductManager', 'Admin'].includes(user.role)) {
            return conn;
        }

        // Must be in user's account
        if (conn.account_id !== user.accountId) {
            throw { status: 403, message: 'Access denied: Connection belongs to a different account' };
        }

        // If member role, must be their own connection
        if (user.role !== 'AccountOwner' && conn.id !== user.connectionId) {
            throw { status: 403, message: 'Access denied: Subscribers can only view and manage their own connection' };
        }

        return conn;
    }
}

export const accountService = new AccountService();
