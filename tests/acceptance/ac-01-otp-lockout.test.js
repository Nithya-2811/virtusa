import assert from 'node:assert';
import { authService, authStore } from '../../src/modules/auth/auth.service.js';

export async function runAc01Test() {
    console.log('\n--- Running AC-01: OTP 3 Wrong Attempts & 15-Minute Lockout Test ---');
    const testMsisdn = '9876543210';
    authStore.clear();

    // 1. Request OTP
    const reqResult = await authService.requestOtp({ msisdn: testMsisdn });
    assert.strictEqual(reqResult.success, true, 'OTP request should succeed');
    console.log('✓ Step 1: OTP requested successfully');

    // 2. First wrong attempt
    try {
        await authService.verifyOtp({ msisdn: testMsisdn, otp: '000000' });
        assert.fail('Should fail on wrong OTP');
    } catch (err) {
        assert.strictEqual(err.status, 401);
        assert.strictEqual(err.attemptsRemaining, 2);
        console.log('✓ Step 2: 1st wrong attempt caught (2 attempts remaining)');
    }

    // 3. Second wrong attempt
    try {
        await authService.verifyOtp({ msisdn: testMsisdn, otp: '111111' });
        assert.fail('Should fail on wrong OTP');
    } catch (err) {
        assert.strictEqual(err.status, 401);
        assert.strictEqual(err.attemptsRemaining, 1);
        console.log('✓ Step 3: 2nd wrong attempt caught (1 attempt remaining)');
    }

    // 4. Third wrong attempt
    try {
        await authService.verifyOtp({ msisdn: testMsisdn, otp: '222222' });
        assert.fail('Should fail on wrong OTP');
    } catch (err) {
        assert.strictEqual(err.status, 401);
        assert.strictEqual(err.attemptsRemaining, 0);
        console.log('✓ Step 4: 3rd wrong attempt caught (0 attempts remaining, locked for 15 min)');
    }

    // 5. Fourth attempt -> MUST return HTTP 423 Locked with remaining time!
    try {
        await authService.verifyOtp({ msisdn: testMsisdn, otp: '333333' });
        assert.fail('4th attempt must return HTTP 423 Locked');
    } catch (err) {
        assert.strictEqual(err.status, 423, `Expected HTTP 423 Locked but received ${err.status}`);
        assert(err.remainingSeconds > 0, 'Remaining lock seconds must be > 0');
        assert(err.message.includes('locked for 15 minutes') || err.message.includes('Locked for 15 minutes'), 'Error message must specify 15-minute lockout');
        console.log(`✓ Step 5: 4th attempt returned HTTP 423 Locked with ${err.remainingSeconds}s remaining`);
    }

    console.log('★ AC-01 PASSED: 3 wrong OTPs then 4th returned locked for 15 min (HTTP 423)');
    return true;
}

if (process.argv[1].endsWith('ac-01-otp-lockout.test.js')) {
    runAc01Test();
}
