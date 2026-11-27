import { smsMock } from '../mocks/sms.mock.js';

export class SmsAdapter {
    async send(to, message, type = 'NOTIFICATION') {
        return smsMock.sendSms({ to, message, type });
    }
}

export const smsAdapter = new SmsAdapter();
