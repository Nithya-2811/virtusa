import assert from 'node:assert';
import { eligibilityEngine } from '../../src/modules/catalog/eligibility.engine.js';

export function runEligibilityUnitTests() {
    console.log('\n--- Running Unit Tests: Eligibility Engine ---');

    const sampleCustomer = { id: 'c1', type: 'individual' };
    const sampleAccount = { id: 'a1', account_type: 'postpaid', balance: 100.0 };
    const sampleConnection = { id: 'conn1', activated_on: '2024-01-01', created_at: '2024-01-01' };

    // Test 1: Customer Type Rule Match
    const res1 = eligibilityEngine.evaluateRules({
        customer: sampleCustomer,
        account: sampleAccount,
        connection: sampleConnection,
        currentPlanId: 'plan-1',
        rules: [{ rule_type: 'customer_type', operator: 'EQUALS', value: 'individual' }]
    });
    assert.strictEqual(res1.eligible, true);
    console.log('✓ Rule 1: Customer type EQUALS individual passed');

    // Test 2: Customer Type Rule Mismatch
    const res2 = eligibilityEngine.evaluateRules({
        customer: sampleCustomer,
        account: sampleAccount,
        connection: sampleConnection,
        currentPlanId: 'plan-1',
        rules: [{ rule_type: 'customer_type', operator: 'EQUALS', value: 'business' }]
    });
    assert.strictEqual(res2.eligible, false);
    assert(res2.reasons.length > 0);
    console.log('✓ Rule 2: Customer type mismatch correctly returned not eligible');

    // Test 3: Tenure Months Rule
    const res3 = eligibilityEngine.evaluateRules({
        customer: sampleCustomer,
        account: sampleAccount,
        connection: sampleConnection, // Activated > 12 months ago
        currentPlanId: 'plan-1',
        rules: [{ rule_type: 'tenure_months', operator: 'GREATER_THAN_EQUAL', value: '6' }]
    });
    assert.strictEqual(res3.eligible, true);
    console.log('✓ Rule 3: Tenure threshold >= 6 months passed');

    console.log('★ Eligibility Engine Unit Tests Passed!');
    return true;
}

if (process.argv[1].endsWith('eligibility.test.js')) {
    runEligibilityUnitTests();
}
