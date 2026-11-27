import { t, setLanguage, getCurrentLang } from './i18n.js';

// Global state
const state = {
    currentApp: 'customer', // 'customer' | 'agent' | 'admin' | 'mock'
    currentCustomerTab: 'dashboard', // 'dashboard' | 'usage' | 'plans' | 'bills' | 'family' | 'services' | 'tickets'
    currentAgentTab: 'search', // 'search' | 'customer360' | 'goodwill'
    currentAdminTab: 'plans', // 'plans' | 'rules' | 'config' | 'staff'
    authToken: localStorage.getItem('token') || null,
    currentUser: JSON.parse(localStorage.getItem('user') || 'null'),
    staffToken: localStorage.getItem('staffToken') || null,
    currentStaff: JSON.parse(localStorage.getItem('staffUser') || 'null'),
    dashboardData: null,
    smsInbox: [],
    mockStatus: {}
};

// API Helper
async function apiCall(endpoint, { method = 'GET', body = null, token = null } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const isStaffReq = state.currentApp === 'agent' || state.currentApp === 'admin' ||
                       endpoint.startsWith('/agent') || endpoint.startsWith('/admin') ||
                       endpoint.startsWith('/goodwill') || endpoint.startsWith('/audit');
    const activeToken = token || (isStaffReq ? (state.staffToken || state.authToken) : (state.authToken || state.staffToken));
    if (activeToken) {
        headers['Authorization'] = `Bearer ${activeToken}`;
    }

    const options = { method, headers };
    if (body) {
        options.body = JSON.stringify(body);
    }

    const res = await fetch(`/api/v1${endpoint}`, options);
    const data = await res.json();
    if (!res.ok) {
        throw data;
    }
    return data.data;
}

