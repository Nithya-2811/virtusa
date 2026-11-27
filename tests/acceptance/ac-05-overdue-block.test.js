import assert from 'node:assert';
import { queryOne } from '../../src/db/database.js';
import { orderService } from '../../src/modules/order/order.service.js';

export async function runAc05Test() {
    console.log('\n--- Running AC-05: 35-Day Overdue Bill Blocks Add-on & Shows Pay-Bill Prompt Test ---');

    // Bob Smith (conn-3) has a bill overdue by 35 days ($120.00)
    const connectionId = 'conn-3';

    try {
        await orderService.purchaseAddOn({
            connectionId,
            addonId: 'addon-data-5',
            idempotencyKey: `ac05-test-${Date.now()}`,
            user: { customerId: 'cust-2', role: 'Subscriber' }
        });
        assert.fail('Add-on purchase must be blocked when bill is overdue > 30 days');
    } catch (err) {
        // Verification 1: Error code or message indicates overdue block
        assert.strictEqual(err.code, 'OVERDUE_BILL_BLOCK', 'Must return OVERDUE_BILL_BLOCK error code');
        assert(err.message.includes('overdue by 35 days') || err.message.includes('35 days overdue'), 'Error message must specify 35 days overdue');
        console.log(`✓ Step 1: Add-on purchase blocked due to: ${err.message}`);

        // Verification 2: Pay-bill prompt is returned
        assert.strictEqual(err.actionPrompt, 'Pay Your Bill', 'Response must include "Pay Your Bill" action prompt');
        assert(err.billId !== null, 'Response must provide billId for immediate settlement');
        console.log(`✓ Step 2: Pay-bill prompt returned with billId: ${err.billId}`);
    }

    console.log('★ AC-05 PASSED: 35-day overdue bill successfully blocks add-ons and shows pay-bill prompt');
    return true;
}

if (process.argv[1].endsWith('ac-05-overdue-block.test.js')) {
    runAc05Test();
}
