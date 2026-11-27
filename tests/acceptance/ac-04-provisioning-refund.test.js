import assert from 'node:assert';
import { execute, queryOne } from '../../src/db/database.js';
import { orderService } from '../../src/modules/order/order.service.js';
import { setProvisioningMode, getSmsInbox, clearSmsInbox } from '../../src/mocks/mock-state.js';

export async function runAc04Test() {
    console.log('\n--- Running AC-04: Provisioning Failure on Prepaid Add-on Triggers Automatic Refund Test ---');
    clearSmsInbox();

    // Use Charlie's prepaid connection (conn-4 / 9800000004)
    // Starting balance: $30.00
    const connectionId = 'conn-4';
    const acc = queryOne('SELECT a.id, a.balance FROM connections c JOIN accounts a ON c.account_id = a.id WHERE c.id = ?', [connectionId]);
    execute('UPDATE accounts SET balance = 30.0 WHERE id = ?', [acc.id]);
    const initialBalance = 30.0;

    // Force provisioning failure mode
    setProvisioningMode('FAILURE');

    // Attempt to buy $10 add-on (addon-data-5)
    const idempotencyKey = `ac04-fail-test-${Date.now()}`;
    const result = await orderService.purchaseAddOn({
        connectionId,
        addonId: 'addon-data-5',
        idempotencyKey,
        user: { customerId: 'cust-3', role: 'Subscriber' }
    });

    // Verification 1: Order status must be REFUNDED
    assert.strictEqual(result.status, 'REFUNDED', 'Order status must be REFUNDED upon provisioning failure');
    assert.strictEqual(result.refundAmount, 10.0, 'Refund amount must equal $10.00');
    console.log('✓ Step 1: Order state machine transitioned to REFUNDED');

    // Verification 2: Balance was restored (initial $30 - $10 + $10 refund = $30)
    const updatedAcc = queryOne('SELECT balance FROM accounts WHERE id = ?', [acc.id]);
    assert.strictEqual(updatedAcc.balance, initialBalance, `Prepaid balance must be restored to $${initialBalance}`);
    console.log(`✓ Step 2: Account balance successfully refunded (Current balance: $${updatedAcc.balance.toFixed(2)})`);

    // Verification 3: SMS notification sent to subscriber
    const inbox = getSmsInbox('9800000004');
    assert(inbox.some(sms => sms.message.includes('refund') || sms.message.includes('refunded') || sms.message.includes('Refund')), 'SMS notification must inform subscriber of automatic refund');
    console.log('✓ Step 3: SMS refund notification delivered to subscriber');

    // Reset provisioning mode
    setProvisioningMode('SUCCESS');

    console.log('★ AC-04 PASSED: Provisioning failure on prepaid add-on triggers automatic idempotent refund + notification');
    return true;
}

if (process.argv[1].endsWith('ac-04-provisioning-refund.test.js')) {
    runAc04Test();
}
