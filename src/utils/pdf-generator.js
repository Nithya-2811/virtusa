import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PDF_STORAGE_DIR = path.join(__dirname, '../../data/bills');
if (!fs.existsSync(PDF_STORAGE_DIR)) {
    fs.mkdirSync(PDF_STORAGE_DIR, { recursive: true });
}

export function generateBillPdf({ bill, customer, account, connection, usageRecords = [] }) {
    return new Promise((resolve, reject) => {
        const fileName = `bill_${bill.id}.pdf`;
        const filePath = path.join(PDF_STORAGE_DIR, fileName);

        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        const stream = fs.createWriteStream(filePath);
        doc.pipe(stream);

        // Header / Logo
        doc.fontSize(22).fillColor('#1E3A8A').text('TELECOM SELF-CARE PORTAL', 40, 40);
        doc.fontSize(10).fillColor('#6B7280').text('Monthly Tax Invoice & Statement of Account', 40, 68);

        doc.moveTo(40, 85).lineTo(555, 85).strokeColor('#E5E7EB').lineWidth(1).stroke();

        // Bill Summary Box
        doc.roundedRect(40, 95, 515, 80, 4).fillAndStroke('#F8FAFC', '#CBD5E1');
        doc.fillColor('#0F172A').fontSize(11).font('Helvetica-Bold');
        doc.text(`Invoice ID: ${bill.id}`, 55, 110);
        doc.font('Helvetica').fontSize(10).fillColor('#475569');
        doc.text(`Billing Cycle: ${bill.cycle_start} to ${bill.cycle_end}`, 55, 128);
        doc.text(`Due Date: ${bill.due_date}`, 55, 146);

        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A');
        doc.text(`Status: ${bill.status}`, 350, 110);
        doc.font('Helvetica-Bold').fontSize(14).fillColor('#2563EB');
        doc.text(`Amount Due: $${bill.amount.toFixed(2)}`, 350, 135);

        // Customer Details
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#1E293B').text('Account Information', 40, 195);
        doc.moveTo(40, 212).lineTo(555, 212).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

        doc.font('Helvetica').fontSize(10).fillColor('#334155');
        doc.text(`Customer Name: ${customer ? customer.name : 'Valued Subscriber'}`, 40, 222);
        doc.text(`Email: ${customer ? customer.email : 'N/A'}`, 40, 238);
        doc.text(`Account Type: ${account ? account.account_type.toUpperCase() : 'POSTPAID'}`, 320, 222);
        doc.text(`Primary MSISDN: ${connection ? connection.msisdn : 'N/A'}`, 320, 238);

        // Plan & Charges Table
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#1E293B').text('Current Charges Summary', 40, 270);
        doc.moveTo(40, 287).lineTo(555, 287).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

        let y = 300;
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#475569');
        doc.text('Description', 40, y);
        doc.text('Rate', 360, y);
        doc.text('Amount', 480, y, { align: 'right' });

        y += 18;
        doc.font('Helvetica').fontSize(10).fillColor('#1E293B');
        doc.text('Monthly Plan Subscription', 40, y);
        doc.text(`$${(bill.amount * 0.82).toFixed(2)}`, 360, y);
        doc.text(`$${(bill.amount * 0.82).toFixed(2)}`, 480, y, { align: 'right' });

        y += 18;
        doc.text('Network Access Fee & Taxes (18% GST/VAT)', 40, y);
        doc.text('Standard', 360, y);
        doc.text(`$${(bill.amount * 0.18).toFixed(2)}`, 480, y, { align: 'right' });

        y += 24;
        doc.moveTo(40, y).lineTo(555, y).strokeColor('#CBD5E1').lineWidth(1).stroke();
        y += 8;
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F172A');
        doc.text('Total Current Charges', 40, y);
        doc.text(`$${bill.amount.toFixed(2)}`, 480, y, { align: 'right' });

        // Itemised Usage Section
        y += 35;
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#1E293B').text('Itemised Usage (Data, Voice, SMS)', 40, y);
        doc.moveTo(40, y + 17).lineTo(555, y + 17).strokeColor('#E2E8F0').lineWidth(0.5).stroke();

        y += 26;
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#64748B');
        doc.text('Timestamp', 40, y);
        doc.text('Type', 170, y);
        doc.text('Quantity', 270, y);
        doc.text('Source Tower / Cell Ref', 380, y);

        y += 16;
        doc.font('Helvetica').fontSize(9).fillColor('#334155');

        if (usageRecords && usageRecords.length > 0) {
            for (let i = 0; i < Math.min(usageRecords.length, 12); i++) {
                const rec = usageRecords[i];
                doc.text(rec.started_at ? rec.started_at.substring(0, 16) : 'N/A', 40, y);
                doc.text(rec.type.toUpperCase(), 170, y);
                doc.text(`${rec.quantity} ${rec.type === 'data' ? 'MB' : rec.type === 'voice' ? 'Min' : 'SMS'}`, 270, y);
                doc.text(rec.source_ref || 'DEFAULT-NODE-01', 380, y);
                y += 14;
            }
        } else {
            doc.text('Included in bundled plan allowance. No out-of-bundle roaming or premium usage.', 40, y);
            y += 14;
        }

        // Footer / Note
        doc.fontSize(8).fillColor('#94A3B8').text(
            'Thank you for choosing our telecom service. This is a computer-generated tax invoice. For queries or disputes, visit the Customer Portal or raise a ticket.',
            40,
            750,
            { align: 'center', width: 515 }
        );

        doc.end();

        stream.on('finish', () => resolve(filePath));
        stream.on('error', reject);
    });
}
