import { queryAll, execute, transaction } from '../db/database.js';
import { dashboardService } from '../modules/dashboard/dashboard.service.js';
import { auditService } from '../modules/audit/audit.service.js';

export class SchedulerWorker {
    constructor() {
        this.interval = null;
    }

    start(intervalMs = 30000) { // Run every 30 seconds
        this.runJobs();
        this.interval = setInterval(() => this.runJobs(), intervalMs);
    }

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
    }

    async runJobs() {
        try {
            await this.activateScheduledPlans();
            await this.applyPendingPlanDowngrades();
            await this.checkTicketSlaBreaches();
        } catch (err) {
            console.error('Scheduler worker error:', err);
        }
    }

    // 1. Activate scheduled plans at launch time (AC-07)
    async activateScheduledPlans() {
        const plansToActivate = queryAll(`
            SELECT id, code, name 
            FROM plans 
            WHERE status = 'SCHEDULED' AND datetime(launch_date) <= datetime('now')
        `);

        for (const p of plansToActivate) {
            execute('UPDATE plans SET status = \'ACTIVE\', updated_at = datetime(\'now\') WHERE id = ?', [p.id]);
            auditService.log({
                actorId: 'SCHEDULER',
                role: 'SYSTEM',
                action: 'PLAN_LAUNCH_ACTIVATED',
                entity: 'PLAN',
                afterVal: { planId: p.id, code: p.code, name: p.name }
            });
        }
    }

    // 2. Apply pending plan downgrades when effective_from date arrives (AC-03, BR-01)
    async applyPendingPlanDowngrades() {
        const pendingSubs = queryAll(`
            SELECT s.*, c.msisdn, c.id as connection_id, p.name as new_plan_name,
                   p.data_mb, p.voice_min, p.sms, p.validity_days
            FROM subscriptions s
            JOIN connections c ON s.connection_id = c.id
            JOIN plans p ON s.pending_plan_id = p.id
            WHERE s.pending_plan_id IS NOT NULL 
              AND s.status = 'ACTIVE' 
              AND date(s.effective_from) <= date('now')
        `);

        for (const sub of pendingSubs) {
            transaction((db) => {
                // Supersede old subscription
                db.prepare("UPDATE subscriptions SET status = 'SUPERSEDED', updated_at = datetime('now') WHERE id = ?")
                    .run(sub.id);

                // Create new subscription for downgraded plan
                const newSubId = `sub-${Date.now()}`;
                const startDate = new Date().toISOString().split('T')[0];
                const endDate = new Date(Date.now() + sub.validity_days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

                db.prepare(`
                    INSERT INTO subscriptions (id, connection_id, plan_id, start_date, end_date, status)
                    VALUES (?, ?, ?, ?, ?, 'ACTIVE')
                `).run(newSubId, sub.connection_id, sub.pending_plan_id, startDate, endDate);

                // Create new usage buckets
                db.prepare(`
                    INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
                    VALUES (?, ?, 'data', 'plan', ?, 0.0, ?)
                `).run(`ub-d-${Date.now()}`, newSubId, sub.data_mb, endDate);

                db.prepare(`
                    INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
                    VALUES (?, ?, 'voice', 'plan', ?, 0.0, ?)
                `).run(`ub-v-${Date.now()}`, newSubId, sub.voice_min, endDate);

                db.prepare(`
                    INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
                    VALUES (?, ?, 'sms', 'plan', ?, 0.0, ?)
                `).run(`ub-s-${Date.now()}`, newSubId, sub.sms, endDate);
            });

            dashboardService.invalidateCache(sub.connection_id);

            auditService.log({
                actorId: 'SCHEDULER',
                role: 'SYSTEM',
                action: 'APPLY_SCHEDULED_PLAN_DOWNGRADE',
                entity: 'SUBSCRIPTION',
                afterVal: { connectionId: sub.connection_id, newPlanName: sub.new_plan_name }
            });
        }
    }

    // 3. Ticket SLA breach monitor
    async checkTicketSlaBreaches() {
        const breached = queryAll(`
            SELECT id, ticket_number, sla_due_at 
            FROM tickets 
            WHERE status IN ('Open', 'In Progress') AND datetime(sla_due_at) < datetime('now')
        `);
        // Escalate or log as needed
    }
}

export const schedulerWorker = new SchedulerWorker();
