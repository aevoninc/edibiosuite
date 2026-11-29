import 'server-only';
import PptxGenJS from 'pptxgenjs';
import { NextResponse } from 'next/server';
import { CompanyData } from '@/lib/models';
import { getAuthorizedCompanyId, getRequestIdentity } from '@/lib/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POWERPOINT_MIME_TYPE =
    'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_RECORDS_PER_COLLECTION = 10_000;

interface ReportPayload {
    company: { id: string; name?: string };
    products: Array<{ stockQty?: number; purchasePrice?: number; lowStockAlertQty?: number }>;
    invoices: Array<{ date?: string; grandTotal?: number }>;
    parties: Array<{ balance?: number }>;
    expenses: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRecordArray(value: unknown): value is Array<Record<string, unknown>> {
    return Array.isArray(value) &&
        value.length <= MAX_RECORDS_PER_COLLECTION &&
        value.every(isRecord);
}

function finiteNumber(value: unknown): number {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}

function parsePayload(value: unknown): ReportPayload | null {
    if (!isRecord(value) || !isRecord(value.company)) return null;
    if (typeof value.company.id !== 'string' || value.company.id.length === 0) return null;
    if (
        !isRecordArray(value.products) ||
        !isRecordArray(value.invoices) ||
        !isRecordArray(value.parties) ||
        !Array.isArray(value.expenses) ||
        value.expenses.length > MAX_RECORDS_PER_COLLECTION
    ) return null;

    return {
        company: {
            id: value.company.id,
            name: typeof value.company.name === 'string'
                ? value.company.name.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120)
                : undefined,
        },
        products: value.products.map(product => ({
            stockQty: finiteNumber(product.stockQty),
            purchasePrice: finiteNumber(product.purchasePrice),
            lowStockAlertQty: finiteNumber(product.lowStockAlertQty),
        })),
        invoices: value.invoices.map(invoice => ({
            date: typeof invoice.date === 'string' ? invoice.date.slice(0, 10) : undefined,
            grandTotal: finiteNumber(invoice.grandTotal),
        })),
        parties: value.parties.map(party => ({ balance: finiteNumber(party.balance) })),
        expenses: value.expenses,
    };
}

