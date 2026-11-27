import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAc01Test } from './acceptance/ac-01-otp-lockout.test.js';
import { runAc02Test } from './acceptance/ac-02-alert-threshold.test.js';
import { runAc03Test } from './acceptance/ac-03-downgrade-schedule.test.js';
import { runAc04Test } from './acceptance/ac-04-provisioning-refund.test.js';
import { runAc05Test } from './acceptance/ac-05-overdue-block.test.js';
import { runAc06Test } from './acceptance/ac-06-family-cap-restrict.test.js';
import { runAc07Test } from './acceptance/ac-07-future-launch-date.test.js';
import { runAc08Test } from './acceptance/ac-08-goodwill-approval.test.js';
import { runEligibilityUnitTests } from './unit/eligibility.test.js';
import { runProRataUnitTests } from './unit/pro-rata.test.js';
import { runSlaUnitTests } from './unit/sla.test.js';
import { runOrderFlowIntegrationTests } from './integration/order-flow.test.js';
import { runAdapterIntegrationTests } from './integration/adapters.test.js';
import { runApiE2ETests } from './e2e/api-e2e.test.js';
import { runPerformanceBenchmark } from './load/benchmark.js';
import { runAccessibilityAudit } from './accessibility/wcag-audit.test.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
    console.log('======================================================================');
    console.log('UC-14 TELECOM PORTAL: FULL AUTOMATED TEST SUITE & ACCEPTANCE RUNNER');
    console.log('======================================================================');

    const results = [];
    const startTime = Date.now();

    const testList = [
        { name: 'Unit: Eligibility Rule Evaluator', fn: runEligibilityUnitTests },
        { name: 'Unit: Pro-Rata Downgrade/Upgrade Formula', fn: runProRataUnitTests },
        { name: 'Unit: SLA Countdown & Breach Monitor', fn: runSlaUnitTests },
        { name: 'Integration: All 5 Anti-Corruption Adapters', fn: runAdapterIntegrationTests },
        { name: 'Integration: Order Flow & Idempotency Key', fn: runOrderFlowIntegrationTests },
        { name: 'E2E: Full HTTP API Gateway, Auth, RBAC & Mocks', fn: runApiE2ETests },
        { name: 'AC-01: 3 wrong OTPs then 4th returns locked for 15 min (HTTP 423)', fn: runAc01Test },
        { name: 'AC-02: 8 of 10 GB used triggers exactly one 80% alert', fn: runAc02Test },
        { name: 'AC-03: Postpaid downgrade confirmation shows next cycle start date', fn: runAc03Test },
        { name: 'AC-04: Provisioning failure on prepaid add-on gives refund plus notification', fn: runAc04Test },
        { name: 'AC-05: 35-day overdue bill blocks add-on and shows pay-bill prompt', fn: runAc05Test },
        { name: 'AC-06: 5 GB cap reached restricts data and notifies both users', fn: runAc06Test },
        { name: 'AC-07: Future-dated plan appears only after launch date', fn: runAc07Test },
        { name: 'AC-08: Goodwill credit above threshold is Pending Approval', fn: runAc08Test },
        { name: 'NFR Performance: Dashboard p95 Latency (< 2000ms)', fn: () => runPerformanceBenchmark(200) },
        { name: 'NFR Accessibility: WCAG 2.1 AA & Multi-Language Audit', fn: runAccessibilityAudit }
    ];

    for (const t of testList) {
        const tStart = Date.now();
        try {
            await t.fn();
            results.push({ name: t.name, status: 'PASSED', durationMs: Date.now() - tStart });
        } catch (err) {
            console.error(`\n❌ FAILED: ${t.name}`);
            console.error(err);
            results.push({ name: t.name, status: 'FAILED', durationMs: Date.now() - tStart, error: err.message });
        }
    }

    const totalDuration = Date.now() - startTime;

    console.log('\n======================================================================');
    console.log('                     FINAL TEST SCORECARD REPORT                      ');
    console.log('======================================================================');

    let allPassed = true;
    for (const r of results) {
        const icon = r.status === 'PASSED' ? '✅' : '❌';
        console.log(`${icon} [${r.status}] ${r.name} (${r.durationMs}ms)`);
        if (r.status === 'FAILED') allPassed = false;
    }

    console.log('======================================================================');
    const passedCount = results.filter(r => r.status === 'PASSED').length;
    console.log(`Summary: ${passedCount}/${results.length} tests passed in ${totalDuration}ms.`);
    console.log('======================================================================\n');

    // Write persistent test report artifact to docs/test-reports/TEST_REPORT.md
    const reportDir = path.join(__dirname, '../docs/test-reports');
    if (!fs.existsSync(reportDir)) {
        fs.mkdirSync(reportDir, { recursive: true });
    }
    const reportLines = [
        '# UC-14 Automated Test & Quality Gate Report',
        '',
        `- **Executed At**: ${new Date().toISOString()}`,
        `- **Total Suites**: ${results.length}`,
        `- **Passed**: ${passedCount}`,
        `- **Failed**: ${results.length - passedCount}`,
        `- **Total Duration**: ${totalDuration} ms`,
        '',
        '| Test Suite | Status | Duration (ms) |',
        '| :--- | :---: | :---: |',
        ...results.map(r => `| ${r.name} | ${r.status === 'PASSED' ? '✅ PASSED' : '❌ FAILED'} | ${r.durationMs} |`),
        ''
    ];
    fs.writeFileSync(path.join(reportDir, 'TEST_REPORT.md'), reportLines.join('\n'), 'utf8');

    if (!allPassed) {
        process.exit(1);
    }
}

main().catch(err => {
    console.error('Fatal test runner failure:', err);
    process.exit(1);
});
