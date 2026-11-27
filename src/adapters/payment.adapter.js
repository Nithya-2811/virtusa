import { paymentMock } from '../mocks/payment.mock.js';

export class PaymentAdapter {
    async createIntent(params) {
        return paymentMock.createPaymentIntent(params);
    }

    async charge(params) {
        return paymentMock.processCharge(params);
    }

    verifySignature(payload, signature) {
        return paymentMock.verifyWebhookSignature(payload, signature);
    }
}

export const paymentAdapter = new PaymentAdapter();