function makePresentation(data: ReportPayload): PptxGenJS {
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';

    const todayStr = new Date().toISOString().slice(0, 10);
    const companyName = data.company.name || 'Edibio Store';
    const todayInvoices = data.invoices.filter(invoice => invoice.date === todayStr);
    const todaySales = todayInvoices.reduce((sum, invoice) => sum + finiteNumber(invoice.grandTotal), 0);
    const totalReceivable = data.parties
        .filter(party => finiteNumber(party.balance) > 0)
        .reduce((sum, party) => sum + finiteNumber(party.balance), 0);
    const totalStockValue = data.products.reduce(
        (sum, product) => sum + finiteNumber(product.stockQty) * finiteNumber(product.purchasePrice),
        0
    );
    const lowStockItems = data.products.filter(
        product => finiteNumber(product.stockQty) <= (finiteNumber(product.lowStockAlertQty) || 5)
    );

    const slide1 = pptx.addSlide();
    slide1.background = { color: '0F172A' };
    slide1.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '25%', h: 0.15, fill: { color: '4285F4' } });
    slide1.addShape(pptx.ShapeType.rect, { x: 3.33, y: 0, w: '25%', h: 0.15, fill: { color: '34A853' } });
    slide1.addShape(pptx.ShapeType.rect, { x: 6.66, y: 0, w: '25%', h: 0.15, fill: { color: 'FBBC04' } });
    slide1.addShape(pptx.ShapeType.rect, { x: 10.0, y: 0, w: '25%', h: 0.15, fill: { color: 'EA4335' } });
    slide1.addText('EDIBIO ERP BUSINESS EXECUTIVE REPORT', {
        x: 0.8, y: 2.0, w: 11.5, h: 0.8, fontSize: 32, bold: true, color: 'FFFFFF', fontFace: 'Arial',
    });
    slide1.addText(`Performance Analytics & Strategic Overview for ${companyName}`, {
        x: 0.8, y: 2.9, w: 11.5, h: 0.6, fontSize: 18, color: '94A3B8', fontFace: 'Arial',
    });
    slide1.addText(`Generated: ${new Date().toLocaleDateString('en-IN')} | EdibAI Real-Time Business Intelligence`, {
        x: 0.8, y: 5.8, w: 11.5, h: 0.4, fontSize: 12, color: '64748B', fontFace: 'Arial',
    });

    const slide2 = pptx.addSlide();
    slide2.background = { color: 'F8FAFC' };
    slide2.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.9, fill: { color: '0F172A' } });
    slide2.addText('FINANCIAL & REVENUE DASHBOARD', {
        x: 0.6, y: 0.25, w: 10.0, h: 0.4, fontSize: 20, bold: true, color: 'FFFFFF',
    });

    const cards = [
        { label: "Today's Sales", val: `₹${todaySales.toLocaleString('en-IN')}`, color: '34A853', x: 0.6 },
        { label: 'Total Receivables', val: `₹${totalReceivable.toLocaleString('en-IN')}`, color: '4285F4', x: 3.8 },
        { label: 'Stock Valuation', val: `₹${totalStockValue.toLocaleString('en-IN')}`, color: 'FBBC04', x: 7.0 },
        { label: 'Low Stock Items', val: `${lowStockItems.length} Products`, color: 'EA4335', x: 10.2 },
    ];
    cards.forEach(card => {
        slide2.addShape(pptx.ShapeType.roundRect, {
            x: card.x, y: 1.5, w: 2.8, h: 2.0, fill: { color: 'FFFFFF' },
            line: { color: 'E2E8F0', width: 1 },
        });
        slide2.addShape(pptx.ShapeType.rect, {
            x: card.x, y: 1.5, w: 2.8, h: 0.12, fill: { color: card.color },
        });
        slide2.addText(card.label, {
            x: card.x + 0.15, y: 1.8, w: 2.5, h: 0.4, fontSize: 13, color: '64748B', bold: true,
        });
        slide2.addText(card.val, {
            x: card.x + 0.15, y: 2.4, w: 2.5, h: 0.6, fontSize: 20, color: '0F172A', bold: true,
        });
    });

    const tableRows: PptxGenJS.TableRow[] = [[
        { text: 'Category', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } },
        { text: 'Status Summary', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } },
        { text: 'Action Needed', options: { bold: true, fill: { color: '0F172A' }, color: 'FFFFFF' } },
    ]];
    tableRows.push([
        { text: "Today's Billing" },
        { text: `${todayInvoices.length} invoices generated (₹${todaySales.toLocaleString('en-IN')})` },
        { text: todaySales > 0 ? 'Normal sales flow' : 'Review promotion strategies' },
    ]);
    tableRows.push([
        { text: 'Customer Receivables' },
        { text: `₹${totalReceivable.toLocaleString('en-IN')} pending from customers` },
        { text: totalReceivable > 0 ? 'Send payment reminder notifications' : 'All dues clear' },
    ]);
    tableRows.push([
        { text: 'Inventory Health' },
        { text: `${lowStockItems.length} items reached low stock threshold` },
        { text: lowStockItems.length > 0 ? 'Generate supplier purchase orders' : 'Optimal inventory levels' },
    ]);
    slide2.addTable(tableRows, { x: 0.6, y: 3.9, w: 12.4, colW: [3.2, 5.2, 4.0], fontSize: 11 });

    const slide3 = pptx.addSlide();
    slide3.background = { color: 'FFFFFF' };
    slide3.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.9, fill: { color: '0F172A' } });
    slide3.addText('EDIBAI STRATEGIC GROWTH RECOMMENDATIONS', {
        x: 0.6, y: 0.25, w: 11.0, h: 0.4, fontSize: 20, bold: true, color: 'FFFFFF',
    });
    const strategies = [
        { title: '1. Outstanding Payment Collections', desc: 'Prioritize recovering pending credit dues from top debtor customers to increase cash liquidity.' },
        { title: '2. Automatic Inventory Restocking', desc: 'Set up reorder triggers for items flagged in low stock to prevent stockout losses.' },
        { title: '3. Profit Margin Optimization', desc: 'Feature top-selling, high-margin inventory items on billing quick action counters.' },
        { title: '4. Digital ERP Backup & Auditing', desc: 'Maintain real-time cloud sync and regular GST reporting to ensure full financial compliance.' },
    ];
    strategies.forEach((strategy, index) => {
        const posY = 1.3 + index * 1.3;
        slide3.addShape(pptx.ShapeType.roundRect, {
            x: 0.6, y: posY, w: 12.4, h: 1.1, fill: { color: 'F8FAFC' },
            line: { color: 'CBD5E1', width: 1 },
        });
        slide3.addShape(pptx.ShapeType.rect, {
            x: 0.6, y: posY, w: 0.15, h: 1.1, fill: { color: '4285F4' },
        });
        slide3.addText(strategy.title, {
            x: 0.9, y: posY + 0.15, w: 11.8, h: 0.35, fontSize: 14, color: '0F172A', bold: true,
        });
        slide3.addText(strategy.desc, {
            x: 0.9, y: posY + 0.55, w: 11.8, h: 0.45, fontSize: 11, color: '64748B',
        });
    });

    return pptx;
}

