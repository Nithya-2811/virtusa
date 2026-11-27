import crypto from 'node:crypto';
import { queryOne, queryAll, execute, transaction } from '../../db/database.js';
import { billingAdapter } from '../../adapters/billing.adapter.js';
import { provisioningAdapter } from '../../adapters/provisioning.adapter.js';
import { smsAdapter } from '../../adapters/sms.adapter.js';
import { auditService } from '../audit/audit.service.js';
import { catalogService } from '../catalog/catalog.service.js';
import { dashboardService } from '../dashboard/dashboard.service.js';

export class OrderService {
    // Pro-rata calculator for postpaid upgrade: (new price - old price) * remaining days / cycle days
    calculateProRata({ newPrice, oldPrice, cycleStart, cycleEnd }) {
        if (newPrice <= oldPrice) return 0;
        const start = new Date(cycleStart).getTime();
        const end = new Date(cycleEnd).getTime();
        const now = Date.now();

        const totalCycleDays = Math.max(1, Math.round((end - start) / (1000 * 60 * 60 * 24)));
        const remainingDays = Math.max(0, Math.round((end - now) / (1000 * 60 * 60 * 24)));

        const diff = newPrice - oldPrice;
        const proRata = (diff * remainingDays) / totalCycleDays;
        return Math.round(proRata * 100) / 100;
    }

