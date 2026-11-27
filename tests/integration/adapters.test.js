import assert from 'node:assert';
import { billingAdapter } from '../../src/adapters/billing.adapter.js';
import { provisioningAdapter } from '../../src/adapters/provisioning.adapter.js';
import { mediationAdapter } from '../../src/adapters/mediation.adapter.js';
import { paymentAdapter } from '../../src/adapters/payment.adapter.js';
import { paymentMock } from '../../src/mocks/payment.mock.js';
import { smsAdapter } from '../../src/adapters/sms.adapter.js';
import {
    setProvisioningMode,
    setPaymentMode,
    setSmsDeliveryMode,
    setMediationDelayed,
    clearSmsInbox,
    getSmsInbox
} from '../../src/mocks/mock-state.js';

export async function runAdapterIntegrationTests() {
    console.log('\n--- Running Integration Tests: All 5 Anti-Corruption Adapters ---');

    // 1. Billing Adapter
    const bal = await billingAdapter.getBalance('acc-prepaid-1');
    assert.strictEqual(typeof bal, 'number', 'BillingAdapter.getBalance must return a number');
    const overdue = await billingAdapter.getOverdueInfo('acc-2');
    assert.strictEqual(overdue.hasOverdue, true, 'BillingAdapter.getOverdueInfo must detect overdue bill');
    assert(overdue.maxOverdueDays > 30, 'Overdue days should be > 30 for acc-2');
    console.log('✓ BillingAdapter verified against BillingMock');

    // 2. Provisioning Adapter (Success, Failure, Timeout + Retry)
    setProvisioningMode('SUCCESS', 10);
    const provOk = await provisioningAdapter.provision({
        connectionId: 'conn-1',
        msisdn: '9876543210',
        action: 'ACTIVATE_PLAN',
        payload: { planId: 'plan-max-5g' },
        idempotencyKey: `adap-ok-${Date.now()}`
    });
    assert.strictEqual(provOk.success, true);
    assert.strictEqual(provOk.status, 'ACTIVE');

    setProvisioningMode('TIMEOUT', 10);
    const provTimeout = await provisioningAdapter.provision({
        connectionId: 'conn-1',
        msisdn: '9876543210',
        action: 'ACTIVATE_PLAN',
        payload: { planId: 'plan-max-5g' },
        idempotencyKey: `adap-to-${Date.now()}`,
        maxRetries: 3
    });
    assert.strictEqual(provTimeout.success, false);
    assert.strictEqual(provTimeout.status, 'FAILED');
    assert.strictEqual(provTimeout.attempts, 3, 'ProvisioningAdapter must retry 3 times on timeout');
    setProvisioningMode('SUCCESS', 10);
    console.log('✓ ProvisioningAdapter verified (Success + Timeout 3x Retry)');

    // 3. Mediation Adapter (Normal vs Delayed > 15m Degradation)
    setMediationDelayed(false);
    const normalDeg = mediationAdapter.checkDegradation();
    assert.strictEqual(normalDeg.isDelayed, false);
    assert.strictEqual(normalDeg.banner, null);

    setMediationDelayed(true);
    const delayedDeg = mediationAdapter.checkDegradation();
    assert.strictEqual(delayedDeg.isDelayed, true);
    assert(delayedDeg.banner && delayedDeg.banner.startsWith('Usage as of '), 'Degradation banner must start with "Usage as of"');
    setMediationDelayed(false);
    console.log('✓ MediationAdapter verified (Normal & >15m Graceful Degradation Banner)');

    // 4. Payment Adapter (Intent, Charge Success/Failure, Webhook HMAC Signature)
    const intent = await paymentAdapter.createIntent({ amount: 25, accountId: 'acc-prepaid-1' });
    assert(intent.intentId.startsWith('pi_'), 'Payment intent ID must be created');

    setPaymentMode('SUCCESS');
    const chargeOk = await paymentAdapter.charge({ intentId: intent.intentId, amount: 25 });
    assert.strictEqual(chargeOk.status, 'SUCCESS');

    const chargeFailConvention = await paymentAdapter.charge({ intentId: intent.intentId, amount: 19.99 });
    assert.strictEqual(chargeFailConvention.status, 'FAILED', 'Amounts ending in .99 must simulate failure');

    const webhookPayload = JSON.stringify({ event: 'payment.succeeded', gatewayRef: chargeOk.gatewayRef });
    const sig = paymentMock.generateWebhookSignature(webhookPayload);
    assert.strictEqual(paymentAdapter.verifySignature(webhookPayload, sig), true, 'Valid HMAC signature must verify');
    console.log('✓ PaymentAdapter verified (Intent, Charge, Failure, HMAC Signature)');

    // 5. SMS Adapter (Inbox logging + Delivery failure mode)
    clearSmsInbox();
    setSmsDeliveryMode('SUCCESS');
    const smsOk = await smsAdapter.send('9876543210', 'Adapter integration test SMS', 'NOTIFICATION');
    assert.strictEqual(smsOk.success, true);
    assert.strictEqual(getSmsInbox('9876543210').length, 1);

    setSmsDeliveryMode('FAILURE');
    const smsFail = await smsAdapter.send('9876543210', 'Should fail', 'NOTIFICATION');
    assert.strictEqual(smsFail.success, false);
    setSmsDeliveryMode('SUCCESS');
    console.log('✓ SmsAdapter verified (Inbox & Delivery Failure simulation)');

    console.log('★ All 5 Integration Adapters Passed!');
    return true;
}

if (process.argv[1].endsWith('adapters.test.js')) {
    runAdapterIntegrationTests();
}
