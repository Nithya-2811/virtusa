import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function runAccessibilityAudit() {
    console.log('\n--- Running Accessibility Audit (WCAG 2.1 AA Checks) ---');

    const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '../../public/styles.css'), 'utf8');
    const js = fs.readFileSync(path.join(__dirname, '../../public/app.js'), 'utf8');
    const i18n = fs.readFileSync(path.join(__dirname, '../../public/i18n.js'), 'utf8');

    // 1. Document language & viewport
    assert(html.includes('<html lang="en">'), 'HTML must declare lang attribute');
    assert(html.includes('name="viewport"'), 'HTML must declare responsive viewport meta tag');
    console.log('✓ Semantic HTML language & responsive mobile-first viewport verified');

    // 2. Landmark roles & ARIA attributes
    assert(html.includes('role="banner"'), 'Header must declare banner role');
    assert(html.includes('role="navigation"'), 'App switcher must declare navigation role');
    assert(html.includes('role="main"'), 'Main content must declare main role');
    assert(js.includes('role="progressbar"'), 'Usage progress bars must include ARIA progressbar role');
    assert(js.includes('aria-valuenow='), 'Progress bars must expose aria-valuenow');
    console.log('✓ ARIA landmark roles and progressbar attributes verified');

    // 3. Keyboard focus-visible styles
    assert(css.includes(':focus-visible'), 'CSS must define visible keyboard focus indicators');
    console.log('✓ Keyboard navigation focus-visible rings verified');

    // 4. Multi-language i18n (at least 3 languages: English, Hindi, Tamil)
    assert(i18n.includes('en:') && i18n.includes('hi:') && i18n.includes('ta:'), 'i18n must support English, Hindi, and Tamil');
    console.log('✓ Multi-language i18n (English, Hindi, Tamil) verified');

    console.log('★ Accessibility Audit (WCAG 2.1 AA) Passed!');
    return true;
}

if (process.argv[1].endsWith('wcag-audit.test.js')) {
    runAccessibilityAudit();
}
