import crypto from 'node:crypto';
import { mockState } from './mock-state.js';

export const paymentMock = {
    async createPaymentIntent({ amount, currency = 'USD', customerId, accountId, idempotencyKey }) {
        const intentId = `pi_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        return {
            intentId,
            amount,
            currency,
            status: 'REQUIRES_PAYMENT_METHOD',
            clientSecret: `${intentId}_secret_${crypto.randomBytes(8).toString('hex')}`
        };
    },

    async processCharge({ intentId, amount, paymentMethod = 'card_test', overrideMode }) {
        const mode = overrideMode || mockState.paymentGateway.mode;

        // Card testing conventions: amounts ending in .99 fail
        if (mode === 'FAILURE' || (amount % 1 === 0.99)) {
            return {
                status: 'FAILED',
                gatewayRef: null,
                failureReason: 'Card was declined by issuing bank (Test simulation)'
            };
        }

        const gatewayRef = `ch_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        return {
            status: 'SUCCESS',
            gatewayRef,
            amountPaid: amount,
            capturedAt: new Date().toISOString()
        };
    },

    generateWebhookSignature(payload) {
        return crypto
            .createHmac('sha256', mockState.paymentGateway.secretKey)
            .update(typeof payload === 'string' ? payload : JSON.stringify(payload))
            .digest('hex');
    },

    verifyWebhookSignature(payload, signature) {
        const expected = this.generateWebhookSignature(payload);
        return crypto.timingSafeEqual(Buffer.from(signature, 'utf8'), Buffer.from(expected, 'utf8'));
    }
};