// Application Switcher
window.switchApp = function(app) {
    state.currentApp = app;
    document.querySelectorAll('.switch-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`btn-app-${app}`)?.classList.add('active');
    render();
};

window.changeLang = function(lang) {
    setLanguage(lang);
    render();
};

// Main Render Function
export function render() {
    const appContainer = document.getElementById('app-root');
    if (!appContainer) return;

    if (state.currentApp === 'customer') {
        renderCustomerPortal(appContainer);
    } else if (state.currentApp === 'agent') {
        renderAgentConsole(appContainer);
    } else if (state.currentApp === 'admin') {
        renderAdminConsole(appContainer);
    } else if (state.currentApp === 'mock') {
        renderMockControlPanel(appContainer);
    }
}

/* ==========================================================================
   1. CUSTOMER PORTAL
   ========================================================================== */

function renderCustomerPortal(container) {
    if (!state.authToken || !state.currentUser) {
        renderCustomerLogin(container);
        return;
    }

    container.innerHTML = `
        <div class="container">
            <!-- User Header & Language Selector -->
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 10px;">
                <div>
                    <h1 style="font-size: 1.5rem; font-weight: 700;">${t('portalTitle')}</h1>
                    <p style="color: var(--text-secondary); font-size: 0.9rem;">
                        Logged in as <strong>${state.currentUser.name}</strong> (${state.currentUser.msisdn}) • 
                        <span class="badge badge-primary">${state.currentUser.role}</span> • 
                        ${state.currentUser.accountType?.toUpperCase()}
                    </p>
                </div>
                <div style="display: flex; gap: 8px; align-items: center;">
                    <select onchange="changeLang(this.value)" class="form-select" style="width: auto; padding: 6px 10px;">
                        <option value="en" ${getCurrentLang() === 'en' ? 'selected' : ''}>English</option>
                        <option value="hi" ${getCurrentLang() === 'hi' ? 'selected' : ''}>हिन्दी (Hindi)</option>
                        <option value="ta" ${getCurrentLang() === 'ta' ? 'selected' : ''}>தமிழ் (Tamil)</option>
                    </select>
                    <button class="btn btn-secondary btn-sm" onclick="logoutCustomer()">Sign Out</button>
                </div>
            </div>

            <!-- Portal Tabs -->
            <div class="tabs-container" role="tablist">
                <button class="tab-btn ${state.currentCustomerTab === 'dashboard' ? 'active' : ''}" onclick="setCustTab('dashboard')">${t('navDashboard')}</button>
                <button class="tab-btn ${state.currentCustomerTab === 'usage' ? 'active' : ''}" onclick="setCustTab('usage')">${t('navUsage')}</button>
                <button class="tab-btn ${state.currentCustomerTab === 'plans' ? 'active' : ''}" onclick="setCustTab('plans')">${t('navPlans')}</button>
                <button class="tab-btn ${state.currentCustomerTab === 'bills' ? 'active' : ''}" onclick="setCustTab('bills')">${t('navBills')}</button>
                <button class="tab-btn ${state.currentCustomerTab === 'family' ? 'active' : ''}" onclick="setCustTab('family')">${t('navFamily')}</button>
                <button class="tab-btn ${state.currentCustomerTab === 'services' ? 'active' : ''}" onclick="setCustTab('services')">${t('navRequests')}</button>
                <button class="tab-btn ${state.currentCustomerTab === 'tickets' ? 'active' : ''}" onclick="setCustTab('tickets')">${t('navTickets')}</button>
            </div>

            <!-- Tab Content -->
            <div id="customer-tab-content">
                Loading...
            </div>
        </div>
    `;

    loadCustomerTabContent();
}

function renderCustomerLogin(container) {
    container.innerHTML = `
        <div class="container" style="max-width: 440px; margin-top: 40px;">
            <div class="card" style="padding: 32px;">
                <h2 style="font-size: 1.5rem; font-weight: 700; margin-bottom: 8px;">${t('loginTitle')}</h2>
                <p style="color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 24px;">${t('loginSubtitle')}</p>

                <div id="login-error-box"></div>

                <div class="form-group" id="step-msisdn">
                    <label class="form-label">${t('msisdnLabel')}</label>
                    <input type="tel" id="input-msisdn" class="form-input" placeholder="${t('msisdnPlaceholder')}" value="9876543210" />
                    <button class="btn btn-primary" style="width: 100%; margin-top: 14px;" onclick="requestLoginOtp()">${t('sendOtp')}</button>
                    <p style="font-size: 0.75rem; color: var(--text-muted); margin-top: 8px;">
                        Quick test numbers: <code>9876543210</code> (Owner), <code>9876543211</code> (Member), <code>9876543212</code> (Overdue)
                    </p>
                </div>

                <div class="form-group" id="step-otp" style="display: none;">
                    <label class="form-label">${t('otpLabel')}</label>
                    <input type="text" id="input-otp" class="form-input" placeholder="6-digit OTP" maxlength="6" style="letter-spacing: 4px; font-size: 1.2rem; text-align: center;" />
                    <div id="otp-hint-badge" style="margin: 8px 0;"></div>
                    <button class="btn btn-primary" style="width: 100%; margin-top: 10px;" onclick="verifyLoginOtp()">${t('verifyOtp')}</button>
                    <button class="btn btn-secondary" style="width: 100%; margin-top: 8px;" onclick="requestLoginOtp()">${t('resendOtp')}</button>
                </div>
            </div>
        </div>
    `;
}

window.requestLoginOtp = async function() {
    const msisdn = document.getElementById('input-msisdn').value.trim();
    const errBox = document.getElementById('login-error-box');
    errBox.innerHTML = '';

    try {
        const res = await apiCall('/auth/otp/request', { method: 'POST', body: { msisdn } });
        document.getElementById('step-msisdn').style.display = 'none';
        document.getElementById('step-otp').style.display = 'block';

        const hintBadge = document.getElementById('otp-hint-badge');
        hintBadge.innerHTML = `<span class="badge badge-success">Test OTP: ${res.testOtpHint}</span>`;
        document.getElementById('input-otp').value = res.testOtpHint;
    } catch (err) {
        if (err.status === 423) {
            errBox.innerHTML = `<div class="error-banner"><strong>🔒 ${t('lockoutWarning')}</strong><br/>${err.error}</div>`;
        } else {
            errBox.innerHTML = `<div class="error-banner">${err.error || 'Failed to request OTP'}</div>`;
        }
    }
};

window.verifyLoginOtp = async function() {
    const msisdn = document.getElementById('input-msisdn').value.trim();
    const otp = document.getElementById('input-otp').value.trim();
    const errBox = document.getElementById('login-error-box');
    errBox.innerHTML = '';

    try {
        const res = await apiCall('/auth/otp/verify', { method: 'POST', body: { msisdn, otp } });
        state.authToken = res.accessToken;
        state.currentUser = res.user;
        localStorage.setItem('token', res.accessToken);
        localStorage.setItem('user', JSON.stringify(res.user));
        render();
    } catch (err) {
        if (err.status === 423) {
            errBox.innerHTML = `<div class="error-banner"><strong>🔒 ${t('lockoutWarning')}</strong><br/>${err.error}</div>`;
        } else {
            errBox.innerHTML = `<div class="error-banner">${err.error || 'Verification failed'}</div>`;
        }
    }
};

window.logoutCustomer = function() {
    state.authToken = null;
    state.currentUser = null;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    render();
};

window.setCustTab = function(tab) {
    state.currentCustomerTab = tab;
    render();
};

// Customer Tab Content Switcher
async function loadCustomerTabContent() {
    const content = document.getElementById('customer-tab-content');
    if (!content) return;

    try {
        if (state.currentCustomerTab === 'dashboard') {
            await renderDashboardTab(content);
        } else if (state.currentCustomerTab === 'plans') {
            await renderPlansTab(content);
        } else if (state.currentCustomerTab === 'bills') {
            await renderBillsTab(content);
        } else if (state.currentCustomerTab === 'family') {
            await renderFamilyCapsTab(content);
        } else if (state.currentCustomerTab === 'services') {
            await renderServicesTab(content);
        } else if (state.currentCustomerTab === 'tickets') {
            await renderTicketsTab(content);
        } else if (state.currentCustomerTab === 'usage') {
            await renderUsageTab(content);
        }
    } catch (err) {
        content.innerHTML = `<div class="error-banner">Error loading content: ${err.error || err.message}</div>`;
    }
}

// 1.1 Dashboard Tab
async function renderDashboardTab(content) {
    const d = await apiCall(`/connections/${state.currentUser.connectionId}/dashboard`);
    state.dashboardData = d;

    let bannerHtml = '';
    if (d.degradationBanner) {
        bannerHtml = `<div class="degradation-banner">⚠️ <strong>${t('degradationWarning')}</strong>: ${d.degradationBanner}</div>`;
    }
    if (d.connection.dataRestricted) {
        bannerHtml += `<div class="error-banner">🚫 <strong>${t('dataRestrictedAlert')}</strong></div>`;
    }

    let bucketsHtml = '';
    d.buckets.forEach(b => {
        const isWarning = b.percent >= 80 && b.percent < 100;
        const isDanger = b.percent >= 100;
        const colorClass = isDanger ? 'danger' : isWarning ? 'warning' : '';
        const sourceLabel = b.source === 'addon' ? `(${t('addonBucket')})` : `(${t('basePlanBucket')})`;

        bucketsHtml += `
            <div class="progress-group">
                <div class="progress-header">
                    <span>${b.type.toUpperCase()} ${sourceLabel}</span>
                    <span>${b.used} / ${b.allowance} ${b.type === 'data' ? 'MB' : b.type} (${b.percent}%)</span>
                </div>
                <div class="progress-track" role="progressbar" aria-valuenow="${b.percent}" aria-valuemin="0" aria-valuemax="100">
                    <div class="progress-bar ${colorClass}" style="width: ${b.percent}%;"></div>
                </div>
                <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">Valid till: ${b.validTill}</div>
            </div>
        `;
    });

    content.innerHTML = `
        ${bannerHtml}
        <div class="grid-cards">
            <div class="card">
                <div class="card-title">
                    <span>${t('activePlan')}</span>
                    <span class="badge badge-success">ACTIVE</span>
                </div>
                <div class="card-value">${d.plan?.name || 'No Active Plan'}</div>
                <div class="card-meta">
                    $${d.plan?.price || 0}/mo • Valid till ${d.plan?.validTill || 'N/A'}
                </div>
                ${d.plan?.pendingPlan ? `
                    <div style="margin-top: 12px; padding: 8px; background: #eff6ff; border-radius: 4px; font-size: 0.8rem; color: #1e40af;">
                        📅 <strong>${t('downgradeScheduled')}</strong>: ${d.plan.pendingPlan.name} becomes effective on <strong>${d.plan.pendingPlan.effectiveFrom}</strong>.
                    </div>
                ` : ''}
            </div>

            <div class="card">
                <div class="card-title">
                    <span>${d.account.accountType === 'prepaid' ? t('rechargeBalance') : t('currentBill')}</span>
                    <button class="btn btn-secondary btn-sm" onclick="setCustTab('${d.account.accountType === 'prepaid' ? 'plans' : 'bills'}')">
                        ${d.account.accountType === 'prepaid' ? t('rechargeNow') : t('payNow')}
                    </button>
                </div>
                <div class="card-value">
                    $${d.account.accountType === 'prepaid' ? (d.account.balance || 0).toFixed(2) : (d.account.currentBill?.amount || 0).toFixed(2)}
                </div>
                <div class="card-meta">
                    ${d.account.accountType === 'prepaid' ? 'Ready for add-ons & plan renewal' : `Due by ${d.account.currentBill?.due_date || 'N/A'}`}
                </div>
            </div>
        </div>

        <div class="card">
            <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 12px;">Usage Allowances & Add-on Buckets (FR-07)</h3>
            ${bucketsHtml || '<p style="color: var(--text-muted);">No active usage buckets found.</p>'}
        </div>
    `;
}

// 1.2 Plans Catalog Tab
async function renderPlansTab(content) {
    const plans = await apiCall('/plans');
    const addons = await apiCall('/addons');

    let plansHtml = plans.map(p => `
        <div class="card" style="display: flex; flex-direction: column; justify-content: space-between;">
            <div>
                <div class="card-title">
                    <span>${p.name}</span>
                    <span class="badge badge-primary">${p.type.toUpperCase()}</span>
                </div>
                <div class="card-value">$${p.price.toFixed(2)}<span style="font-size: 0.875rem; font-weight: normal; color: var(--text-muted);"> / ${p.validity_days} days</span></div>
                <ul style="list-style: none; padding: 0; margin: 12px 0; font-size: 0.875rem; color: var(--text-secondary);">
                    <li>📶 <strong>${(p.data_mb / 1000).toFixed(0)} GB</strong> High-speed data</li>
                    <li>📞 <strong>${p.voice_min} Mins</strong> Voice calling</li>
                    <li>💬 <strong>${p.sms}</strong> SMS messages</li>
                </ul>
            </div>
            <div style="margin-top: 14px;">
                <button class="btn btn-secondary btn-sm" style="width: 100%; margin-bottom: 6px;" onclick="checkPlanEligibility('${p.id}', '${p.name}')">${t('checkEligibility')}</button>
                <button class="btn btn-primary btn-sm" style="width: 100%;" onclick="selectPlanChange('${p.id}', '${p.name}', ${p.price}, '${p.type}')">Choose Plan</button>
            </div>
        </div>
    `).join('');

    let addonsHtml = addons.map(a => `
        <div class="card" style="display: flex; flex-direction: column; justify-content: space-between;">
            <div>
                <div class="card-title">
                    <span>${a.name}</span>
                    <span class="badge badge-success">BOOSTER</span>
                </div>
                <div class="card-value">$${a.price.toFixed(2)}<span style="font-size: 0.875rem; font-weight: normal; color: var(--text-muted);"> / ${a.validity_days} days</span></div>
                <p style="font-size: 0.875rem; color: var(--text-secondary); margin: 8px 0;">
                    ${a.data_mb > 0 ? `+${(a.data_mb / 1000).toFixed(0)} GB High-Speed Data` : ''}
                    ${a.voice_min > 0 ? `+${a.voice_min} Minutes Calling` : ''}
                </p>
            </div>
            <button class="btn btn-primary btn-sm" style="width: 100%; margin-top: 12px;" onclick="buyAddon('${a.id}', '${a.name}', ${a.price})">Buy Add-on</button>
        </div>
    `).join('');

    content.innerHTML = `
        <h2 style="font-size: 1.25rem; font-weight: 700; margin-bottom: 16px;">Base Plans Catalog</h2>
        <div class="grid-cards">${plansHtml}</div>

        <h2 style="font-size: 1.25rem; font-weight: 700; margin: 28px 0 16px;">Add-on Packs & Boosters (FR-07)</h2>
        <div class="grid-cards">${addonsHtml}</div>
    `;
}

window.checkPlanEligibility = async function(planId, planName) {
    try {
        const res = await apiCall(`/plans/${planId}/eligibility-check`, {
            method: 'POST',
            body: { connection_id: state.currentUser.connectionId }
        });
        if (res.eligible) {
            alert(`✅ ${planName}: You are fully eligible to switch to this plan!`);
        } else {
            alert(`⚠️ ${planName} Eligibility Restriction:\n\n${res.reasons.join('\n')}`);
        }
    } catch (err) {
        alert(`Error checking eligibility: ${err.error || err.message}`);
    }
};

window.selectPlanChange = async function(planId, planName, price, type) {
    const confirmChange = confirm(`Switch to "${planName}" ($${price.toFixed(2)})?\n\n• Postpaid Upgrade: Immediate pro-rata charge applied\n• Postpaid Downgrade: Scheduled to take effect next billing cycle (AC-03)\n• Prepaid: Balance deducted immediately`);
    if (!confirmChange) return;

    try {
        const res = await apiCall('/orders/plan-change', {
            method: 'POST',
            body: {
                connection_id: state.currentUser.connectionId,
                plan_id: planId,
                idempotency_key: `client-${Date.now()}`
            }
        });
        alert(`Success!\n\n${res.message}`);
        setCustTab('dashboard');
    } catch (err) {
        if (err.code === 'OVERDUE_BILL_BLOCK') {
            alert(`🚫 Action Blocked (AC-05):\n\n${err.error}\n\nPlease click "Bills & Payments" to clear your overdue balance.`);
        } else {
            alert(`Order Failed: ${err.error || err.message}`);
        }
    }
};

window.buyAddon = async function(addonId, addonName, price) {
    const confirmBuy = confirm(`Purchase add-on "${addonName}" for $${price.toFixed(2)}?`);
    if (!confirmBuy) return;

    try {
        const res = await apiCall('/orders/addon', {
            method: 'POST',
            body: {
                connection_id: state.currentUser.connectionId,
                addon_id: addonId,
                idempotency_key: `client-addon-${Date.now()}`
            }
        });
        alert(`Add-on Activated!\n\n${res.message}`);
        setCustTab('dashboard');
    } catch (err) {
        if (err.code === 'OVERDUE_BILL_BLOCK') {
            alert(`🚫 Action Blocked (AC-05):\n\n${err.error}`);
        } else {
            alert(`Purchase Failed: ${err.error || err.message}`);
        }
    }
};

// 1.3 Bills Tab
async function renderBillsTab(content) {
    const bills = await apiCall('/bills?months=12');

    let rowsHtml = bills.map(b => `
        <tr>
            <td><strong>${b.id}</strong></td>
            <td>${b.cycle_start} to ${b.cycle_end}</td>
            <td><strong>$${b.amount.toFixed(2)}</strong></td>
            <td>${b.due_date} ${b.overdue_days > 0 ? `<span class="badge badge-danger">${b.overdue_days} days overdue</span>` : ''}</td>
            <td><span class="badge ${b.status === 'PAID' ? 'badge-success' : b.status === 'OVERDUE' ? 'badge-danger' : 'badge-warning'}">${b.status}</span></td>
            <td>
                <a href="/api/v1/bills/${b.id}/pdf" target="_blank" class="btn btn-secondary btn-sm" download>PDF</a>
                ${b.status !== 'PAID' ? `<button class="btn btn-primary btn-sm" onclick="payBill('${b.id}')">Pay Now</button>` : ''}
            </td>
        </tr>
    `).join('');

    content.innerHTML = `
        <div class="card" style="margin-bottom: 24px;">
            <div class="card-title">
                <span>Account Quick Recharge (Prepaid)</span>
            </div>
            <div style="display: flex; gap: 8px; max-width: 400px; margin-top: 10px;">
                <input type="number" id="recharge-amount" class="form-input" placeholder="Amount ($)" value="25" />
                <button class="btn btn-primary" onclick="submitRecharge()">Recharge</button>
            </div>
        </div>

        <div class="card">
            <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 14px;">Statements & Invoices (Last 12 Months)</h3>
            <div class="table-container">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Invoice ID</th>
                            <th>Cycle Period</th>
                            <th>Amount</th>
                            <th>Due Date</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml || '<tr><td colspan="6">No bills on record.</td></tr>'}</tbody>
                </table>
            </div>
        </div>
    `;
}

window.submitRecharge = async function() {
    const amount = document.getElementById('recharge-amount').value;
    try {
        const res = await apiCall('/recharges', {
            method: 'POST',
            body: { connection_id: state.currentUser.connectionId, amount }
        });
        alert(res.message);
        setCustTab('dashboard');
    } catch (err) {
        alert(err.error || 'Recharge failed');
    }
};

window.payBill = async function(billId) {
    try {
        const res = await apiCall(`/bills/${billId}/pay`, { method: 'POST', body: { method: 'card' } });
        alert(res.message);
        render();
    } catch (err) {
        alert(err.error || 'Payment failed');
    }
};

// 1.4 Family Caps Tab (FR-08, AC-06)
async function renderFamilyCapsTab(content) {
    if (state.currentUser.role !== 'AccountOwner') {
        content.innerHTML = `<div class="error-banner">Only primary account owners can configure family member usage caps.</div>`;
        return;
    }

    const caps = await apiCall('/caps');
    const accountInfo = await apiCall('/accounts/me');
    const members = accountInfo.connections.filter(c => c.role !== 'owner');

    let memberRows = members.map(m => {
        const existingCap = caps.find(c => c.member_connection_id === m.id);
        const capVal = existingCap ? existingCap.data_cap_mb : 5000;
        const usedVal = existingCap ? existingCap.current_used_mb : 0;
        const percent = Math.min(100, Math.round((usedVal / capVal) * 100));

        return `
            <div class="card" style="margin-bottom: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <div>
                        <h4 style="font-weight: 700;">Member Line: ${m.msisdn}</h4>
                        <p style="font-size: 0.85rem; color: var(--text-muted);">
                            Status: <span class="badge ${m.data_restricted ? 'badge-danger' : 'badge-success'}">${m.data_restricted ? 'RESTRICTED' : 'ACTIVE'}</span> • 
                            Used: <strong>${usedVal} MB</strong> of <strong>${capVal} MB</strong> (${percent}%)
                        </p>
                    </div>
                    <div style="display: flex; gap: 8px; align-items: center;">
                        <input type="number" id="cap-input-${m.id}" class="form-input" style="width: 120px;" value="${capVal}" step="500" />
                        <span style="font-size: 0.875rem;">MB</span>
                        <button class="btn btn-primary btn-sm" onclick="saveFamilyCap('${m.id}')">${t('setCapButton')}</button>
                    </div>
                </div>
                <div class="progress-track" style="margin-top: 12px;">
                    <div class="progress-bar ${percent >= 100 ? 'danger' : ''}" style="width: ${percent}%;"></div>
                </div>
            </div>
        `;
    }).join('');

    content.innerHTML = `
        <div style="margin-bottom: 20px;">
            <h2 style="font-size: 1.25rem; font-weight: 700;">${t('familyCapTitle')}</h2>
            <p style="color: var(--text-secondary); font-size: 0.9rem;">
                Set monthly high-speed data caps per family line. When a member reaches 100% of their cap, their high-speed data is restricted, and both you and the member will receive alert notifications (AC-06).
            </p>
        </div>
        ${memberRows || '<p>No family member lines linked to this account.</p>'}
    `;
}

window.saveFamilyCap = async function(memberId) {
    const capMb = document.getElementById(`cap-input-${memberId}`).value;
    try {
        const res = await apiCall(`/connections/${memberId}/cap`, {
            method: 'PUT',
            body: { data_cap_mb: capMb }
        });
        alert(res.message);
        render();
    } catch (err) {
        alert(err.error || 'Failed to set cap');
    }
};

// 1.5 Services Tab (SIM replacement BR-03, Roaming BR-04, DND)
async function renderServicesTab(content) {
    content.innerHTML = `
        <div class="grid-cards">
            <!-- SIM Replacement Card -->
            <div class="card">
                <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 8px;">${t('simReplacementTitle')}</h3>
                <p style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 14px;">
                    Protected by SIM-swap fraud controls: Requires verification OTP sent to your registered alternate contact (BR-03).
                </p>
                <div id="sim-swap-box">
                    <button class="btn btn-secondary btn-sm" onclick="requestSimOtp()">Request Alternate Contact OTP</button>
                </div>
            </div>

            <!-- Roaming Card -->
            <div class="card">
                <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 8px;">${t('roamingTitle')}</h3>
                <p style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 14px;">
                    Requires >= 3 months tenure for postpaid, or >= $50 balance for prepaid (BR-04).
                </p>
                <button class="btn btn-primary btn-sm" onclick="activateRoaming()">Activate Roaming</button>
            </div>

            <!-- DND Card -->
            <div class="card">
                <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 8px;">${t('dndTitle')}</h3>
                <label style="display: block; font-size: 0.85rem; margin-bottom: 6px;">
                    <input type="checkbox" id="dnd-promo" checked /> Block Promotional SMS & Calls
                </label>
                <label style="display: block; font-size: 0.85rem; margin-bottom: 14px;">
                    <input type="checkbox" id="dnd-tele" /> Block Telemarketing Surveys
                </label>
                <button class="btn btn-secondary btn-sm" onclick="saveDnd()">Save Preferences</button>
            </div>
        </div>
    `;
}

window.requestSimOtp = async function() {
    try {
        const res = await apiCall('/service-requests/alt-contact-otp', {
            method: 'POST',
            body: { connection_id: state.currentUser.connectionId }
        });
        const box = document.getElementById('sim-swap-box');
        box.innerHTML = `
            <div style="background: #f8fafc; padding: 12px; border-radius: 4px; margin-top: 8px;">
                <p style="font-size: 0.8rem; color: var(--text-secondary); margin-bottom: 6px;">
                    OTP sent to alternate contact (${res.maskedAltContact})<br/>
                    <span class="badge badge-success">Test OTP: ${res.testOtpHint}</span>
                </p>
                <input type="text" id="sim-otp-input" class="form-input" placeholder="Enter OTP" style="margin-bottom: 8px;" value="${res.testOtpHint}" />
                <button class="btn btn-danger btn-sm" onclick="confirmSimReplacement()">Confirm SIM Replacement</button>
            </div>
        `;
    } catch (err) {
        alert(err.error || 'Failed to request OTP');
    }
};

window.confirmSimReplacement = async function() {
    const otp = document.getElementById('sim-otp-input').value;
    try {
        const res = await apiCall('/service-requests', {
            method: 'POST',
            body: {
                connection_id: state.currentUser.connectionId,
                type: 'sim_replacement',
                payload: { altContactOtp: otp, reason: 'Lost SIM replacement' }
            }
        });
        alert(`Success!\n\n${res.message}`);
        render();
    } catch (err) {
        alert(`SIM Replacement Blocked: ${err.error || err.message}`);
    }
};

window.activateRoaming = async function() {
    try {
        const res = await apiCall('/service-requests', {
            method: 'POST',
            body: {
                connection_id: state.currentUser.connectionId,
                type: 'roaming_activation',
                payload: { country: 'GLOBAL' }
            }
        });
        alert(`Roaming Activated!\n\n${res.message}`);
    } catch (err) {
        alert(`Roaming Rejected (BR-04):\n\n${err.error || err.message}`);
    }
};

window.saveDnd = async function() {
    const promo = document.getElementById('dnd-promo').checked;
    const tele = document.getElementById('dnd-tele').checked;
    const categories = [];
    if (promo) categories.push('promotional');
    if (tele) categories.push('telemarketing');

    try {
        const res = await apiCall('/dnd-preferences', {
            method: 'PUT',
            body: { connection_id: state.currentUser.connectionId, categories }
        });
        alert(res.message);
    } catch (err) {
        alert(err.error || 'Failed to save DND');
    }
};

// 1.6 Tickets Tab
async function renderTicketsTab(content) {
    const tickets = await apiCall('/tickets');

    let ticketList = tickets.map(tkt => `
        <div class="card" style="margin-bottom: 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                <span style="font-weight: 700; font-size: 0.95rem;">${tkt.ticket_number} • ${tkt.category.toUpperCase()}</span>
                <span class="badge ${tkt.status === 'Resolved' ? 'badge-success' : tkt.status === 'Open' ? 'badge-warning' : 'badge-primary'}">${tkt.status}</span>
            </div>
            <p style="font-size: 0.9rem; color: var(--text-primary); margin-bottom: 8px;">${tkt.description}</p>
            <div style="display: flex; justify-content: space-between; font-size: 0.8rem; color: var(--text-muted);">
                <span>Created: ${tkt.created_at?.substring(0, 16)}</span>
                <span>SLA Due: <strong>${tkt.sla_due_at?.substring(0, 16)}</strong> (${tkt.sla?.remainingHours || 0}h remaining)</span>
            </div>
        </div>
    `).join('');

    content.innerHTML = `
        <div class="card" style="margin-bottom: 24px;">
            <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 12px;">Raise Support Ticket (FR-10)</h3>
            <div class="form-group">
                <label class="form-label">Category</label>
                <select id="ticket-cat" class="form-select">
                    <option value="network">Network Issue (SLA 12h)</option>
                    <option value="billing">Billing Dispute (SLA 24h)</option>
                    <option value="plan">Plan / Add-on Query (SLA 24h)</option>
                    <option value="sim">SIM Card Issue (SLA 6h)</option>
                    <option value="other">Other Inquiry (SLA 48h)</option>
                </select>
            </div>
            <div class="form-group">
                <label class="form-label">Description</label>
                <textarea id="ticket-desc" class="form-textarea" rows="3" placeholder="Describe your issue in detail..."></textarea>
            </div>
            <button class="btn btn-primary" onclick="submitTicket()">Submit Ticket</button>
        </div>

        <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 14px;">My Active & Past Tickets</h3>
        ${ticketList || '<p style="color: var(--text-muted);">No support tickets raised.</p>'}
    `;
}

window.submitTicket = async function() {
    const category = document.getElementById('ticket-cat').value;
    const description = document.getElementById('ticket-desc').value.trim();
    if (!description) {
        alert('Please enter a description');
        return;
    }

    try {
        await apiCall('/tickets', {
            method: 'POST',
            body: { category, description, connection_id: state.currentUser.connectionId }
        });
        alert('Ticket submitted successfully!');
        setCustTab('tickets');
    } catch (err) {
        alert(err.error || 'Failed to submit ticket');
    }
};

// 1.7 Usage History Tab
async function renderUsageTab(content) {
    const history = await apiCall(`/connections/${state.currentUser.connectionId}/usage?limit=15`);
    const summary = await apiCall(`/connections/${state.currentUser.connectionId}/usage/summary`);

    let recordsRows = history.records.map(r => `
        <tr>
            <td>${r.started_at?.substring(0, 16)}</td>
            <td><span class="badge ${r.type === 'data' ? 'badge-primary' : 'badge-success'}">${r.type.toUpperCase()}</span></td>
            <td><strong>${r.quantity} ${r.type === 'data' ? 'MB' : r.type === 'voice' ? 'Min' : 'SMS'}</strong></td>
            <td><code>${r.source_ref || 'DEFAULT'}</code></td>
        </tr>
    `).join('');

    content.innerHTML = `
        <div class="card" style="margin-bottom: 20px;">
            <div class="card-title">
                <span>Monthly Aggregate Breakdown (${summary.month})</span>
                <a href="/api/v1/connections/${state.currentUser.connectionId}/usage/export" class="btn btn-secondary btn-sm" download>Export CSV</a>
            </div>
            <div style="display: flex; gap: 24px; margin-top: 10px; flex-wrap: wrap;">
                <div><span style="color: var(--text-muted); font-size: 0.85rem;">Total Data:</span> <strong style="font-size: 1.2rem;">${(summary.totals.dataMb / 1000).toFixed(2)} GB</strong></div>
                <div><span style="color: var(--text-muted); font-size: 0.85rem;">Total Voice:</span> <strong style="font-size: 1.2rem;">${summary.totals.voiceMin} Mins</strong></div>
                <div><span style="color: var(--text-muted); font-size: 0.85rem;">Total SMS:</span> <strong style="font-size: 1.2rem;">${summary.totals.smsCount} SMS</strong></div>
            </div>
        </div>

        <div class="card">
            <h3 style="font-size: 1.1rem; font-weight: 700; margin-bottom: 12px;">Itemised Usage Records (Server-enforced 6-month limit)</h3>
            <div class="table-container">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Timestamp</th>
                            <th>Type</th>
                            <th>Quantity</th>
                            <th>Cell Tower / Source</th>
                        </tr>
                    </thead>
                    <tbody>${recordsRows || '<tr><td colspan="4">No usage events found.</td></tr>'}</tbody>
                </table>
            </div>
        </div>
    `;
}

/* ==========================================================================
   2. AGENT CONSOLE (Customer 360, Goodwill AC-08, PII Masking)
   ========================================================================== */

function renderAgentConsole(container) {
    if (!state.staffToken || !state.currentStaff || !['Agent', 'Supervisor', 'Admin'].includes(state.currentStaff.role)) {
        renderStaffLogin(container, 'Agent / Supervisor Console', 'agent@telecom.com');
        return;
    }

    container.innerHTML = `
        <div class="container">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 10px;">
                <div>
                    <h1 style="font-size: 1.5rem; font-weight: 700;">Customer Care Agent Console</h1>
                    <p style="color: var(--text-secondary); font-size: 0.9rem;">
                        Signed in as <strong>${state.currentStaff.name}</strong> • 
                        <span class="badge ${state.currentStaff.role === 'Supervisor' ? 'badge-danger' : 'badge-primary'}">${state.currentStaff.role}</span>
                    </p>
                </div>
                <button class="btn btn-secondary btn-sm" onclick="logoutStaff()">Sign Out</button>
            </div>

            <div class="card" style="margin-bottom: 24px;">
                <h3 style="font-weight: 700; margin-bottom: 10px;">Customer 360 Search</h3>
                <div style="display: flex; gap: 8px;">
                    <input type="text" id="agent-search-input" class="form-input" placeholder="Search by MSISDN, Name, or Ticket Number..." value="9876543210" />
                    <button class="btn btn-primary" onclick="searchCustomer360()">Search</button>
                </div>
            </div>

            <!-- Supervisor Approval Queue (AC-08) -->
            ${state.currentStaff.role === 'Supervisor' || state.currentStaff.role === 'Admin' ? `
                <div class="card" style="margin-bottom: 24px; border-left: 4px solid var(--primary);">
                    <div class="card-title">
                        <span>Supervisor Goodwill Approval Queue (AC-08)</span>
                        <button class="btn btn-secondary btn-sm" onclick="loadSupervisorQueue()">Refresh Queue</button>
                    </div>
                    <div id="supervisor-queue-content">Loading queue...</div>
                </div>
            ` : ''}

            <div id="customer-360-result"></div>
        </div>
    `;

    if (state.currentStaff.role === 'Supervisor' || state.currentStaff.role === 'Admin') {
        loadSupervisorQueue();
    }
}

window.searchCustomer360 = async function() {
    const q = document.getElementById('agent-search-input').value.trim();
    const resultBox = document.getElementById('customer-360-result');
    resultBox.innerHTML = 'Searching...';

    try {
        const results = await apiCall(`/agent/search?q=${encodeURIComponent(q)}`);
        if (!results || results.length === 0) {
            resultBox.innerHTML = `<div class="card"><p style="color: var(--text-muted);">No matching customers found for "${q}".</p></div>`;
            return;
        }

        const c = results[0];
        const profile = await apiCall(`/agent/customer360/${c.id}`);

        resultBox.innerHTML = `
            <div class="card" style="margin-bottom: 20px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                    <div>
                        <h2 style="font-size: 1.3rem; font-weight: 700;">${profile.customer.name}</h2>
                        <div style="display: flex; gap: 12px; margin-top: 6px; font-size: 0.9rem;">
                            <span>MSISDN: <span class="pii-box" id="pii-msisdn">${profile.connections[0]?.msisdn}</span></span>
                            <span>Email: <span class="pii-box" id="pii-email">${profile.customer.email}</span></span>
                            <button class="btn btn-secondary btn-sm" onclick="unmaskCustomerPii('${profile.customer.id}')">👁️ Unmask (Audited)</button>
                        </div>
                    </div>
                    <div>
                        <span class="badge badge-success">${profile.customer.status}</span>
                        <span class="badge badge-primary">${profile.accounts[0]?.account_type.toUpperCase()}</span>
                    </div>
                </div>
            </div>

            <!-- Agent Action: Issue Goodwill Credit (AC-08) -->
            <div class="card" style="margin-bottom: 20px;">
                <h3 style="font-weight: 700; margin-bottom: 10px;">Issue Goodwill Credit (AC-08)</h3>
                <p style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 12px;">
                    Amounts up to $50 are credited immediately. Amounts exceeding $50 automatically queue for Supervisor approval.
                </p>
                <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <input type="number" id="gw-amount" class="form-input" style="width: 140px;" placeholder="Amount ($)" value="75" />
                    <input type="text" id="gw-reason" class="form-input" style="flex: 1; min-width: 200px;" placeholder="Reason for courtesy credit..." value="Network outage compensation" />
                    <button class="btn btn-primary" onclick="submitGoodwill('${profile.connections[0]?.id}')">Issue Credit</button>
                </div>
            </div>

            <!-- Customer Summary Sections -->
            <div class="grid-cards">
                <div class="card">
                    <h4 style="font-weight: 700; margin-bottom: 8px;">Active Subscriptions</h4>
                    ${profile.connections.map(cn => `<div>${cn.msisdn} - ${cn.plan_name || 'No Plan'} ($${cn.plan_price || 0})</div>`).join('')}
                </div>
                <div class="card">
                    <h4 style="font-weight: 700; margin-bottom: 8px;">Recent Support Tickets</h4>
                    ${profile.tickets.map(tk => `<div>${tk.ticket_number}: ${tk.description.substring(0, 40)}... (${tk.status})</div>`).join('') || '<div>None</div>'}
                </div>
            </div>
        `;
    } catch (err) {
        resultBox.innerHTML = `<div class="error-banner">${err.error || 'Search error'}</div>`;
    }
};

window.unmaskCustomerPii = async function(customerId) {
    try {
        const resMsisdn = await apiCall('/agent/unmask', { method: 'POST', body: { customerId, field: 'name' } });
        // Retrieve unmasked customer
        const unmasked = await apiCall(`/agent/customer360/${customerId}?unmask=true`);
        document.getElementById('pii-msisdn').innerText = unmasked.connections[0]?.msisdn;
        document.getElementById('pii-email').innerText = unmasked.customer.email;
        alert('PII unmasked. Security notice: This action has been logged into the AuditLog.');
    } catch (err) {
        alert(err.error || 'Failed to unmask PII');
    }
};

window.submitGoodwill = async function(connectionId) {
    const amount = document.getElementById('gw-amount').value;
    const reason = document.getElementById('gw-reason').value.trim();

    try {
        const res = await apiCall('/goodwill', {
            method: 'POST',
            body: { connection_id: connectionId, amount, reason }
        });
        alert(res.message);
        if (state.currentStaff.role === 'Supervisor' || state.currentStaff.role === 'Admin') {
            loadSupervisorQueue();
        }
    } catch (err) {
        alert(err.error || 'Goodwill request failed');
    }
};

window.loadSupervisorQueue = async function() {
    const box = document.getElementById('supervisor-queue-content');
    if (!box) return;

    try {
        const queue = await apiCall('/goodwill/queue');
        if (!queue || queue.length === 0) {
            box.innerHTML = '<p style="color: var(--text-muted); font-size: 0.9rem;">No pending approvals in queue.</p>';
            return;
        }

        box.innerHTML = `
            <div class="table-container" style="margin-top: 10px;">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>Request ID</th>
                            <th>Target Line</th>
                            <th>Amount</th>
                            <th>Reason</th>
                            <th>Requested By</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${queue.map(q => `
                            <tr>
                                <td>${q.id}</td>
                                <td>${q.msisdn}</td>
                                <td><strong>$${q.amount.toFixed(2)}</strong></td>
                                <td>${q.reason}</td>
                                <td>${q.requested_by_agent_name}</td>
                                <td>
                                    <button class="btn btn-primary btn-sm" onclick="decideGoodwill('${q.id}', 'Approved')">Approve</button>
                                    <button class="btn btn-danger btn-sm" onclick="decideGoodwill('${q.id}', 'Rejected')">Reject</button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    } catch (err) {
        box.innerHTML = `<p style="color: var(--danger);">${err.error || 'Failed to load queue'}</p>`;
    }
};

window.decideGoodwill = async function(goodwillId, decision) {
    try {
        const res = await apiCall(`/goodwill/${goodwillId}/decision`, {
            method: 'POST',
            body: { decision, decisionReason: `Supervisor ${decision.toLowerCase()} via console` }
        });
        alert(res.message);
        loadSupervisorQueue();
    } catch (err) {
        alert(`Decision Failed: ${err.error || err.message}`);
    }
};

/* ==========================================================================
   3. PRODUCT ADMIN CONSOLE (Plans, Rule Builder, SLAs, Launch Scheduler)
   ========================================================================== */

function renderAdminConsole(container) {
    if (!state.staffToken || !state.currentStaff || !['ProductManager', 'Admin'].includes(state.currentStaff.role)) {
        renderStaffLogin(container, 'Product Admin Console', 'pm@telecom.com');
        return;
    }

    container.innerHTML = `
        <div class="container">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 10px;">
                <div>
                    <h1 style="font-size: 1.5rem; font-weight: 700;">Product Admin Console (Objective 5, AC-07)</h1>
                    <p style="color: var(--text-secondary); font-size: 0.9rem;">
                        Signed in as <strong>${state.currentStaff.name}</strong> • 
                        <span class="badge badge-primary">${state.currentStaff.role}</span>
                    </p>
                </div>
                <button class="btn btn-secondary btn-sm" onclick="logoutStaff()">Sign Out</button>
            </div>

            <!-- Admin Section: Plan Launcher (AC-07) -->
            <div class="card" style="margin-bottom: 24px;">
                <h3 style="font-weight: 700; margin-bottom: 8px;">Create New Plan / Schedule Launch (AC-07)</h3>
                <p style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 14px;">
                    Zero code change required: Plans and eligibility rules are data-driven. Future-dated plans remain hidden until launch date.
                </p>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
                    <input type="text" id="adm-code" class="form-input" placeholder="Plan Code (e.g. PLAN-5G-ULTRA)" />
                    <input type="text" id="adm-name" class="form-input" placeholder="Display Name" />
                    <select id="adm-type" class="form-select">
                        <option value="postpaid">Postpaid</option>
                        <option value="prepaid">Prepaid</option>
                    </select>
                    <input type="number" id="adm-price" class="form-input" placeholder="Price ($)" value="45" />
                    <input type="number" id="adm-data" class="form-input" placeholder="Data (MB)" value="25000" />
                    <select id="adm-status" class="form-select">
                        <option value="ACTIVE">ACTIVE (Immediate)</option>
                        <option value="SCHEDULED">SCHEDULED (Launch Date)</option>
                        <option value="DRAFT">DRAFT</option>
                    </select>
                </div>
                <button class="btn btn-primary" style="margin-top: 14px;" onclick="createAdminPlan()">Launch / Save Plan</button>
            </div>

            <!-- Visual Eligibility Rule Builder & Test Preview -->
            <div class="card">
                <h3 style="font-weight: 700; margin-bottom: 8px;">Visual Eligibility Rule Engine & Customer Test Preview</h3>
                <p style="font-size: 0.85rem; color: var(--text-secondary); margin-bottom: 14px;">
                    Attach rules to plans (Customer Type, Tenure, Overdue Days, Balance) and preview evaluation against sample customers.
                </p>
                <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <select id="rule-type" class="form-select" style="width: auto;">
                        <option value="tenure_months">Tenure (>= Months)</option>
                        <option value="customer_type">Customer Type (individual/business)</option>
                        <option value="overdue_days">Overdue Days (<= Max Days)</option>
                        <option value="balance_threshold">Prepaid Balance (>= Min Balance)</option>
                    </select>
                    <select id="rule-op" class="form-select" style="width: auto;">
                        <option value="GREATER_THAN_EQUAL">GREATER_THAN_EQUAL (>=)</option>
                        <option value="EQUALS">EQUALS (==)</option>
                        <option value="LESS_THAN_EQUAL">LESS_THAN_EQUAL (<=)</option>
                    </select>
                    <input type="text" id="rule-val" class="form-input" style="width: 140px;" placeholder="Value (e.g. 6)" value="6" />
                    <button class="btn btn-secondary" onclick="testRuleAgainstCustomer()">Preview Against Sample Customer</button>
                </div>
                <div id="rule-test-preview" style="margin-top: 14px;"></div>
            </div>
        </div>
    `;
}

window.createAdminPlan = async function() {
    const code = document.getElementById('adm-code').value.trim();
    const name = document.getElementById('adm-name').value.trim();
    const type = document.getElementById('adm-type').value;
    const price = document.getElementById('adm-price').value;
    const dataMb = document.getElementById('adm-data').value;
    const status = document.getElementById('adm-status').value;

    if (!code || !name) {
        alert('Please provide code and display name');
        return;
    }

    try {
        const res = await apiCall('/admin/plans', {
            method: 'POST',
            body: { code, name, type, price, dataMb, status }
        });
        alert(`Plan Created Successfully!\n\nID: ${res.id}\nStatus: ${res.status}`);
        render();
    } catch (err) {
        alert(err.error || 'Failed to create plan');
    }
};

window.testRuleAgainstCustomer = async function() {
    const ruleType = document.getElementById('rule-type').value;
    const operator = document.getElementById('rule-op').value;
    const value = document.getElementById('rule-val').value.trim();
    const previewBox = document.getElementById('rule-test-preview');

    try {
        const res = await apiCall('/admin/rules/test', {
            method: 'POST',
            body: {
                rules: [{ rule_type: ruleType, operator, value }],
                customerId: 'cust-1',
                connectionId: 'conn-1'
            }
        });

        previewBox.innerHTML = `
            <div style="padding: 12px; background: ${res.eligible ? '#dcfce7' : '#fee2e2'}; border-radius: 6px;">
                <strong>Evaluation Result:</strong> <span class="badge ${res.eligible ? 'badge-success' : 'badge-danger'}">${res.eligible ? 'ELIGIBLE' : 'INELIGIBLE'}</span>
                ${res.reasons.length > 0 ? `<p style="margin-top: 6px; font-size: 0.85rem;">Reasons: ${res.reasons.join(', ')}</p>` : ''}
            </div>
        `;
    } catch (err) {
        previewBox.innerHTML = `<div class="error-banner">${err.error || 'Test failed'}</div>`;
    }
};

/* ==========================================================================
   4. MOCK TEST-CONTROL PANEL & SMS INBOX (Module 15)
   ========================================================================== */

async function renderMockControlPanel(container) {
    const mockStateData = await apiCall('/mock/state');
    const smsInbox = await apiCall('/mock/sms/inbox');

    let smsRows = smsInbox.map(s => `
        <div style="background: #ffffff; border: 1px solid var(--border); border-radius: 6px; padding: 12px; margin-bottom: 8px;">
            <div style="display: flex; justify-content: space-between; font-size: 0.8rem; color: var(--text-muted); margin-bottom: 4px;">
                <span>To: <strong>${s.to}</strong> • <span class="badge ${s.type === 'OTP' ? 'badge-primary' : s.type === 'ALERT' ? 'badge-danger' : 'badge-success'}">${s.type}</span></span>
                <span>${s.timestamp.substring(11, 19)}</span>
            </div>
            <div style="font-size: 0.9rem; color: var(--text-primary);">${s.message}</div>
        </div>
    `).join('');

    container.innerHTML = `
        <div class="container">
            <h1 style="font-size: 1.5rem; font-weight: 700; margin-bottom: 6px;">Mock Test-Control Panel (Module 15)</h1>
            <p style="color: var(--text-secondary); font-size: 0.9rem; margin-bottom: 24px;">
                Flip failure modes and network degradation states to demonstrate FR-06, AC-04 and graceful degradation live.
            </p>

            <div class="grid-cards">
                <!-- Provisioning Mock Mode -->
                <div class="card">
                    <h3 style="font-weight: 700; margin-bottom: 8px;">Provisioning Mock</h3>
                    <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 12px;">Current Mode: <strong class="badge badge-primary">${mockStateData.provisioning.mode}</strong></p>
                    <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                        <button class="btn btn-secondary btn-sm" onclick="setMockProv('SUCCESS')">SUCCESS</button>
                        <button class="btn btn-danger btn-sm" onclick="setMockProv('FAILURE')">FAILURE (AC-04)</button>
                        <button class="btn btn-secondary btn-sm" onclick="setMockProv('TIMEOUT')">TIMEOUT</button>
                    </div>
                </div>

                <!-- Mediation Delay (Graceful Degradation) -->
                <div class="card">
                    <h3 style="font-weight: 700; margin-bottom: 8px;">Usage Mediation Delay</h3>
                    <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 12px;">Delayed (> 15m): <strong class="badge ${mockStateData.usageMediation.isDelayed ? 'badge-danger' : 'badge-success'}">${mockStateData.usageMediation.isDelayed ? 'DELAYED' : 'NORMAL'}</strong></p>
                    <button class="btn ${mockStateData.usageMediation.isDelayed ? 'btn-secondary' : 'btn-danger'} btn-sm" onclick="toggleMediationDelay(${!mockStateData.usageMediation.isDelayed})">
                        ${mockStateData.usageMediation.isDelayed ? 'Restore Normal Feed' : 'Simulate Feed Delay (> 15m)'}
                    </button>
                </div>

                <!-- Ingest Usage Event -->
                <div class="card">
                    <h3 style="font-weight: 700; margin-bottom: 8px;">Emit Live Usage Event</h3>
                    <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 12px;">Ingest data to trigger 80%/100% threshold alerts (AC-02) or family cap (AC-06)</p>
                    <button class="btn btn-primary btn-sm" onclick="emitLiveUsage('conn-1', 1000)">Consume 1 GB (conn-1)</button>
                </div>
            </div>

            <!-- Viewable SMS / Alert Test Inbox -->
            <div class="card" style="margin-top: 24px;">
                <div class="card-title">
                    <span>Carrier SMS Test Inbox (Live Inspectable)</span>
                    <button class="btn btn-secondary btn-sm" onclick="clearSms()">Clear Inbox</button>
                </div>
                <div style="max-height: 400px; overflow-y: auto; margin-top: 12px;">
                    ${smsRows || '<p style="color: var(--text-muted);">No SMS messages logged yet.</p>'}
                </div>
            </div>
        </div>
    `;
}

window.setMockProv = async function(mode) {
    await apiCall('/mock/provisioning/mode', { method: 'POST', body: { mode } });
    render();
};

window.toggleMediationDelay = async function(delayed) {
    await apiCall('/mock/mediation/delay', { method: 'POST', body: { delayed } });
    render();
};

window.emitLiveUsage = async function(connectionId, quantity) {
    await apiCall('/mock/mediation/emit', { method: 'POST', body: { connectionId, type: 'data', quantity } });
    alert(`Ingested ${quantity} MB usage event. Check Dashboard or SMS inbox for threshold alerts.`);
    render();
};

window.clearSms = async function() {
    await apiCall('/mock/sms/clear', { method: 'DELETE' });
    render();
};

/* ==========================================================================
   STAFF LOGIN HELPER (Agent / PM / Admin)
   ========================================================================== */

function renderStaffLogin(container, title, defaultEmail) {
    container.innerHTML = `
        <div class="container" style="max-width: 440px; margin-top: 40px;">
            <div class="card" style="padding: 32px;">
                <h2 style="font-size: 1.5rem; font-weight: 700; margin-bottom: 8px;">${title}</h2>
                <p style="color: var(--text-secondary); font-size: 0.875rem; margin-bottom: 24px;">
                    Separate staff authentication flow (Email + Password + MFA)
                </p>

                <div id="staff-login-error"></div>

                <div class="form-group">
                    <label class="form-label">Staff Email</label>
                    <input type="email" id="staff-email" class="form-input" value="${defaultEmail}" />
                </div>
                <div class="form-group">
                    <label class="form-label">Password</label>
                    <input type="password" id="staff-password" class="form-input" value="${defaultEmail.includes('agent') ? 'Agent123!' : defaultEmail.includes('super') ? 'Super123!' : 'Prod123!'}" />
                </div>
                <button class="btn btn-primary" style="width: 100%; margin-top: 10px;" onclick="submitStaffLogin()">Sign In as Staff</button>

                <div style="margin-top: 14px; font-size: 0.75rem; color: var(--text-muted);">
                    Presets:<br/>
                    • Agent: <code>agent@telecom.com</code> / <code>Agent123!</code><br/>
                    • Supervisor: <code>supervisor@telecom.com</code> / <code>Super123!</code><br/>
                    • Product Manager: <code>pm@telecom.com</code> / <code>Prod123!</code>
                </div>
            </div>
        </div>
    `;
}

window.submitStaffLogin = async function() {
    const email = document.getElementById('staff-email').value.trim();
    const password = document.getElementById('staff-password').value.trim();
    const errBox = document.getElementById('staff-login-error');
    errBox.innerHTML = '';

    try {
        const res = await apiCall('/auth/staff/login', { method: 'POST', body: { email, password } });
        state.staffToken = res.accessToken;
        state.currentStaff = res.user;
        localStorage.setItem('staffToken', res.accessToken);
        localStorage.setItem('staffUser', JSON.stringify(res.user));
        render();
    } catch (err) {
        errBox.innerHTML = `<div class="error-banner">${err.error || 'Staff login failed'}</div>`;
    }
};

window.logoutStaff = function() {
    state.staffToken = null;
    state.currentStaff = null;
    localStorage.removeItem('staffToken');
    localStorage.removeItem('staffUser');
    render();
};

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    render();
});
