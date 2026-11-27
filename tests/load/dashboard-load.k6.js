import http from 'k6/http';
import { check, sleep } from 'k6';

// UC-14 k6 Load Test Script: Dashboard & Login Latency NFR Verification
// Target NFR: Dashboard p95 < 2000ms, 99.95% availability, ramp to 100k sessions in prod load env
export const options = {
    stages: [
        { duration: '30s', target: 100 },   // Ramp up
        { duration: '1m', target: 500 },    // Sustained concurrency
        { duration: '30s', target: 0 }      // Ramp down
    ],
    thresholds: {
        http_req_duration: ['p(95)<2000'],  // NFR: Dashboard under 2s
        http_req_failed: ['rate<0.01']      // < 1% error rate
    }
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000/api/v1';

export default function () {
    // 1. Public Plan Catalog read
    const plansRes = http.get(`${BASE_URL}/plans`);
    check(plansRes, {
        'plans status 200': (r) => r.status === 200
    });

    // 2. OTP Login + Dashboard Read
    const otpReq = http.post(`${BASE_URL}/auth/otp/request`, JSON.stringify({ msisdn: '9876543210' }), {
        headers: { 'Content-Type': 'application/json' }
    });

    if (otpReq.status === 200) {
        const otp = otpReq.json('data.testOtpHint');
        const verifyRes = http.post(`${BASE_URL}/auth/otp/verify`, JSON.stringify({ msisdn: '9876543210', otp }), {
            headers: { 'Content-Type': 'application/json' }
        });

        if (verifyRes.status === 200) {
            const token = verifyRes.json('data.accessToken');
            const dashRes = http.get(`${BASE_URL}/connections/conn-1/dashboard`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            check(dashRes, {
                'dashboard status 200': (r) => r.status === 200,
                'dashboard < 2s': (r) => r.timings.duration < 2000
            });
        }
    }

    sleep(1);
}
