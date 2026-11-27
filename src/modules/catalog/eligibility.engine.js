import { queryOne, queryAll } from '../../db/database.js';

export class EligibilityEngine {
    // Evaluates a set of rules against a customer and connection
    evaluateRules({ customer, account, connection, currentPlanId, rules }) {
        const reasons = [];
        let eligible = true;

        // Calculate customer tenure in months
        const activatedOn = new Date(connection.activated_on || connection.created_at);
        const now = new Date();
        const tenureMonths = Math.max(0, (now.getFullYear() - activatedOn.getFullYear()) * 12 + (now.getMonth() - activatedOn.getMonth()));

        // Query max overdue days
        const overdueBill = queryOne(`
            SELECT overdue_days FROM bills 
            WHERE account_id = ? AND status = 'OVERDUE' 
            ORDER BY overdue_days DESC LIMIT 1
        `, [account.id]);
        const overdueDays = overdueBill ? overdueBill.overdue_days : 0;

        for (const rule of rules) {
            let pass = true;
            let ruleVal = rule.value;
            try {
                if (ruleVal.startsWith('[') || ruleVal.startsWith('{')) {
                    ruleVal = JSON.parse(ruleVal);
                }
            } catch {
                // scalar string
            }

            switch (rule.rule_type) {
                case 'customer_type':
                    if (rule.operator === 'EQUALS' && customer.type !== ruleVal) {
                        pass = false;
                        reasons.push(`This plan is available exclusively for ${ruleVal} accounts (your account is ${customer.type}).`);
                    }
                    break;

                case 'account_type':
                    if (rule.operator === 'EQUALS' && account.account_type !== ruleVal) {
                        pass = false;
                        reasons.push(`This plan requires a ${ruleVal} account (your account is ${account.account_type}).`);
                    }
                    break;

                case 'tenure_months':
                    if (rule.operator === 'GREATER_THAN_EQUAL' || rule.operator === 'GREATER_THAN') {
                        const required = parseInt(ruleVal, 10);
                        if (tenureMonths < required) {
                            pass = false;
                            reasons.push(`Requires at least ${required} months of active membership (current tenure: ${tenureMonths} month(s)).`);
                        }
                    }
                    break;

                case 'current_plan':
                    if (rule.operator === 'IN') {
                        const list = Array.isArray(ruleVal) ? ruleVal : [ruleVal];
                        if (!list.includes(currentPlanId)) {
                            pass = false;
                            reasons.push(`Not eligible from current plan.`);
                        }
                    } else if (rule.operator === 'NOT_IN') {
                        const list = Array.isArray(ruleVal) ? ruleVal : [ruleVal];
                        if (list.includes(currentPlanId)) {
                            pass = false;
                            reasons.push(`Subscribers currently on this plan cannot switch to it.`);
                        }
                    }
                    break;

                case 'overdue_days':
                    if (rule.operator === 'LESS_THAN_EQUAL' || rule.operator === 'EQUALS') {
                        const maxAllowed = parseInt(ruleVal, 10);
                        if (overdueDays > maxAllowed) {
                            pass = false;
                            reasons.push(`Account has outstanding overdue bills (${overdueDays} days overdue). Please clear dues first.`);
                        }
                    }
                    break;

                case 'balance_threshold':
                    if (rule.operator === 'GREATER_THAN_EQUAL') {
                        const minBalance = parseFloat(ruleVal);
                        if (account.balance < minBalance) {
                            pass = false;
                            reasons.push(`Minimum balance of $${minBalance.toFixed(2)} required (current balance: $${account.balance.toFixed(2)}).`);
                        }
                    }
                    break;

                default:
                    // Unknown rule type
                    break;
            }

            if (!pass) {
                eligible = false;
            }
        }

        return {
            eligible,
            reasons
        };
    }
}

export const eligibilityEngine = new EligibilityEngine();
