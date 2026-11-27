import { queryAll, queryOne } from '../../db/database.js';

export class UsageService {
    // GET /connections/{id}/usage?from&to&type&page&limit
    async getUsageHistory(connectionId, { from, to, type, page = 1, limit = 20 } = {}) {
        const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

        // Server-side enforcement: max 6 months window
        const sixMonthsAgo = new Date();
        sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
        const minAllowedDate = sixMonthsAgo.toISOString().split('T')[0];

        let effectiveFrom = from || minAllowedDate;
        if (effectiveFrom < minAllowedDate) {
            effectiveFrom = minAllowedDate; // Enforce 6-month window
        }

        let sql = `
            SELECT id, connection_id, type, quantity, started_at, source_ref
            FROM usage_records
            WHERE connection_id = ? AND date(started_at) >= date(?)
        `;
        const params = [connectionId, effectiveFrom];

        if (to) {
            sql += ' AND date(started_at) <= date(?)';
            params.push(to);
        }

        if (type && ['data', 'voice', 'sms'].includes(type)) {
            sql += ' AND type = ?';
            params.push(type);
        }

        sql += ' ORDER BY started_at DESC LIMIT ? OFFSET ?';
        params.push(parseInt(limit, 10), offset);

        const records = queryAll(sql, params);

        const countQuery = queryOne(`
            SELECT count(*) as total FROM usage_records 
            WHERE connection_id = ? AND date(started_at) >= date(?)
        `, [connectionId, effectiveFrom]);

        return {
            page: parseInt(page, 10),
            limit: parseInt(limit, 10),
            total: countQuery ? countQuery.total : 0,
            sixMonthWindowStart: minAllowedDate,
            records
        };
    }

    // GET /connections/{id}/usage/summary?month=YYYY-MM
    async getUsageSummary(connectionId, month = null) {
        const targetMonth = month || new Date().toISOString().substring(0, 7);

        // Daily aggregates for chart visualization
        const dailyAggregates = queryAll(`
            SELECT strftime('%Y-%m-%d', started_at) as day,
                   type,
                   ROUND(SUM(quantity), 2) as total_quantity
            FROM usage_records
            WHERE connection_id = ? AND strftime('%Y-%m', started_at) = ?
            GROUP BY day, type
            ORDER BY day ASC
        `, [connectionId, targetMonth]);

        // Totals by type for month
        const typeTotals = queryAll(`
            SELECT type, ROUND(SUM(quantity), 2) as total
            FROM usage_records
            WHERE connection_id = ? AND strftime('%Y-%m', started_at) = ?
            GROUP BY type
        `, [connectionId, targetMonth]);

        const summary = {
            month: targetMonth,
            totals: {
                dataMb: 0,
                voiceMin: 0,
                smsCount: 0
            },
            daily: dailyAggregates
        };

        for (const t of typeTotals) {
            if (t.type === 'data') summary.totals.dataMb = t.total;
            if (t.type === 'voice') summary.totals.voiceMin = t.total;
            if (t.type === 'sms') summary.totals.smsCount = t.total;
        }

        return summary;
    }

    // CSV export helper
    async exportCsv(connectionId, options = {}) {
        const { records } = await this.getUsageHistory(connectionId, { ...options, limit: 1000 });
        let csv = 'RecordID,Timestamp,Type,Quantity,Source\n';
        for (const r of records) {
            csv += `"${r.id}","${r.started_at}","${r.type}","${r.quantity}","${r.source_ref || 'N/A'}"\n`;
        }
        return csv;
    }
}

export const usageService = new UsageService();
