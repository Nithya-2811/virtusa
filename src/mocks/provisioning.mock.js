import { mockState } from './mock-state.js';

export const provisioningMock = {
    async executeProvisioning({ connectionId, msisdn, action, payload, idempotencyKey, overrideMode }) {
        const mode = overrideMode || mockState.provisioning.mode;

        // Simulate network latency if configured
        if (mockState.provisioning.latencyMs > 0) {
            await new Promise(r => setTimeout(r, Math.min(mockState.provisioning.latencyMs, 1000)));
        }

        // Check if magic MSISDN or mode dictates failure
        if (msisdn && mockState.provisioning.forcedFailMsisdns.has(msisdn)) {
            return {
                status: 'FAILED',
                error: 'Provisioning rejected by HLR/HSS for test MSISDN',
                provisioningRef: null
            };
        }

        if (mode === 'TIMEOUT') {
            const err = new Error('Provisioning gateway timed out after 5000ms');
            err.code = 'ETIMEDOUT';
            throw err;
        }

        if (mode === 'FAILURE') {
            return {
                status: 'FAILED',
                error: 'Network provisioning element returned error 503',
                provisioningRef: null
            };
        }

        // Mode is SUCCESS
        return {
            status: 'ACTIVE',
            error: null,
            provisioningRef: `PROV-${Date.now()}-${Math.floor(Math.random() * 100000)}`
        };
    }
};
