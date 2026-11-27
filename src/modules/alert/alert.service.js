import { queryOne, queryAll, execute } from '../../db/database.js';
import { smsAdapter } from '../../adapters/sms.adapter.js';

// Multi-language alert templates (English, Hindi, Tamil)
const ALERT_TEMPLATES = {
    80: {
        en: (type, used, allowance) => `Alert: You have used 80% of your ${type} allowance (${used}/${allowance}). Check your balance or buy an add-on.`,
        hi: (type, used, allowance) => `चेतावनी: आपने अपने ${type} भत्ते का 80% उपयोग कर लिया है (${used}/${allowance})।`,
        ta: (type, used, allowance) => `எச்சரிக்கை: உங்கள் ${type} ஒதுக்கீட்டில் 80% பயன்படுத்தியுள்ளீர்கள் (${used}/${allowance}).`
    },
    100: {
        en: (type, used, allowance) => `Warning: You have used 100% of your ${type} allowance (${used}/${allowance}). Standard rates or reduced speed may apply.`,
        hi: (type, used, allowance) => `चेतावनी: आपने अपने ${type} भत्ते का 100% उपयोग कर लिया है (${used}/${allowance})।`,
        ta: (type, used, allowance) => `எச்சரிக்கை: உங்கள் ${type} ஒதுக்கீட்டில் 100% பயன்படுத்தியுள்ளீர்கள் (${used}/${allowance}).`
    }
};

export class AlertService {
    // Check and trigger usage threshold alerts (AC-02: Exactly once per cycle per threshold)
    async checkBucketThreshold(bucketId, currentCycle = null) {
        const bucket = queryOne(`
            SELECT ub.*, s.connection_id, c.msisdn, s.start_date, s.end_date
            FROM usage_buckets ub
            JOIN subscriptions s ON ub.subscription_id = s.id
            JOIN connections c ON s.connection_id = c.id
            WHERE ub.id = ?
        `, [bucketId]);

        if (!bucket || bucket.allowance <= 0) return null;

        const percent = (bucket.used / bucket.allowance) * 100;
        const cycle = currentCycle || `${bucket.start_date}_${bucket.end_date}`;

        const alertsSent = [];

        // Check 80% threshold
        if (percent >= 80) {
            const sent = await this.triggerAlertIfNew(bucket, 80, cycle);
            if (sent) alertsSent.push(80);
        }

        // Check 100% threshold
        if (percent >= 100) {
            const sent = await this.triggerAlertIfNew(bucket, 100, cycle);
            if (sent) alertsSent.push(100);
        }

        return {
            bucketId,
            percent: Math.round(percent * 10) / 10,
            alertsSent
        };
    }

    async triggerAlertIfNew(bucket, threshold, cycle) {
        // Enforce exactly once: unique constraint on (bucket_id, threshold, cycle)
        const alertId = `alt-${bucket.id}-${threshold}-${cycle}`;
        try {
            execute(`
                INSERT INTO alerts (id, connection_id, bucket_id, threshold, channel, cycle, sent_at)
                VALUES (?, ?, ?, ?, 'SMS', ?, datetime('now'))
            `, [alertId, bucket.connection_id, bucket.id, threshold, cycle]);
        } catch (err) {
            // Unique constraint violation: alert was already sent for this bucket, threshold, and cycle!
            if (err.message && err.message.includes('UNIQUE constraint failed')) {
                return false;
            }
            throw err;
        }

        // Generate message in English default (i18n ready)
        const msgFn = ALERT_TEMPLATES[threshold]?.en || ALERT_TEMPLATES[80].en;
        const message = msgFn(bucket.type.toUpperCase(), bucket.used, bucket.allowance);

        await smsAdapter.send(bucket.msisdn, message, 'ALERT');
        return true;
    }

    // GET /alerts
    async getAlerts(connectionId) {
        return queryAll(`
            SELECT * FROM alerts 
            WHERE connection_id = ? 
            ORDER BY sent_at DESC LIMIT 50
        `, [connectionId]);
    }
}

export const alertService = new AlertService();
