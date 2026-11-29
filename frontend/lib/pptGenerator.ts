'use client';

export async function generateBusinessReportPPT(
    company: any,
    products: any[] = [],
    invoices: any[] = [],
    parties: any[] = [],
    expenses: any[] = []
) {
    let PptxGenJS: any;
    try {
        const mod = await import('pptxgenjs');
        PptxGenJS = mod.default || mod;
    } catch (e) {
        console.warn('Dynamic PPTX import warning, fallback PPT generation:', e);
    }

    if (!PptxGenJS) {
        throw new Error('PPT presentation generator is compiling. Please try again in a few seconds.');
    }

    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';

    const todayStr = new Date().toISOString().slice(0, 10);
    const companyName = company?.name || 'Edibio Store';

    // Calculations
    const todayInvoices = invoices.filter(inv => inv.date === todayStr);
    const todaySales = todayInvoices.reduce((sum, inv) => sum + (inv.grandTotal || 0), 0);
    const totalReceivable = parties.filter(p => p.balance > 0).reduce((a, b) => a + b.balance, 0);
    const totalStockValue = products.reduce((sum, p) => sum + ((p.stockQty || 0) * (p.purchasePrice || 0)), 0);
    const lowStockItems = products.filter(p => p.stockQty <= (p.lowStockAlertQty || 5));

    // ──────────────────────────────────────────────
    // SLIDE 1: Cover Slide (Dark Navy Theme)
    // ──────────────────────────────────────────────
    const slide1 = pptx.addSlide();
    slide1.background = { color: '0F172A' };

    // Edibio Brand 4-Color Accent Bars
    slide1.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '25%', h: 0.15, fill: { color: '4285F4' } });
    slide1.addShape(pptx.ShapeType.rect, { x: 3.33, y: 0, w: '25%', h: 0.15, fill: { color: '34A853' } });
    slide1.addShape(pptx.ShapeType.rect, { x: 6.66, y: 0, w: '25%', h: 0.15, fill: { color: 'FBBC04' } });
    slide1.addShape(pptx.ShapeType.rect, { x: 10.0, y: 0, w: '25%', h: 0.15, fill: { color: 'EA4335' } });

    slide1.addText('EDIBIO ERP BUSINESS EXECUTIVE REPORT', {
        x: 0.8, y: 2.0, w: 11.5, h: 0.8,
        fontSize: 32, bold: true, color: 'FFFFFF', fontFace: 'Arial'
    });

    slide1.addText(`Performance Analytics & Strategic Overview for ${companyName}`, {
        x: 0.8, y: 2.9, w: 11.5, h: 0.6,
        fontSize: 18, color: '94A3B8', fontFace: 'Arial'
    });

    slide1.addText(`Generated: ${new Date().toLocaleDateString('en-IN')} | EdibAI Real-Time Business Intelligence`, {
        x: 0.8, y: 5.8, w: 11.5, h: 0.4,
        fontSize: 12, color: '64748B', fontFace: 'Arial'
    });

    // ──────────────────────────────────────────────
    // SLIDE 2: Financial Metrics Overview
    // ──────────────────────────────────────────────
    const slide2 = pptx.addSlide();
    slide2.background = { color: 'F8FAFC' };

    // Header bar
    slide2.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.9, fill: { color: '0F172A' } });
    slide2.addText('FINANCIAL & REVENUE DASHBOARD', { x: 0.6, y: 0.25, w: 10.0, h: 0.4, fontSize: 20, bold: true, color: 'FFFFFF' });

    // Metric Cards
    const cards = [
        { label: "Today's Sales", val: `₹${todaySales.toLocaleString('en-IN')}`, color: '34A853', x: 0.6 },
        { label: "Total Receivables", val: `₹${totalReceivable.toLocaleString('en-IN')}`, color: '4285F4', x: 3.8 },
        { label: "Stock Valuation", val: `₹${totalStockValue.toLocaleString('en-IN')}`, color: 'FBBC04', x: 7.0 },
        { label: "Low Stock Items", val: `${lowStockItems.length} Products`, color: 'EA4335', x: 10.2 },
    ];

    cards.forEach(c => {
        slide2.addShape(pptx.ShapeType.roundRect, { x: c.x, y: 1.5, w: 2.8, h: 2.0, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 1 } });
        slide2.addShape(pptx.ShapeType.rect, { x: c.x, y: 1.5, w: 2.8, h: 0.12, fill: { color: c.color } });
        slide2.addText(c.label, { x: c.x + 0.15, y: 1.8, w: 2.5, h: 0.4, fontSize: 13, color: '64748B', bold: true });
        slide2.addText(c.val, { x: c.x + 0.15, y: 2.4, w: 2.5, h: 0.6, fontSize: 20, color: '0F172A', bold: true });
    });

    // Summary Table
    const tableHeader = [
        { text: "Category", options: { bold: true, fill: "0F172A", color: "FFFFFF" } },
        { text: "Status Summary", options: { bold: true, fill: "0F172A", color: "FFFFFF" } },
        { text: "Action Needed", options: { bold: true, fill: "0F172A", color: "FFFFFF" } }
    ];

    const tableRows: any[] = [tableHeader];

    tableRows.push([
        { text: "Today's Billing", options: {} },
        { text: `${todayInvoices.length} invoices generated (₹${todaySales.toLocaleString('en-IN')})`, options: {} },
        { text: todaySales > 0 ? "Normal sales flow" : "Review promotion strategies", options: {} }
    ]);
    tableRows.push([
        { text: "Customer Receivables", options: {} },
        { text: `₹${totalReceivable.toLocaleString('en-IN')} pending from customers`, options: {} },
        { text: totalReceivable > 0 ? "Send payment reminder notifications" : "All dues clear", options: {} }
    ]);
    tableRows.push([
        { text: "Inventory Health", options: {} },
        { text: `${lowStockItems.length} items reached low stock threshold`, options: {} },
        { text: lowStockItems.length > 0 ? "Generate supplier purchase orders" : "Optimal inventory levels", options: {} }
    ]);

    slide2.addTable(tableRows, { x: 0.6, y: 3.9, w: 12.4, colW: [3.2, 5.2, 4.0], fontSize: 11 });

    // ──────────────────────────────────────────────
    // SLIDE 3: EdibAI Strategic Recommendations
    // ──────────────────────────────────────────────
    const slide3 = pptx.addSlide();
    slide3.background = { color: 'FFFFFF' };

    slide3.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 0.9, fill: { color: '0F172A' } });
    slide3.addText('EDIBAI STRATEGIC GROWTH RECOMMENDATIONS', { x: 0.6, y: 0.25, w: 11.0, h: 0.4, fontSize: 20, bold: true, color: 'FFFFFF' });

    const strategies = [
        { title: "1. Outstanding Payment Collections", desc: "Prioritize recovering pending credit dues from top debtor customers to increase cash liquidity." },
        { title: "2. Automatic Inventory Restocking", desc: "Set up reorder triggers for items flagged in low stock to prevent stockout losses." },
        { title: "3. Profit Margin Optimization", desc: "Feature top-selling, high-margin inventory items on billing quick action counters." },
        { title: "4. Digital ERP Backup & Auditing", desc: "Maintain real-time cloud sync and regular GST reporting to ensure full financial compliance." }
    ];

    strategies.forEach((st, i) => {
        const posY = 1.3 + (i * 1.3);
        slide3.addShape(pptx.ShapeType.roundRect, { x: 0.6, y: posY, w: 12.4, h: 1.1, fill: { color: 'F8FAFC' }, line: { color: 'CBD5E1', width: 1 } });
        slide3.addShape(pptx.ShapeType.rect, { x: 0.6, y: posY, w: 0.15, h: 1.1, fill: { color: '4285F4' } });
        slide3.addText(st.title, { x: 0.9, y: posY + 0.15, w: 11.8, h: 0.35, fontSize: 14, color: '0F172A', bold: true });
        slide3.addText(st.desc, { x: 0.9, y: posY + 0.55, w: 11.8, h: 0.45, fontSize: 11, color: '64748B' });
    });

    // Save File
    const cleanName = companyName.replace(/[^a-zA-Z0-9]/g, '_');
    const fileName = `${cleanName}_Executive_Report_${todayStr}.pptx`;
    await pptx.writeFile({ fileName });
}
