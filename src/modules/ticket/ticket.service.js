import { queryOne, queryAll, execute, transaction } from '../../db/database.js';
import { auditService } from '../audit/audit.service.js';

const CATEGORY_SLA_HOURS = {
    network: 12,
    billing: 24,
    plan: 24,
    sim: 6,
    other: 48
};

export class TicketService {
    // POST /tickets
    async createTicket(user, { category, description, connectionId = null, priority = 'MEDIUM', attachments = [] }) {
        if (!category || !description) {
            throw { status: 400, message: 'Category and description are required' };
        }

        const validCat = CATEGORY_SLA_HOURS[category.toLowerCase()] ? category.toLowerCase() : 'other';
        const slaHours = CATEGORY_SLA_HOURS[validCat];

        const ticketId = `tkt-${Date.now()}`;
        const ticketNumber = `TKT-${Math.floor(100000 + Math.random() * 900000)}`;

        const slaDueDate = new Date(Date.now() + slaHours * 60 * 60 * 1000).toISOString();

        execute(`
            INSERT INTO tickets (id, ticket_number, customer_id, connection_id, category, description, attachments, priority, status, sla_hours, sla_due_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?)
        `, [
            ticketId,
            ticketNumber,
            user.customerId,
            connectionId || user.connectionId || null,
            validCat,
            description,
            JSON.stringify(attachments),
            priority,
            slaHours,
            slaDueDate
        ]);

        auditService.log({
            actorId: user.customerId,
            role: user.role,
            action: 'CREATE_SUPPORT_TICKET',
            entity: 'TICKET',
            afterVal: { ticketNumber, category: validCat, priority }
        });

        return queryOne('SELECT * FROM tickets WHERE id = ?', [ticketId]);
    }

    // GET /tickets
    async getTickets({ customerId = null, status = null, limit = 50 } = {}) {
        let sql = 'SELECT * FROM tickets WHERE 1=1';
        const params = [];
        if (customerId) {
            sql += ' AND customer_id = ?';
            params.push(customerId);
        }
        if (status) {
            sql += ' AND status = ?';
            params.push(status);
        }
        sql += ' ORDER BY created_at DESC LIMIT ?';
        params.push(limit);

        const list = queryAll(sql, params);
        return list.map(t => this.enrichTicketWithSla(t));
    }

    // GET /tickets/{id}
    async getTicketById(ticketId) {
        const ticket = queryOne('SELECT * FROM tickets WHERE id = ? OR ticket_number = ?', [ticketId, ticketId]);
        if (!ticket) throw { status: 404, message: 'Ticket not found' };

        const comments = queryAll('SELECT * FROM ticket_comments WHERE ticket_id = ? ORDER BY created_at ASC', [ticket.id]);
        return {
            ...this.enrichTicketWithSla(ticket),
            comments
        };
    }

    // POST /tickets/{id}/comments
    async addComment(ticketId, user, commentText) {
        if (!commentText || !commentText.trim()) {
            throw { status: 400, message: 'Comment text is required' };
        }

        const ticket = queryOne('SELECT * FROM tickets WHERE id = ? OR ticket_number = ?', [ticketId, ticketId]);
        if (!ticket) throw { status: 404, message: 'Ticket not found' };

        const commentId = `cmt-${Date.now()}`;
        execute(`
            INSERT INTO ticket_comments (id, ticket_id, author_id, author_role, comment)
            VALUES (?, ?, ?, ?, ?)
        `, [commentId, ticket.id, user.sub || user.customerId || user.staffId, user.role, commentText.trim()]);

        return queryOne('SELECT * FROM ticket_comments WHERE id = ?', [commentId]);
    }

    // Update status
    async updateStatus(ticketId, newStatus, user) {
        const allowed = ['Open', 'In Progress', 'Waiting on Customer', 'Resolved', 'Closed'];
        if (!allowed.includes(newStatus)) {
            throw { status: 400, message: `Invalid status. Must be one of: ${allowed.join(', ')}` };
        }

        const ticket = queryOne('SELECT * FROM tickets WHERE id = ? OR ticket_number = ?', [ticketId, ticketId]);
        if (!ticket) throw { status: 404, message: 'Ticket not found' };

        execute('UPDATE tickets SET status = ?, updated_at = datetime(\'now\') WHERE id = ?', [newStatus, ticket.id]);

        auditService.log({
            actorId: user.sub || user.staffId,
            role: user.role,
            action: 'UPDATE_TICKET_STATUS',
            entity: 'TICKET',
            beforeVal: { status: ticket.status },
            afterVal: { status: newStatus }
        });

        return this.getTicketById(ticket.id);
    }

    // SLA Enrichment and calculation
    enrichTicketWithSla(ticket) {
        const now = Date.now();
        const due = new Date(ticket.sla_due_at).getTime();
        const created = new Date(ticket.created_at).getTime();
        const totalDuration = due - created;
        const elapsed = now - created;

        const slaPercent = Math.min(100, Math.max(0, Math.round((elapsed / totalDuration) * 100)));
        const isBreached = now > due && !['Resolved', 'Closed'].includes(ticket.status);
        const isNearingBreach = slaPercent >= 80 && !isBreached && !['Resolved', 'Closed'].includes(ticket.status);

        return {
            ...ticket,
            attachments: ticket.attachments ? JSON.parse(ticket.attachments) : [],
            sla: {
                slaHours: ticket.sla_hours,
                dueAt: ticket.sla_due_at,
                elapsedPercent: slaPercent,
                isBreached,
                isNearingBreach,
                remainingHours: Math.max(0, Math.round((due - now) / (1000 * 60 * 60)))
            }
        };
    }
}

export const ticketService = new TicketService();
