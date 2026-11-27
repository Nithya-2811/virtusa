import { queryOne, queryAll, execute, transaction } from '../db/database.js';
import { alertService } from '../modules/alert/alert.service.js';
import { capsService } from '../modules/account/caps.service.js';
import { dashboardService } from '../modules/dashboard/dashboard.service.js';

export class UsageConsumerWorker {
    // Process a usage event for a connection
    async processUsage({ connectionId, type = 'data', quantity = 100, sourceRef = 'CELL-NODE-1' }) {
        const conn = queryOne('SELECT * FROM connections WHERE id = ?', [connectionId]);
        if (!conn) return null;

        // If data is restricted due to family cap, block high-speed usage increment or throttle
        if (conn.data_restricted && type === 'data') {
            // Still record record as throttled
            const recId = `rec-${Date.now()}`;
            execute(`
                INSERT INTO usage_records (id, connection_id, type, quantity, started_at, source_ref)
                VALUES (?, ?, ?, ?, datetime('now'), ?)
            `, [recId, connectionId, type, quantity, `${sourceRef}-THROTTLED`]);
            return { restricted: true, message: 'Data throttled due to family cap limit' };
        }

        // Active subscription
        const sub = queryOne('SELECT * FROM subscriptions WHERE connection_id = ? AND status = \'ACTIVE\'', [connectionId]);
        if (!sub) return null;

        // Find applicable usage bucket (consume add-on buckets first if available, then plan buckets)
        const bucket = queryOne(`
            SELECT * FROM usage_buckets 
            WHERE subscription_id = ? AND type = ? AND used < allowance
            ORDER BY source ASC, valid_till ASC LIMIT 1
        `, [sub.id, type]) || queryOne(`
            SELECT * FROM usage_buckets 
            WHERE subscription_id = ? AND type = ?
            ORDER BY source ASC LIMIT 1
        `, [sub.id, type]);

        // Record usage record
        const recId = `rec-${Date.now()}`;
        execute(`
            INSERT INTO usage_records (id, connection_id, type, quantity, started_at, source_ref)
            VALUES (?, ?, ?, ?, datetime('now'), ?)
        `, [recId, connectionId, type, quantity, sourceRef]);

        if (bucket) {
            const newUsed = bucket.used + parseFloat(quantity);
            execute("UPDATE usage_buckets SET used = ?, updated_at = datetime(\'now\') WHERE id = ?", [newUsed, bucket.id]);

            // 1. Trigger threshold alert check (AC-02: 80% and 100% threshold alerts)
            await alertService.checkBucketThreshold(bucket.id);
        }

        // 2. Check family usage cap if applicable (AC-06)
        if (type === 'data') {
            await capsService.evaluateCapThreshold(connectionId);
        }

        dashboardService.invalidateCache(connectionId);

        return {
            processed: true,
            connectionId,
            type,
            quantity
        };
    }
}

export const usageConsumerWorker = new UsageConsumerWorker();
