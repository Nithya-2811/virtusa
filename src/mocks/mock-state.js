// In-memory mock service configuration and inspection state
export const mockState = {
    provisioning: {
        mode: 'SUCCESS', // 'SUCCESS' | 'FAILURE' | 'TIMEOUT'
        latencyMs: 100,
        forcedFailMsisdns: new Set(['9800000004']), // Magic msisdn for AC-04 test
    },
    paymentGateway: {
        mode: 'SUCCESS', // 'SUCCESS' | 'FAILURE'
        secretKey: 'mock-pg-webhook-secret-xyz'
    },
    smsGateway: {
        mode: 'SUCCESS', // 'SUCCESS' | 'FAILURE'
        inbox: [] // { id, to, message, type: 'OTP'|'ALERT'|'NOTIFICATION', timestamp }
    },
    usageMediation: {
        isDelayed: false, // If true, last feed timestamp is > 15 mins ago
        lastFeedTimestamp: new Date().toISOString()
    }
};

export function setProvisioningMode(mode, latencyMs = 100) {
    mockState.provisioning.mode = mode;
    mockState.provisioning.latencyMs = latencyMs;
}

export function setPaymentMode(mode) {
    mockState.paymentGateway.mode = mode;
}

export function setSmsDeliveryMode(mode) {
    mockState.smsGateway.mode = mode;
}

export function setMediationDelayed(delayed) {
    mockState.usageMediation.isDelayed = delayed;
    if (delayed) {
        // Set feed time to 25 minutes ago
        mockState.usageMediation.lastFeedTimestamp = new Date(Date.now() - 25 * 60 * 1000).toISOString();
    } else {
        mockState.usageMediation.lastFeedTimestamp = new Date().toISOString();
    }
}

export function addSmsToInbox(to, message, type = 'NOTIFICATION') {
    const entry = {
        id: `sms-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        to,
        message,
        type,
        timestamp: new Date().toISOString()
    };
    mockState.smsGateway.inbox.unshift(entry);
    // Keep max 200 messages
    if (mockState.smsGateway.inbox.length > 200) {
        mockState.smsGateway.inbox.pop();
    }
    return entry;
}

export function getSmsInbox(to = null) {
    if (to) {
        return mockState.smsGateway.inbox.filter(item => item.to === to);
    }
    return mockState.smsGateway.inbox;
}

export function clearSmsInbox() {
    mockState.smsGateway.inbox = [];
}
