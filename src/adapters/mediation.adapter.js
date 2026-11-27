import { mediationMock } from '../mocks/mediation.mock.js';

export class MediationAdapter {
    async emitUsage(event) {
        return mediationMock.emitUsageEvent(event);
    }

    getLastFeedTime() {
        return mediationMock.getLastFeedTimestamp();
    }

    checkDegradation() {
        const isDelayed = mediationMock.isFeedDelayed();
        const lastUpdated = mediationMock.getLastFeedTimestamp();
        return {
            isDelayed,
            lastUpdated,
            banner: isDelayed ? `Usage as of ${new Date(lastUpdated).toLocaleTimeString()}` : null
        };
    }
}

export const mediationAdapter = new MediationAdapter();
