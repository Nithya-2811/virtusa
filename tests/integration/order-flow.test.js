import assert from 'node:assert';
import { orderService } from '../../src/modules/order/order.service.js';
import { execute, queryOne } from '../../src/db/database.js';

export async function runOrderFlowIntegrationTests() {
    console.log('\n--- Running Integration Tests: Order Flow & Idempotency ---');

    // 1. Duplicate click with same idempotency key creates only ONE order
    const connectionId = 'conn-1';
    const existingSub = queryOne("SELECT id FROM subscriptions WHERE connection_id = ? AND status = 'ACTIVE'", [connectionId]);
    if (!existingSub) {
        execute(`
            INSERT INTO subscriptions (id, connection_id, plan_id, start_date, end_date, status)
            VALUES (?, ?, 'plan-max-5g', date('now'), date('now', '+30 days'), 'ACTIVE')
        `, [`sub-idem-${Date.now()}`, connectionId]);
    }
    const idempotencyKey = `idem-test-${Date.now()}`;

    const order1 = await orderService.purchaseAddOn({
        connectionId,
        addonId: 'addon-data-5',
        idempotencyKey,
        user: { customerId: 'cust-1', role: 'Subscriber' }
    });

    const order2 = await orderService.purchaseAddOn({
        connectionId,
        addonId: 'addon-data-5',
        idempotencyKey, // Same key clicked twice
        user: { customerId: 'cust-1', role: 'Subscriber' }
    });

    assert.strictEqual(order1.id, order2.id, 'Duplicate purchase with same idempotency key must return existing order');
    console.log(`✓ Idempotency: Duplicate click safely returned identical Order ID: ${order1.id}`);

    // Verify only 1 order exists in database with this key
    const count = queryOne('SELECT count(*) as cnt FROM orders WHERE idempotency_key = ?', [idempotencyKey]);
    assert.strictEqual(count.cnt, 1, 'Only exactly 1 order record must exist in DB');
    console.log('✓ Idempotency DB constraint verified: count = 1');

    console.log('★ Order Flow Integration Tests Passed!');
    return true;
}

if (process.argv[1].endsWith('order-flow.test.js')) {
    runOrderFlowIntegrationTests();
}
