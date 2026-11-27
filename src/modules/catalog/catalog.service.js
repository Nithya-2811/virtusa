import { queryAll, queryOne } from '../../db/database.js';
import { eligibilityEngine } from './eligibility.engine.js';

export class CatalogService {
    // GET /plans with filtering and AC-07 launch date enforcement
    async getPlans({
        type,
        validity,
        minData,
        maxData,
        minPrice,
        maxPrice,
        sort = 'price_asc',
        includeScheduled = false
    } = {}) {
        let sql = `
            SELECT * FROM plans 
            WHERE 1=1
        `;
        const params = [];

        // AC-07: For standard public/subscriber catalog query, only show status = ACTIVE AND launch_date <= datetime('now')
        if (!includeScheduled) {
            sql += ` AND status = 'ACTIVE' AND datetime(launch_date) <= datetime('now')`;
        }

        if (type && ['prepaid', 'postpaid'].includes(type)) {
            sql += ` AND type = ?`;
            params.push(type);
        }

        if (validity) {
            sql += ` AND validity_days = ?`;
            params.push(parseInt(validity, 10));
        }

        if (minData) {
            sql += ` AND data_mb >= ?`;
            params.push(parseInt(minData, 10));
        }

        if (maxData) {
            sql += ` AND data_mb <= ?`;
            params.push(parseInt(maxData, 10));
        }

        if (minPrice) {
            sql += ` AND price >= ?`;
            params.push(parseFloat(minPrice));
        }

        if (maxPrice) {
            sql += ` AND price <= ?`;
            params.push(parseFloat(maxPrice));
        }

        // Sorting
        switch (sort) {
            case 'price_asc':
                sql += ` ORDER BY price ASC`;
                break;
            case 'price_desc':
                sql += ` ORDER BY price DESC`;
                break;
            case 'data_desc':
                sql += ` ORDER BY data_mb DESC`;
                break;
            default:
                sql += ` ORDER BY price ASC`;
                break;
        }

        return queryAll(sql, params);
    }

    // GET /plans/compare?ids=id1,id2,id3
    async comparePlans(ids = []) {
        if (!ids || ids.length === 0) {
            return [];
        }

        const placeholders = ids.map(() => '?').join(',');
        const plans = queryAll(`
            SELECT * FROM plans 
            WHERE id IN (${placeholders}) AND status = 'ACTIVE' AND datetime(launch_date) <= datetime('now')
        `, ids);

        return plans;
    }

    // POST /plans/{id}/eligibility-check { connection_id }
    async checkEligibility(planId, connectionId) {
        const plan = queryOne('SELECT * FROM plans WHERE id = ?', [planId]);
        if (!plan) {
            throw { status: 404, message: 'Plan not found' };
        }

        const conn = queryOne('SELECT * FROM connections WHERE id = ?', [connectionId]);
        if (!conn) {
            throw { status: 404, message: 'Connection not found' };
        }

        const account = queryOne('SELECT * FROM accounts WHERE id = ?', [conn.account_id]);
        const customer = queryOne('SELECT * FROM customers WHERE id = ?', [account.customer_id]);

        const currentSub = queryOne('SELECT plan_id FROM subscriptions WHERE connection_id = ? AND status = \'ACTIVE\'', [connectionId]);
        const currentPlanId = currentSub ? currentSub.plan_id : null;

        // Fetch eligibility rules for this plan
        const rules = queryAll(`
            SELECT * FROM eligibility_rules 
            WHERE target_type = 'plan' AND target_id = ? 
            ORDER BY priority ASC
        `, [planId]);

        const result = eligibilityEngine.evaluateRules({
            customer,
            account,
            connection: conn,
            currentPlanId,
            rules
        });

        return {
            planId,
            planName: plan.name,
            eligible: result.eligible,
            reasons: result.reasons
        };
    }

    // GET Add-ons list
    async getAddOns() {
        return queryAll("SELECT * FROM add_ons WHERE status = 'ACTIVE' ORDER BY price ASC");
    }
}

export const catalogService = new CatalogService();