export async function POST(request: Request) {
    try {
        const identity = await getRequestIdentity(request);
        if (!identity) {
            return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
        }

        const contentLength = Number(request.headers.get('content-length') || 0);
        if (contentLength > MAX_BODY_BYTES) {
            return NextResponse.json({ error: 'Report data is too large.' }, { status: 413 });
        }

        const body = await request.text();
        if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
            return NextResponse.json({ error: 'Report data is too large.' }, { status: 413 });
        }

        let payload: unknown;
        try {
            payload = JSON.parse(body);
        } catch {
            return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
        }

        const data = parsePayload(payload);
        if (!data) {
            return NextResponse.json({ error: 'Company and report collections are required and must be valid.' }, { status: 400 });
        }

        const authorizedCompanyId = await getAuthorizedCompanyId(request, data.company.id);
        if (!authorizedCompanyId) {
            return NextResponse.json({ error: 'You are not authorized to access this company.' }, { status: 403 });
        }
        if (identity.kind === 'staff') {
            const company = await CompanyData.findById(authorizedCompanyId).select('team').lean() as {
                team?: Array<{ id: string; role: string }>;
            } | null;
            const activeMember = company?.team?.some(member =>
                member.id === identity.teamMemberId && member.role === identity.role
            );
            if (!activeMember) {
                return NextResponse.json({ error: 'Staff account is no longer authorized.' }, { status: 403 });
            }
        }

        const pptx = makePresentation(data);
        const output = await pptx.write({ outputType: 'uint8array' });
        if (!(output instanceof Uint8Array)) {
            throw new Error('PowerPoint serialization did not return binary data.');
        }
        const binary = new Uint8Array(output.byteLength);
        binary.set(output);
        const filenameBase = (data.company.name || 'Edibio_Store')
            .replace(/[^a-zA-Z0-9_-]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 80) || 'Edibio_Store';
        const date = new Date().toISOString().slice(0, 10);
        const filename = `${filenameBase}_Executive_Report_${date}.pptx`;

        return new Response(binary.buffer, {
            status: 200,
            headers: {
                'Content-Type': POWERPOINT_MIME_TYPE,
                'Content-Disposition': `attachment; filename="${filename}"`,
                'Cache-Control': 'no-store',
            },
        });
    } catch (error) {
        console.error('[generate-ppt] Presentation generation failed:', error);
        return NextResponse.json({ error: 'Unable to generate the PowerPoint report.' }, { status: 500 });
    }
}
