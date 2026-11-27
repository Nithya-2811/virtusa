import { mockState } from './mock-state.js';
import { queryOne, execute, transaction } from '../db/database.js';

export const mediationMock = {
    // Generate a usage event for a connection
    async emitUsageEvent({ connectionId, type = 'data', quantityMb = 500, sourceRef = 'CELL-TOWER-44' }) {
        // Record raw usage
        const recordId = `rec-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        execute(`
            INSERT INTO usage_records (id, connection_id, type, quantity, started_at, source_ref)
            VALUES (?, ?, ?, ?, datetime('now'), ?)
        `, [recordId, connectionId, type, quantityMb, sourceRef]);

        // If not delayed, update feed timestamp
        if (!mockState.usageMediation.isDelayed) {
            mockState.usageMediation.lastFeedTimestamp = new Date().toISOString();
        }

        return {
            recordId,
            connectionId,
            type,
            quantity: quantityMb,
            timestamp: new Date().toISOString()
        };
    },

    getLastFeedTimestamp() {
        return mockState.usageMediation.lastFeedTimestamp;
    },

    isFeedDelayed() {
        if (mockState.usageMediation.isDelayed) return true;
        const feedTime = new Date(mockState.usageMediation.lastFeedTimestamp).getTime();
        const diffMinutes = (Date.now() - feedTime) / (1000 * 60);
        return diffMinutes > 15;
    }
};