    // POST /orders/plan-change { connection_id, plan_id, idempotency_key }
    async changePlan({ connectionId, planId, idempotencyKey, user }) {
        if (!connectionId || !planId) {
            throw { status: 400, message: 'connection_id and plan_id are required' };
        }

        // Idempotency check: if order with this key exists, return it directly
        if (idempotencyKey) {
            const existingOrder = queryOne('SELECT * FROM orders WHERE idempotency_key = ?', [idempotencyKey]);
            if (existingOrder) {
                return existingOrder;
            }
        }

        const conn = queryOne('SELECT c.*, a.customer_id, a.account_type, a.balance FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.id = ?', [connectionId]);
        if (!conn) {
            throw { status: 404, message: 'Connection not found' };
        }

        const newPlan = queryOne('SELECT * FROM plans WHERE id = ?', [planId]);
        if (!newPlan) {
            throw { status: 404, message: 'Selected plan not found' };
        }

        // 1. Run BR-02 check: Overdue over 30 days blocks orders (AC-05)
        const overdueInfo = await billingAdapter.getOverdueInfo(conn.account_id);
        if (overdueInfo.hasOverdue && overdueInfo.maxOverdueDays > 30) {
            throw {
                status: 400,
                code: 'OVERDUE_BILL_BLOCK',
                message: `Action blocked: Account has a bill overdue by ${overdueInfo.maxOverdueDays} days ($${overdueInfo.overdueAmount.toFixed(2)}). Please pay your overdue bill to proceed.`,
                overdueAmount: overdueInfo.overdueAmount,
                billId: overdueInfo.billId,
                actionPrompt: 'Pay Your Bill'
            };
        }

        // Check eligibility rules
        const eligibility = await catalogService.checkEligibility(planId, connectionId);
        if (!eligibility.eligible) {
            throw {
                status: 400,
                message: `Not eligible for this plan: ${eligibility.reasons.join(', ')}`,
                reasons: eligibility.reasons
            };
        }

        // Current active subscription
        const currentSub = queryOne('SELECT s.*, p.price as current_plan_price FROM subscriptions s JOIN plans p ON s.plan_id = p.id WHERE s.connection_id = ? AND s.status = \'ACTIVE\'', [connectionId]);
        const oldPrice = currentSub ? currentSub.current_plan_price : 0;

        const orderId = `ord-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

        // Case 1: Postpaid Downgrade (new price < old price) -> BR-01 & AC-03
        if (conn.account_type === 'postpaid' && currentSub && newPlan.price < oldPrice) {
            // Postpaid downgrade: store pending_plan_id and effective_from = next bill cycle start
            const nextCycleStart = currentSub.end_date;

            execute(`
                INSERT INTO orders (id, connection_id, order_type, target_id, amount, idempotency_key, status)
                VALUES (?, ?, 'plan_change', ?, 0.0, ?, 'ACTIVE')
            `, [orderId, connectionId, planId, idempotencyKey]);

            execute(`
                UPDATE subscriptions 
                SET pending_plan_id = ?, effective_from = ?, updated_at = datetime('now')
                WHERE id = ?
            `, [planId, nextCycleStart, currentSub.id]);

            auditService.log({
                actorId: user?.customerId || conn.customer_id,
                role: user?.role || 'Subscriber',
                action: 'SCHEDULE_POSTPAID_DOWNGRADE',
                entity: 'SUBSCRIPTION',
                afterVal: { pendingPlanId: planId, effectiveFrom: nextCycleStart }
            });

            dashboardService.invalidateCache(connectionId);

            return {
                id: orderId,
                status: 'ACTIVE',
                orderType: 'plan_change',
                targetPlan: newPlan.name,
                isDowngradeScheduled: true,
                effectiveFrom: nextCycleStart,
                message: `Plan downgrade scheduled. Your new plan (${newPlan.name}) will become effective from the next billing cycle start date: ${nextCycleStart}.`
            };
        }

        // Case 2: Postpaid Upgrade (new price >= old price) -> BR-01 immediate with pro-rata
        let proRataCharge = 0;
        if (conn.account_type === 'postpaid' && currentSub) {
            proRataCharge = this.calculateProRata({
                newPrice: newPlan.price,
                oldPrice: oldPrice,
                cycleStart: currentSub.start_date,
                cycleEnd: currentSub.end_date
            });
        }

        // Case 3: Prepaid Plan Change -> Deduct balance or take payment
        const requiredAmount = conn.account_type === 'prepaid' ? newPlan.price : proRataCharge;
        if (conn.account_type === 'prepaid' && conn.balance < requiredAmount) {
            throw {
                status: 400,
                message: `Insufficient prepaid balance ($${conn.balance.toFixed(2)}). Plan price is $${requiredAmount.toFixed(2)}. Please recharge your account first.`,
                requiredAmount,
                currentBalance: conn.balance
            };
        }

        // Create order in CREATED -> PAYMENT_DONE -> PENDING state
        execute(`
            INSERT INTO orders (id, connection_id, order_type, target_id, amount, idempotency_key, status)
            VALUES (?, ?, 'plan_change', ?, ?, ?, 'CREATED')
        `, [orderId, connectionId, planId, requiredAmount, idempotencyKey]);

        // Process Payment / Balance deduction
        if (conn.account_type === 'prepaid' && requiredAmount > 0) {
            execute("UPDATE accounts SET balance = balance - ?, updated_at = datetime(\'now\') WHERE id = ?", [requiredAmount, conn.account_id]);
        }
        execute("UPDATE orders SET status = \'PAYMENT_DONE\', updated_at = datetime(\'now\') WHERE id = ?", [orderId]);

        // Create ProvisioningRequest (Pending)
        const provId = `prov-${Date.now()}`;
        execute(`
            INSERT INTO provisioning_requests (id, connection_id, order_id, action, payload, status, attempts, idempotency_key)
            VALUES (?, ?, ?, 'ACTIVATE_PLAN', ?, 'Pending', 0, ?)
        `, [provId, connectionId, orderId, JSON.stringify({ planId, planName: newPlan.name, proRataCharge }), idempotencyKey]);

        execute("UPDATE orders SET status = \'PAYMENT_DONE\', updated_at = datetime(\'now\') WHERE id = ?", [orderId]);

        // Execute Provisioning via Adapter with retries and timeout
        const provResult = await provisioningAdapter.provision({
            connectionId,
            msisdn: conn.msisdn,
            action: 'ACTIVATE_PLAN',
            payload: { planId },
            idempotencyKey
        });

        if (provResult.success) {
            // Provisioning Succeeded -> Status = ACTIVE
            transaction((db) => {
                db.prepare("UPDATE provisioning_requests SET status = 'Active', attempts = ?, updated_at = datetime('now') WHERE id = ?")
                    .run(provResult.attempts, provId);
                db.prepare("UPDATE orders SET status = 'ACTIVE', updated_at = datetime('now') WHERE id = ?")
                    .run(orderId);

                // End old subscription
                if (currentSub) {
                    db.prepare("UPDATE subscriptions SET status = 'SUPERSEDED', updated_at = datetime('now') WHERE id = ?")
                        .run(currentSub.id);
                }

                // Create new subscription
                const subId = `sub-${Date.now()}`;
                const startDate = new Date().toISOString().split('T')[0];
                const endDate = new Date(Date.now() + newPlan.validity_days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

                db.prepare(`
                    INSERT INTO subscriptions (id, connection_id, plan_id, start_date, end_date, status)
                    VALUES (?, ?, ?, ?, ?, 'ACTIVE')
                `).run(subId, connectionId, planId, startDate, endDate);

                // Create usage buckets for new plan
                const bucketData = `ub-d-${Date.now()}`;
                const bucketVoice = `ub-v-${Date.now()}`;
                const bucketSms = `ub-s-${Date.now()}`;

                db.prepare(`
                    INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
                    VALUES (?, ?, 'data', 'plan', ?, 0.0, ?)
                `).run(bucketData, subId, newPlan.data_mb, endDate);

                db.prepare(`
                    INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
                    VALUES (?, ?, 'voice', 'plan', ?, 0.0, ?)
                `).run(bucketVoice, subId, newPlan.voice_min, endDate);

                db.prepare(`
                    INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
                    VALUES (?, ?, 'sms', 'plan', ?, 0.0, ?)
                `).run(bucketSms, subId, newPlan.sms, endDate);
            });

            dashboardService.invalidateCache(connectionId);

            await smsAdapter.send(
                conn.msisdn,
                `Your plan change to ${newPlan.name} is successful and active! Validity until ${newPlan.validity_days} days.`,
                'NOTIFICATION'
            );

            return {
                id: orderId,
                status: 'ACTIVE',
                orderType: 'plan_change',
                plan: newPlan,
                proRataCharge: proRataCharge > 0 ? proRataCharge : null,
                message: 'Plan successfully activated'
            };
        } else {
            // Provisioning Failed -> Automatic Refund (FR-06, AC-04)
            return this.handleOrderFailure(orderId, provId, conn, requiredAmount, provResult.error);
        }
    }

    // POST /orders/addon { connection_id, addon_id, idempotency_key }
    async purchaseAddOn({ connectionId, addonId, idempotencyKey, user }) {
        if (!connectionId || !addonId) {
            throw { status: 400, message: 'connection_id and addon_id are required' };
        }

        // Idempotency check: duplicate click creates one order
        if (idempotencyKey) {
            const existingOrder = queryOne('SELECT * FROM orders WHERE idempotency_key = ?', [idempotencyKey]);
            if (existingOrder) {
                return existingOrder;
            }
        }

        const conn = queryOne('SELECT c.*, a.customer_id, a.account_type, a.balance FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.id = ?', [connectionId]);
        if (!conn) {
            throw { status: 404, message: 'Connection not found' };
        }

        const addon = queryOne('SELECT * FROM add_ons WHERE id = ?', [addonId]);
        if (!addon) {
            throw { status: 404, message: 'Selected add-on not found' };
        }

        // 1. Run BR-02 check: Overdue over 30 days blocks add-ons (AC-05)
        const overdueInfo = await billingAdapter.getOverdueInfo(conn.account_id);
        if (overdueInfo.hasOverdue && overdueInfo.maxOverdueDays > 30) {
            throw {
                status: 400,
                code: 'OVERDUE_BILL_BLOCK',
                message: `Action blocked: Account has a bill overdue by ${overdueInfo.maxOverdueDays} days ($${overdueInfo.overdueAmount.toFixed(2)}). Please pay your overdue bill to proceed.`,
                overdueAmount: overdueInfo.overdueAmount,
                billId: overdueInfo.billId,
                actionPrompt: 'Pay Your Bill'
            };
        }

        // Check active subscription
        const currentSub = queryOne('SELECT s.*, p.price as current_plan_price FROM subscriptions s JOIN plans p ON s.plan_id = p.id WHERE s.connection_id = ? AND s.status = \'ACTIVE\'', [connectionId]);
        if (!currentSub) {
            throw { status: 400, message: 'Active base plan subscription required before adding add-ons' };
        }

        // Check prepaid balance
        if (conn.account_type === 'prepaid' && conn.balance < addon.price) {
            throw {
                status: 400,
                message: `Insufficient prepaid balance ($${conn.balance.toFixed(2)}). Add-on price is $${addon.price.toFixed(2)}. Please recharge your account first.`
            };
        }

        const orderId = `ord-addon-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

        // Create order
        execute(`
            INSERT INTO orders (id, connection_id, order_type, target_id, amount, idempotency_key, status)
            VALUES (?, ?, 'addon', ?, ?, ?, 'CREATED')
        `, [orderId, connectionId, addonId, addon.price, idempotencyKey]);

        // Deduct payment
        if (conn.account_type === 'prepaid') {
            execute("UPDATE accounts SET balance = balance - ?, updated_at = datetime('now') WHERE id = ?", [addon.price, conn.account_id]);
        }
        execute("UPDATE orders SET status = 'PAYMENT_DONE', updated_at = datetime('now') WHERE id = ?", [orderId]);

        // Create ProvisioningRequest
        const provId = `prov-addon-${Date.now()}`;
        execute(`
            INSERT INTO provisioning_requests (id, connection_id, order_id, action, payload, status, attempts, idempotency_key)
            VALUES (?, ?, ?, 'ACTIVATE_ADDON', ?, 'Pending', 0, ?)
        `, [provId, connectionId, orderId, JSON.stringify({ addonId, addonName: addon.name }), idempotencyKey]);

        execute("UPDATE orders SET status = 'PENDING', updated_at = datetime('now') WHERE id = ?", [orderId]);

        // Execute Provisioning
        const provResult = await provisioningAdapter.provision({
            connectionId,
            msisdn: conn.msisdn,
            action: 'ACTIVATE_ADDON',
            payload: { addonId },
            idempotencyKey
        });

        if (provResult.success) {
            // Provisioning Succeeded -> Status = ACTIVE
            // Add-on (FR-07): create a new UsageBucket with source = addon linked to subscription; does not overwrite plan buckets
            const validTill = new Date(Date.now() + addon.validity_days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const newBucketId = `ub-addon-${Date.now()}`;
            const bucketType = addon.data_mb > 0 ? 'data' : addon.voice_min > 0 ? 'voice' : 'sms';
            const allowance = addon.data_mb > 0 ? addon.data_mb : addon.voice_min > 0 ? addon.voice_min : addon.sms;

            transaction((db) => {
                db.prepare("UPDATE provisioning_requests SET status = 'Active', attempts = ?, updated_at = datetime('now') WHERE id = ?")
                    .run(provResult.attempts, provId);
                db.prepare("UPDATE orders SET status = 'ACTIVE', updated_at = datetime('now') WHERE id = ?")
                    .run(orderId);

                db.prepare(`
                    INSERT INTO usage_buckets (id, subscription_id, type, source, allowance, used, valid_till)
                    VALUES (?, ?, ?, 'addon', ?, 0.0, ?)
                `).run(newBucketId, currentSub.id, bucketType, allowance, validTill);
            });

            dashboardService.invalidateCache(connectionId);

            await smsAdapter.send(
                conn.msisdn,
                `Add-on ${addon.name} activated successfully! Added ${allowance} ${bucketType === 'data' ? 'MB' : bucketType} valid until ${validTill}.`,
                'NOTIFICATION'
            );

            return {
                id: orderId,
                status: 'ACTIVE',
                orderType: 'addon',
                addon: addon,
                bucketId: newBucketId,
                message: 'Add-on activated successfully'
            };
        } else {
            // Provisioning Failed -> Automatic Refund & Notification (FR-06, AC-04)
            return this.handleOrderFailure(orderId, provId, conn, addon.price, provResult.error);
        }
    }

    // Failure Handling (FR-06, AC-04): on Failed for prepaid purchase, trigger automatic refund, mark order REFUNDED, send SMS
    async handleOrderFailure(orderId, provId, conn, refundAmount, failureReason) {
        const order = queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) throw new Error('Order not found');

        // State machine check & Idempotency: refund runs only once
        if (order.status === 'REFUNDED') {
            return order;
        }

        transaction((db) => {
            db.prepare("UPDATE provisioning_requests SET status = 'Failed', error_message = ?, updated_at = datetime('now') WHERE id = ?")
                .run(failureReason || 'Provisioning element failed', provId);

            if (conn.account_type === 'prepaid' && refundAmount > 0) {
                // Restore balance
                db.prepare("UPDATE accounts SET balance = balance + ?, updated_at = datetime('now') WHERE id = ?")
                    .run(refundAmount, conn.account_id);
            }

            db.prepare(`
                UPDATE orders 
                SET status = 'REFUNDED', refund_status = 'COMPLETED', refund_amount = ?, failure_reason = ?, updated_at = datetime('now')
                WHERE id = ?
            `).run(refundAmount, failureReason, orderId);
        });

        // Send SMS & In-app alert
        await smsAdapter.send(
            conn.msisdn,
            `Notice: Your order could not be activated due to network error. A full refund of $${refundAmount.toFixed(2)} has been credited back to your balance.`,
            'NOTIFICATION'
        );

        auditService.log({
            actorId: conn.customer_id,
            role: 'SYSTEM',
            action: 'ORDER_FAILED_AUTOMATIC_REFUND',
            entity: 'ORDER',
            afterVal: { orderId, refundAmount, failureReason }
        });

        dashboardService.invalidateCache(conn.id);

        return {
            id: orderId,
            status: 'REFUNDED',
            refundAmount,
            failureReason,
            message: `Order activation failed. Automatic refund of $${refundAmount.toFixed(2)} has been processed.`
        };
    }

    // GET /orders/{id}
    async getOrder(orderId) {
        const order = queryOne('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) throw { status: 404, message: 'Order not found' };
        return order;
    }

    // GET /provisioning/{id}
    async getProvisioningRequest(provId) {
        const prov = queryOne('SELECT * FROM provisioning_requests WHERE id = ?', [provId]);
        if (!prov) throw { status: 404, message: 'Provisioning request not found' };
        return prov;
    }
}

export const orderService = new OrderService();
