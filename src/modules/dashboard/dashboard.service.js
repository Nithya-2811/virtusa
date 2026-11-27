import { queryOne, queryAll } from '../../db/database.js';
import { mediationAdapter } from '../../adapters/mediation.adapter.js';

// Fast in-memory cache simulating Redis
const dashboardCache = new Map(); // connectionId -> { data, cachedAt }

export class DashboardService {
    async getDashboard(connectionId) {
        const cached = dashboardCache.get(connectionId);
        const degradation = mediationAdapter.checkDegradation();

        // Check if connection exists
        const conn = queryOne(`
            SELECT c.*, a.account_type, a.balance, a.id as account_id
            FROM connections c
            JOIN accounts a ON c.account_id = a.id
            WHERE c.id = ?
        `, [connectionId]);

        if (!conn) {
            throw { status: 404, message: 'Connection not found' };
        }

        // Active subscription and plan
        const sub = queryOne(`
            SELECT s.*, p.code as plan_code, p.name as plan_name, p.price as plan_price,
                   p.data_mb, p.voice_min, p.sms, p.validity_days,
                   pending_p.name as pending_plan_name
            FROM subscriptions s
            JOIN plans p ON s.plan_id = p.id
            LEFT JOIN plans pending_p ON s.pending_plan_id = pending_p.id
            WHERE s.connection_id = ? AND s.status = 'ACTIVE'
            ORDER BY s.created_at DESC LIMIT 1
        `, [connectionId]);

        // Fetch usage buckets (plan and addon buckets separated as per FR-07)
        let buckets = [];
        if (sub) {
            const rawBuckets = queryAll(`
                SELECT ub.*, 
                       ROUND((ub.used / ub.allowance) * 100, 1) as percent
                FROM usage_buckets ub
                WHERE ub.subscription_id = ?
                ORDER BY ub.source ASC, ub.type ASC
            `, [sub.id]);

            buckets = rawBuckets.map(b => ({
                id: b.id,
                type: b.type,
                source: b.source, // 'plan' or 'addon' (FR-07 separate bars)
                used: b.used,
                allowance: b.allowance,
                percent: Math.min(100, b.percent || 0),
                validTill: b.valid_till
            }));
        }

        // Bills info (for postpaid)
        let currentBill = null;
        if (conn.account_type === 'postpaid') {
            currentBill = queryOne(`
                SELECT id, amount, due_date, status, cycle_start, cycle_end, overdue_days
                FROM bills
                WHERE account_id = ?
                ORDER BY cycle_end DESC LIMIT 1
            `, [conn.account_id]);
        }

        // Active usage cap for family members (FR-08)
        const cap = queryOne(`
            SELECT * FROM usage_caps WHERE member_connection_id = ?
        `, [connectionId]);

        const dashboardData = {
            connection: {
                id: conn.id,
                msisdn: conn.msisdn,
                role: conn.role,
                simStatus: conn.sim_status,
                dataRestricted: Boolean(conn.data_restricted),
                altContact: conn.alt_contact
            },
            account: {
                id: conn.account_id,
                accountType: conn.account_type,
                balance: conn.account_type === 'prepaid' ? conn.balance : null,
                currentBill: currentBill
            },
            plan: sub ? {
                id: sub.plan_id,
                name: sub.plan_name,
                code: sub.plan_code,
                price: sub.plan_price,
                startDate: sub.start_date,
                validTill: sub.end_date,
                pendingPlan: sub.pending_plan_name ? {
                    name: sub.pending_plan_name,
                    effectiveFrom: sub.effective_from
                } : null
            } : null,
            buckets, // Plan and add-on buckets appear as separate bars (FR-07)
            familyCap: cap ? {
                dataCapMb: cap.data_cap_mb,
                period: cap.period
            } : null,
            degradationBanner: degradation.banner, // "Usage as of HH:MM" if delayed > 15m
            lastUpdated: degradation.lastUpdated,
            cached: false
        };

        // Update in-memory cache
        dashboardCache.set(connectionId, {
            data: dashboardData,
            cachedAt: Date.now()
        });

        return dashboardData;
    }

    invalidateCache(connectionId) {
        dashboardCache.delete(connectionId);
    }
}

export const dashboardService = new DashboardService();
