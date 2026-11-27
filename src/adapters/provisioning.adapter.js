import { provisioningMock } from '../mocks/provisioning.mock.js';

export class ProvisioningAdapter {
    async provision({ connectionId, msisdn, action, payload, idempotencyKey, overrideMode, maxRetries = 3 }) {
        let attempts = 0;
        let lastError = null;

        while (attempts < maxRetries) {
            attempts++;
            try {
                const result = await provisioningMock.executeProvisioning({
                    connectionId,
                    msisdn,
                    action,
                    payload,
                    idempotencyKey,
                    overrideMode
                });

                return {
                    success: result.status === 'ACTIVE',
                    status: result.status,
                    error: result.error,
                    provisioningRef: result.provisioningRef,
                    attempts
                };
            } catch (err) {
                lastError = err;
                // If timeout, retry with backoff
                if (attempts < maxRetries) {
                    const backoffMs = Math.pow(2, attempts) * 50; // fast backoff for tests
                    await new Promise(r => setTimeout(r, backoffMs));
                }
            }
        }

        return {
            success: false,
            status: 'FAILED',
            error: lastError ? lastError.message : 'Provisioning failed after retries',
            provisioningRef: null,
            attempts
        };
    }
}

export const provisioningAdapter = new ProvisioningAdapter();
