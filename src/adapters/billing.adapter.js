import { billingMock } from '../mocks/billing.mock.js';

export class BillingAdapter {
    async getBalance(accountId) {
        return billingMock.getAccountBalance(accountId);
    }

    async getOverdueInfo(accountId) {
        return billingMock.getOverdueInfo(accountId);
    }

    async processBillingPayment(accountId, amount) {
        return billingMock.recordPayment(accountId, amount);
    }
}

export const billingAdapter = new BillingAdapter();
