import assert from 'node:assert';
import { execute, queryOne } from '../../src/db/database.js';
import { orderService } from '../../src/modules/order/order.service.js';
import { schedulerWorker } from '../../src/workers/scheduler.worker.js';

export async function runAc03Test() {
    console.log('\n--- Running AC-03: Postpaid Downgrade Confirmation Shows Next Cycle Start Date Test ---');

    // Setup: Ensure John has active postpaid plan ($60 Unlimited 5G Max) ending on cycle_end
    const connectionId = 'conn-1';
    const nextCycleStartDate = '2026-12-15';
    const setupSubId = `sub-ac03-${Date.now()}`;
    execute("UPDATE subscriptions SET status = 'SUPERSEDED' WHERE connection_id = ?", [connectionId]);
    execute(`
        INSERT INTO subscriptions (id, connection_id, plan_id, start_date, end_date, status)
        VALUES (?, ?, 'plan-max-5g', '2026-11-15', ?, 'ACTIVE')
    `, [setupSubId, connectionId, nextCycleStartDate]);
    const sub = queryOne("SELECT * FROM subscriptions WHERE id = ?", [setupSubId]);
    assert(sub, 'Must have active subscription');

    // Action: Downgrade from $60 plan to $35 plan ('plan-val-4g')
    const result = await orderService.changePlan({
        connectionId,
        planId: 'plan-val-4g',
        idempotencyKey: `downgrade-test-${Date.now()}`,
        user: { customerId: 'cust-1', role: 'Subscriber' }
    });

    // Verification 1: Confirmation returns isDowngradeScheduled and effectiveFrom
    assert.strictEqual(result.isDowngradeScheduled, true, 'Downgrade must be scheduled, not immediate');
    assert.strictEqual(result.effectiveFrom, nextCycleStartDate, `effective_from must equal next cycle start date (${nextCycleStartDate})`);
    assert(result.message.includes(nextCycleStartDate), 'Confirmation message must display next billing cycle date to user');
    console.log(`✓ Step 1: Confirmation shows next cycle start date: ${result.effectiveFrom}`);

    // Verification 2: Subscription table stores pending_plan_id and effective_from
    const updatedSub = queryOne('SELECT * FROM subscriptions WHERE id = ?', [sub.id]);
    assert.strictEqual(updatedSub.pending_plan_id, 'plan-val-4g', 'pending_plan_id must be set to new plan');
    assert.strictEqual(updatedSub.effective_from, nextCycleStartDate, 'effective_from date must be set');
    console.log('✓ Step 2: Subscription record has pending_plan_id and effective_from date');

    // Verification 3: Scheduler worker applies downgrade when date arrives
    // Simulate current date reaching effective_from
    execute("UPDATE subscriptions SET effective_from = date(\'now\', \'-1 day\') WHERE id = ?", [sub.id]);
    await schedulerWorker.applyPendingPlanDowngrades();

    const newlyActiveSub = queryOne("SELECT * FROM subscriptions WHERE connection_id = ? AND status = 'ACTIVE' ORDER BY created_at DESC LIMIT 1", [connectionId]);
    assert.strictEqual(newlyActiveSub.plan_id, 'plan-val-4g', 'Scheduler must activate the downgraded plan');
    console.log('✓ Step 3: Scheduler worker automatically applied downgraded plan when cycle arrived');

    console.log('★ AC-03 PASSED: Postpaid downgrade confirmation shows next cycle start date and applies on cycle date');
    return true;
}

if (process.argv[1].endsWith('ac-03-downgrade-schedule.test.js')) {
    runAc03Test();
}
