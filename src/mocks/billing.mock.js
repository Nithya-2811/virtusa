import { queryOne, queryAll, execute } from '../db/database.js';

export const billingMock = {
    async getAccountBalance(accountId) {
        const acc = queryOne('SELECT balance, account_type FROM accounts WHERE id = ?', [accountId]);
        return acc ? acc.balance : 0;
    },

    async getOverdueInfo(accountId) {
        const overdueBill = queryOne(`
            SELECT id, amount, due_date, overdue_days, status 
            FROM bills 
            WHERE account_id = ? AND status = 'OVERDUE' 
            ORDER BY overdue_days DESC LIMIT 1
        `, [accountId]);

        if (overdueBill) {
            return {
                hasOverdue: true,
                maxOverdueDays: overdueBill.overdue_days,
                overdueAmount: overdueBill.amount,
                billId: overdueBill.id
            };
        }
        return { hasOverdue: false, maxOverdueDays: 0, overdueAmount: 0, billId: null };
    },

    async recordPayment(accountId, amount) {
        const acc = queryOne('SELECT id, balance, account_type FROM accounts WHERE id = ?', [accountId]);
        if (!acc) throw new Error('Account not found');

        if (acc.account_type === 'prepaid') {
            execute('UPDATE accounts SET balance = balance + ?, updated_at = datetime(\'now\') WHERE id = ?', [amount, accountId]);
        } else {
            // Settle oldest unpaid or overdue bills first
            const bills = queryAll(`
                SELECT id, amount FROM bills 
                WHERE account_id = ? AND status IN ('ISSUED', 'OVERDUE') 
                ORDER BY cycle_end ASC
            `, [accountId]);

            let rem = amount;
            for (const b of bills) {
                if (rem >= b.amount) {
                    execute("UPDATE bills SET status = \'PAID\', overdue_days = 0, updated_at = datetime(\'now\') WHERE id = ?", [b.id]);
                    rem -= b.amount;
                }
            }
        }
        return { success: true };
    }
};
