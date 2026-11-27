import assert from 'node:assert';
import { performance } from 'node:perf_hooks';
import { dashboardService } from '../../src/modules/dashboard/dashboard.service.js';

export async function runPerformanceBenchmark(iterations = 200) {
    console.log(`\n--- Running Performance Benchmark: Dashboard p95 Latency (${iterations} requests) ---`);
    const latencies = [];

    for (let i = 0; i < iterations; i++) {
        const start = performance.now();
        await dashboardService.getDashboard('conn-1');
        const elapsed = performance.now() - start;
        latencies.push(elapsed);
    }

    latencies.sort((a, b) => a - b);
    const p50 = latencies[Math.floor(latencies.length * 0.50)];
    const p95 = latencies[Math.floor(latencies.length * 0.95)];
    const p99 = latencies[Math.floor(latencies.length * 0.99)];

    console.log(`✓ Dashboard latency: p50=${p50.toFixed(2)}ms, p95=${p95.toFixed(2)}ms, p99=${p99.toFixed(2)}ms`);
    assert(p95 < 2000, `NFR violation: Dashboard p95 (${p95}ms) must be under 2000ms`);
    console.log('★ Performance Benchmark PASSED (p95 well under 2000ms NFR target)!');
    return { p50, p95, p99 };
}

if (process.argv[1].endsWith('benchmark.js')) {
    runPerformanceBenchmark();
}
