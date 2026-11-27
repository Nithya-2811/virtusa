import { mockState, addSmsToInbox } from './mock-state.js';

export const smsMock = {
    async sendSms({ to, message, type = 'NOTIFICATION' }) {
        if (mockState.smsGateway.mode === 'FAILURE') {
            return {
                success: false,
                error: 'SMS Gateway provider error: Undeliverable network destination',
                messageId: null
            };
        }

        const smsEntry = addSmsToInbox(to, message, type);
        return {
            success: true,
            error: null,
            messageId: smsEntry.id,
            timestamp: smsEntry.timestamp
        };
    }
};
