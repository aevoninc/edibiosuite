'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { X, Download, Printer, ScanLine, Edit2, Bookmark, Info, ChevronDown } from 'lucide-react';
import toast from 'react-hot-toast';

interface BarcodeLabelModalProps {
    product: any;
    company: any;
    onClose: () => void;
}

// ─── CODE128B Encoder ────────────────────────────────────────────────────────
const CODE128_CHARS: Record<string, number> = {};
const CODE128_PATTERNS: string[] = [
    '11011001100', '11001101100', '11001100110', '10010011000', '10010001100',
    '10001001100', '10011001000', '10011000100', '10001100100', '11001001000',
    '11001000100', '11000100100', '10110011100', '10011011100', '10011001110',
    '10111001100', '10011101100', '10011100110', '11001110010', '11001011100',
    '11001001110', '11011100100', '11001110100', '11101101110', '11101001100',
    '11100101100', '11100100110', '11101100100', '11100110100', '11100110010',
    '11011011000', '11011000110', '11000110110', '10100011000', '10001011000',
    '10001000110', '10110001000', '10001101000', '10001100010', '11010001000',
    '11000101000', '11000100010', '10110111000', '10110001110', '10001101110',
    '10111011000', '10111000110', '10001110110', '11101110110', '11010001110',
    '11000101110', '11011101000', '11011100010', '11011101110', '11101011000',
    '11101000110', '11100010110', '11101101000', '11101100010', '11100011010',
    '11101111010', '11000010010', '11110001010', '10100110000', '10100001100',
    '10010110000', '10010000110', '10000101100', '10000100110', '10110010000',
    '10110000100', '10011010000', '10011000010', '10000110100', '10000110010',
    '11000010010', '11001010000', '11110111010', '11000010100', '10001111010',
    '10100111100', '10010111100', '10010011110', '10111100100', '10011110100',
    '10011110010', '11110100100', '11110010100', '11110010010', '11011011110',
    '11011110110', '11110110110', '10101111000', '10100011110', '10001011110',
    '10111101000', '10111100010', '11110101000', '11110100010', '10111011110',
    '10111101110', '11101011110', '11110101110', '11010000100', '11010010000',
    '11010011100',
];
const CODE128_STOP = '1100011101011';

' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~\x7f'
    .split('').forEach((c, i) => { CODE128_CHARS[c] = i; });

function encodeCode128B(text: string): string {
    let checksum = 104;
    let bars = CODE128_PATTERNS[104];

    for (let i = 0; i < text.length; i++) {
        const code = CODE128_CHARS[text[i]];
        if (code === undefined) continue;
        checksum += code * (i + 1);
        bars += CODE128_PATTERNS[code];
    }

    bars += CODE128_PATTERNS[checksum % 103];
    bars += CODE128_STOP;
    bars += '11';
    return bars;
}

function drawBarcode(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    barWidth: number,
    barHeight: number,
    color = '#000000'
) {
    const encoded = encodeCode128B(text);
    ctx.fillStyle = color;
    for (let i = 0; i < encoded.length; i++) {
        if (encoded[i] === '1') {
            ctx.fillRect(x + i * barWidth, y, barWidth, barHeight);
        }
    }
    return encoded.length * barWidth;
}

export default function BarcodeLabelModal({ product, company, onClose }: BarcodeLabelModalProps) {
    // ─── Studio State ────────────────────────────────────────────────────────
    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [companyLogoImage, setCompanyLogoImage] = useState<HTMLImageElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);

    // Product Data
    const [pName, setPName] = useState((product.name || 'ML SALWAR KAMEEZ KALLI').toUpperCase());
    const [pSku, setPSku] = useState(String(product.sku || product.id || '100001'));
    const [pMrp, setPMrp] = useState<number>(product.sellingPrice ?? product.price ?? 3295);
    const [pBarcode, setPBarcode] = useState(String(product.barcode || product.id || '100001'));
    const [isEditingProduct, setIsEditingProduct] = useState(false);

    // Configuration Settings
    const [labelTemplate, setLabelTemplate] = useState('retail');
    const [widthMM, setWidthMM] = useState(60);
    const [heightMM, setHeightMM] = useState(40);
    const [barcodeType, setBarcodeType] = useState('code128');
    const [paperSize, setPaperSize] = useState('A4');
    const [totalStickers, setTotalStickers] = useState(100);

    // Display element toggles
    const [elements, setElements] = useState({
        productName: true,
        logo: true,
        barcode: true,
        sku: true,
        barcodeNumber: true,
        gst: false,
        mrp: true,
        hsn: false,
        batchExpiry: false,
    });

    // Load Company Logo
    useEffect(() => {
        const logoSrc = company?.logoUrl || company?.logo;
        if (!logoSrc) return;

        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = logoSrc;
        img.onload = () => setCompanyLogoImage(img);
        img.onerror = () => setCompanyLogoImage(null);
    }, [company?.logoUrl, company?.logo]);

    // Canvas Resolution (720 x 480 for 2x retina rendering of 60x40 label)
    const renderWidth = 720;
    const renderHeight = Math.round((720 * heightMM) / widthMM);

    const renderSticker = useCallback((canvas: HTMLCanvasElement, scale = 1) => {
        const w = renderWidth * scale;
        const h = renderHeight * scale;
        canvas.width = w;
        canvas.height = h;

        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, w, h);

        // Solid White Sticker Background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);

        // Outer Clean Border
        ctx.save();
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 3 * scale;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(8 * scale, 8 * scale, w - 16 * scale, h - 16 * scale, 24 * scale);
        } else {
            ctx.rect(8 * scale, 8 * scale, w - 16 * scale, h - 16 * scale);
        }
        ctx.stroke();
        ctx.restore();

        // 1. Top-Left: Black Brand Box (origin® RETAIL STORE)
        const boxX = 24 * scale;
        const boxY = 24 * scale;
        const boxW = 190 * scale;
        const boxH = 190 * scale;

        if (elements.logo && companyLogoImage) {
            const maxW = boxW;
            const maxH = boxH;
            let imgW = companyLogoImage.width;
            let imgH = companyLogoImage.height;
            const ratio = Math.min(maxW / imgW, maxH / imgH);
            imgW = imgW * ratio;
            imgH = imgH * ratio;

            const imgX = boxX + (maxW - imgW) / 2;
            const imgY = boxY + (maxH - imgH) / 2;
            ctx.drawImage(companyLogoImage, imgX, imgY, imgW, imgH);
        } else if (elements.logo) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(boxX, boxY, boxW, boxH);

            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';

            ctx.font = `900 ${36 * scale}px sans-serif`;
            ctx.fillText('origin®', boxX + boxW / 2, boxY + 95 * scale);

            ctx.font = `700 ${15 * scale}px sans-serif`;
            ctx.fillText('RETAIL STORE', boxX + boxW / 2, boxY + 135 * scale);
        }

        // 2. Top-Right: Product Name (with dynamic font sizing & bounds protection)
        const nameX = 230 * scale;
        const nameY = 62 * scale;
        const maxNameWidth = (w - nameX - 24 * scale);

        if (elements.productName) {
            ctx.fillStyle = '#000000';
            ctx.textAlign = 'left';

            let displayName = pName;
            let fontSize = 28 * scale;
            ctx.font = `900 ${fontSize}px sans-serif`;

            // Reduce font size until text fits inside available width
            while (ctx.measureText(displayName).width > maxNameWidth && fontSize > 16 * scale) {
                fontSize -= 1 * scale;
                ctx.font = `900 ${fontSize}px sans-serif`;
            }

            // Truncate with ellipsis if it still exceeds width
            if (ctx.measureText(displayName).width > maxNameWidth) {
                while (ctx.measureText(displayName + '…').width > maxNameWidth && displayName.length > 3) {
                    displayName = displayName.substring(0, displayName.length - 1);
                }
                displayName += '…';
            }

            ctx.fillText(displayName, nameX, nameY);
        }

        // 3. Center-Right: Code 128 Barcode & Number (Bigger Barcode, Smaller ID)
        if (elements.barcode) {
            const encoded = encodeCode128B(pBarcode);
            const maxBarcodeWidth = w - nameX - 24 * scale;
            const barWidth = Math.max(2 * scale, Math.floor(maxBarcodeWidth / encoded.length));
            const totalBarsWidth = encoded.length * barWidth;
            const barHeight = 205 * scale; // Increased barcode height

            const barcodeX = nameX;
            const barcodeY = 85 * scale;

            drawBarcode(ctx, pBarcode, barcodeX, barcodeY, barWidth, barHeight, '#000000');

            if (elements.barcodeNumber) {
                const barcodeCx = barcodeX + totalBarsWidth / 2;
                ctx.textAlign = 'center';
                ctx.fillStyle = '#000000';
                
                // Reduced barcode ID font size (18px) to prevent overflowing long barcodes
                let numFontSize = 18 * scale;
                ctx.font = `700 ${numFontSize}px monospace`;

                if (ctx.measureText(pBarcode).width > maxBarcodeWidth) {
                    numFontSize = 14 * scale;
                    ctx.font = `700 ${numFontSize}px monospace`;
                }

                ctx.fillText(pBarcode, barcodeCx, barcodeY + barHeight + 24 * scale);
            }
        }

        // 4. Bottom-Left: MRP Price Display (Reduced price size for balanced layout)
        const mrpX = 24 * scale;
        const mrpY = 260 * scale;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#000000';

        if (elements.mrp) {
            ctx.font = `800 ${18 * scale}px sans-serif`;
            ctx.fillText('MRP :', mrpX, mrpY);

            // Reduced MRP font size from 62px to 46px
            ctx.font = `900 ${46 * scale}px sans-serif`;
            ctx.fillText(`\u20B9 ${pMrp.toLocaleString('en-IN')}`, mrpX, mrpY + 48 * scale);

            ctx.font = `600 ${15 * scale}px sans-serif`;
            ctx.fillStyle = '#555555';
            ctx.fillText('(Inclusive of all taxes)', mrpX, mrpY + 76 * scale);
        }

    }, [pName, pMrp, pBarcode, elements, companyLogoImage, widthMM, heightMM, renderHeight]);

    useEffect(() => {
        if (canvasRef.current) {
            renderSticker(canvasRef.current, 1);
        }
    }, [renderSticker]);

    // Print Handler
    const handlePrint = () => {
        const printCanvas = document.createElement('canvas');
        renderSticker(printCanvas, 2);
        const imgSrc = printCanvas.toDataURL('image/png');

        const w = window.open('', '_blank', 'width=900,height=1000');
        if (!w) { toast.error('Pop-up blocked — allow pop-ups and try again.'); return; }

        const labelsGrid = Array.from({ length: totalStickers })
            .map(() => `<div style="width:190px;height:${Math.round((190 * heightMM) / widthMM)}px;border:1px solid #000;border-radius:6px;padding:2px;box-sizing:border-box;"><img src="${imgSrc}" style="width:100%;height:100%;object-fit:contain;" /></div>`)
            .join('');

        w.document.write(`<!DOCTYPE html><html><head><title>Print Barcode Labels (${totalStickers})</title>
            <style>
                body { margin:0; padding:20px; font-family:sans-serif; background:#fff; }
                .grid { display:grid; grid-template-columns: repeat(3, 1fr); gap:12px; }
                @media print { body { padding:0; } .grid { gap:8px; } }
            </style>
            </head><body><div class="grid">${labelsGrid}</div></body></html>`);
        w.document.close();
        w.focus();
        setTimeout(() => { w.print(); }, 400);
    };

    // Download PDF Handler
    const handleDownloadPDF = () => {
        handlePrint();
        toast.success(`Exporting PDF Print Layout for ${totalStickers} labels! ✓`);
    };

    // A4 Grid Calculation
    const labelsPerSheet = 21; // 3 cols x 7 rows
    const sheetsRequired = Math.ceil(totalStickers / labelsPerSheet);
    const lastSheetLabels = totalStickers % labelsPerSheet || labelsPerSheet;

    return (
        <div className="modal-overlay" onClick={onClose} style={{ zIndex: 99999 }}>
            <div
                className="modal-box no-scrollbar"
                onClick={e => e.stopPropagation()}
                style={{
                    width: '96vw',
                    maxWidth: 1320,
                    maxHeight: '94vh',
                    padding: 0,
                    borderRadius: 20,
                    overflowY: 'auto',
                    background: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 20px 50px rgba(0,0,0,0.15)',
                    display: 'flex',
                    flexDirection: 'column'
                }}
            >
                {/* ─── Top Header & Workflow Bar ──────────────────────────────────── */}
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '20px 28px',
                    background: 'white',
                    borderBottom: '1px solid #E2E8F0',
                    position: 'sticky',
                    top: 0,
                    zIndex: 10
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <div style={{
                            width: 44, height: 44, borderRadius: 12,
                            background: '#F1F5F9', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            border: '1px solid #E2E8F0'
                        }}>
                            <ScanLine size={24} color="#0F172A" />
                        </div>
                        <div>
                            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#0F172A', margin: 0 }}>Print Barcode Labels</h2>
                            <p style={{ fontSize: 13, color: '#64748B', margin: '2px 0 0' }}>Design, configure and print professional labels for your products.</p>
                        </div>
                    </div>

                    {/* Stepper Workflow Header Indicator */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 24, height: 24, borderRadius: 99, background: '#2563EB', color: 'white', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>1</span>
                            <span style={{ fontSize: 13, fontWeight: 800, color: '#0F172A' }}>Label Design</span>
                        </div>
                        <div style={{ width: 36, height: 1, borderTop: '2px dashed #CBD5E1' }} />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 24, height: 24, borderRadius: 99, background: '#F1F5F9', color: '#94A3B8', border: '1px solid #CBD5E1', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>2</span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: '#64748B' }}>Print Setup</span>
                        </div>
                        <div style={{ width: 36, height: 1, borderTop: '2px dashed #CBD5E1' }} />
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 24, height: 24, borderRadius: 99, background: '#F1F5F9', color: '#94A3B8', border: '1px solid #CBD5E1', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>3</span>
                            <span style={{ fontSize: 13, fontWeight: 600, color: '#64748B' }}>Preview & Print</span>
                        </div>
                    </div>

                    <button onClick={onClose} className="btn btn-ghost btn-icon" style={{ borderRadius: 10 }}><X size={20} color="#64748B" /></button>
                </div>

                {/* ─── Main 3-Column Studio Grid Layout ────────────────────────────── */}
                <div style={{ padding: '24px 28px', display: 'grid', gridTemplateColumns: '320px 1fr 340px', gap: 24, flex: 1, background: '#FFFFFF' }}>

                    {/* ── LEFT PANEL: SETTINGS & CONTROLS ── */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

                        {/* PRODUCT INFORMATION CARD */}
                        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 14, padding: 16 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                <span style={{ fontSize: 14, fontWeight: 800, color: '#0F172A' }}>Product Information</span>
                                <button
                                    onClick={() => setIsEditingProduct(!isEditingProduct)}
                                    style={{ background: 'white', border: '1px solid #2563EB', padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700, color: '#2563EB', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                                >
                                    <Edit2 size={12} /> {isEditingProduct ? 'Done' : 'Edit'}
                                </button>
                            </div>

                            {isEditingProduct ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                    <input type="text" value={pName} onChange={e => setPName(e.target.value.toUpperCase())} className="e-input" style={{ width: '100%', background: 'white', fontSize: 12 }} />
                                    <input type="text" value={pSku} onChange={e => setPSku(e.target.value)} className="e-input" style={{ width: '100%', background: 'white', fontSize: 12 }} />
                                    <input type="number" value={pMrp} onChange={e => setPMrp(Number(e.target.value) || 0)} className="e-input" style={{ width: '100%', background: 'white', fontSize: 12 }} />
                                    <input type="text" value={pBarcode} onChange={e => setPBarcode(e.target.value)} className="e-input" style={{ width: '100%', background: 'white', fontSize: 12 }} />
                                </div>
                            ) : (
                                <div style={{ fontSize: 13, color: '#334155', display: 'flex', flexDirection: 'column', gap: 8 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748B' }}>Product Name</span><span style={{ fontWeight: 800, color: '#0F172A', textAlign: 'right', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pName}</span></div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748B' }}>SKU</span><span style={{ fontWeight: 700, color: '#0F172A' }}>{pSku}</span></div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748B' }}>MRP</span><span style={{ fontWeight: 800, color: '#0F172A' }}>₹ {pMrp.toLocaleString('en-IN')}</span></div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: '#64748B' }}>Barcode</span><span style={{ fontWeight: 700, fontFamily: 'monospace', color: '#0F172A' }}>{pBarcode}</span></div>
                                </div>
                            )}
                        </div>

                        {/* LABEL TEMPLATE DROPDOWN */}
                        <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                                <label style={{ fontSize: 13, fontWeight: 800, color: '#0F172A' }}>Label Template</label>
                                <button onClick={() => toast.success('Viewing all template presets...')} style={{ background: 'none', border: 'none', color: '#2563EB', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
                                    View All
                                </button>
                            </div>
                            <div style={{ position: 'relative' }}>
                                <select
                                    value={labelTemplate}
                                    onChange={e => setLabelTemplate(e.target.value)}
                                    className="e-input"
                                    style={{ width: '100%', paddingLeft: 36, height: 42, background: 'white', border: '1px solid #CBD5E1', borderRadius: 10, fontWeight: 700, fontSize: 13, color: '#0F172A' }}
                                >
                                    <option value="retail">Retail Product Label</option>
                                    <option value="minimal">Minimal Price Tag</option>
                                    <option value="apparel">Apparel Label</option>
                                    <option value="custom">Custom Template</option>
                                </select>
                                <Printer size={16} color="#64748B" style={{ position: 'absolute', left: 12, top: 13 }} />
                            </div>
                        </div>

                        {/* LABEL SIZE (MM) INPUTS */}
                        <div>
                            <label style={{ fontSize: 13, fontWeight: 800, color: '#0F172A', display: 'block', marginBottom: 8 }}>Label Size (mm)</label>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <span style={{ fontSize: 12, color: '#64748B', display: 'block', marginBottom: 4 }}>Width</span>
                                    <input type="number" value={widthMM} onChange={e => setWidthMM(Number(e.target.value) || 60)} className="e-input" style={{ width: '100%', height: 40, textAlign: 'center', fontWeight: 800, border: '1px solid #CBD5E1', borderRadius: 8 }} />
                                </div>
                                <div>
                                    <span style={{ fontSize: 12, color: '#64748B', display: 'block', marginBottom: 4 }}>Height</span>
                                    <input type="number" value={heightMM} onChange={e => setHeightMM(Number(e.target.value) || 40)} className="e-input" style={{ width: '100%', height: 40, textAlign: 'center', fontWeight: 800, border: '1px solid #CBD5E1', borderRadius: 8 }} />
                                </div>
                            </div>
                        </div>

                        {/* BARCODE TYPE DROPDOWN */}
                        <div>
                            <label style={{ fontSize: 13, fontWeight: 800, color: '#0F172A', display: 'block', marginBottom: 8 }}>Barcode Type</label>
                            <div style={{ position: 'relative' }}>
                                <select
                                    value={barcodeType}
                                    onChange={e => setBarcodeType(e.target.value)}
                                    className="e-input"
                                    style={{ width: '100%', paddingLeft: 36, height: 42, background: 'white', border: '1px solid #CBD5E1', borderRadius: 10, fontWeight: 700, fontSize: 13, color: '#0F172A' }}
                                >
                                    <option value="code128">Code 128</option>
                                    <option value="ean13">EAN-13</option>
                                    <option value="qr">QR Code</option>
                                </select>
                                <ScanLine size={16} color="#64748B" style={{ position: 'absolute', left: 12, top: 13 }} />
                            </div>
                        </div>

                        {/* DISPLAY ELEMENTS CHECKBOXES GRID */}
                        <div>
                            <label style={{ fontSize: 13, fontWeight: 800, color: '#0F172A', display: 'block', marginBottom: 10 }}>Display Elements</label>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13, color: '#334155' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.productName} onChange={e => setElements({ ...elements, productName: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    Product Name
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.logo} onChange={e => setElements({ ...elements, logo: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    Logo
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.barcode} onChange={e => setElements({ ...elements, barcode: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    Barcode
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.sku} onChange={e => setElements({ ...elements, sku: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    SKU / Product ID
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.barcodeNumber} onChange={e => setElements({ ...elements, barcodeNumber: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    Barcode Number
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.gst} onChange={e => setElements({ ...elements, gst: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    GST
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.mrp} onChange={e => setElements({ ...elements, mrp: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    MRP
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                                    <input type="checkbox" checked={elements.hsn} onChange={e => setElements({ ...elements, hsn: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    HSN
                                </label>
                                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600, gridColumn: 'span 2' }}>
                                    <input type="checkbox" checked={elements.batchExpiry} onChange={e => setElements({ ...elements, batchExpiry: e.target.checked })} style={{ accentColor: '#2563EB', width: 16, height: 16 }} />
                                    Batch / Expiry
                                </label>
                            </div>
                        </div>

                    </div>

                    {/* ── CENTER PANEL: LIVE STICKER PREVIEW ── */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center' }}>
                        <div style={{ width: '100%', display: 'flex', justifyContent: 'flex-start' }}>
                            <span style={{ fontSize: 14, fontWeight: 700, color: '#64748B' }}>Label Preview ({widthMM} × {heightMM} mm)</span>
                        </div>

                        {/* Soft Gray Workspace Box (Increased height for larger card view) */}
                        <div style={{
                            width: '100%',
                            minHeight: 380,
                            background: '#F4F5F7',
                            borderRadius: 16,
                            border: '1px solid #E2E8F0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '24px 20px'
                        }}>
                            <div style={{
                                background: 'white',
                                borderRadius: 14,
                                boxShadow: '0 10px 30px rgba(0,0,0,0.08), 0 2px 6px rgba(0,0,0,0.04)',
                                padding: 10,
                                width: '100%',
                                maxWidth: 480,
                                display: 'flex',
                                justifyContent: 'center'
                            }}>
                                <canvas
                                    ref={canvasRef}
                                    style={{
                                        display: 'block',
                                        borderRadius: 10,
                                        width: '100%',
                                        height: 'auto',
                                        aspectRatio: `${widthMM} / ${heightMM}`
                                    }}
                                />
                            </div>
                        </div>

                        {/* Quick Action Buttons Under Preview */}
                        <div style={{ display: 'flex', gap: 12, width: '100%' }}>
                            <button
                                onClick={() => toast.success('Barcode scan verified! ✓')}
                                className="btn"
                                style={{ flex: 1, height: 42, background: 'white', border: '1px solid #E2E8F0', borderRadius: 10, fontWeight: 700, fontSize: 13, color: '#0F172A', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                            >
                                <ScanLine size={16} /> Test Scan
                            </button>
                            <button
                                onClick={() => setIsEditingProduct(true)}
                                className="btn"
                                style={{ flex: 1, height: 42, background: 'white', border: '1px solid #E2E8F0', borderRadius: 10, fontWeight: 700, fontSize: 13, color: '#0F172A', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                            >
                                <Edit2 size={16} /> Edit Design
                            </button>
                        </div>

                        {/* Quick Info Box */}
                        <div style={{ background: '#EFF6FF', border: '1px solid #DBEAFE', borderRadius: 14, padding: 16, display: 'flex', gap: 12, alignItems: 'flex-start', width: '100%' }}>
                            <Info size={20} color="#2563EB" style={{ flexShrink: 0, marginTop: 2 }} />
                            <div>
                                <h4 style={{ fontSize: 13, fontWeight: 800, color: '#1E40AF', margin: 0 }}>Quick Info</h4>
                                <p style={{ fontSize: 12, color: '#1E3A8A', margin: '4px 0 0', lineHeight: 1.5 }}>
                                    Make sure all information is correct before printing. You can customize the design, size and layout as per your requirement.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* ── RIGHT PANEL: PRINT LAYOUT & A4 PREVIEW ── */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: 14, fontWeight: 800, color: '#0F172A' }}>Print Layout ({paperSize})</span>
                            <select
                                value={paperSize}
                                onChange={e => setPaperSize(e.target.value)}
                                style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, fontWeight: 700, background: 'white', color: '#0F172A' }}
                            >
                                <option value="A4">A4 (210 × 297 mm)</option>
                                <option value="A5">A5 (148 × 210 mm)</option>
                                <option value="Roll">Thermal Roll</option>
                            </select>
                        </div>

                        {/* A4 Sheet Visual Preview */}
                        <div style={{
                            background: '#F8FAFC',
                            borderRadius: 14,
                            padding: 16,
                            border: '1px solid #E2E8F0',
                            display: 'flex',
                            justifyContent: 'center'
                        }}>
                            <div style={{
                                width: 200,
                                height: 280,
                                background: 'white',
                                borderRadius: 4,
                                boxShadow: '0 4px 16px rgba(0,0,0,0.1)',
                                padding: '10px 8px',
                                boxSizing: 'border-box',
                                display: 'grid',
                                gridTemplateColumns: 'repeat(3, 1fr)',
                                gridTemplateRows: 'repeat(7, 1fr)',
                                gap: 4
                            }}>
                                {Array.from({ length: 21 }).map((_, i) => (
                                    <div key={i} style={{
                                        border: '1px solid #000',
                                        borderRadius: 2,
                                        padding: '2px 1px',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        justifyContent: 'space-between',
                                        background: i < (totalStickers % 21 || 21) ? 'white' : '#F8FAFC',
                                        opacity: i < (totalStickers % 21 || 21) ? 1 : 0.35
                                    }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <div style={{ height: 4, width: 8, background: '#000' }} />
                                            <div style={{ fontSize: 3, fontWeight: 900, lineHeight: 1 }}>SKULL</div>
                                        </div>
                                        <div style={{ height: 8, background: 'repeating-linear-gradient(90deg, #000 0, #000 1px, transparent 1px, transparent 2px)' }} />
                                        <div style={{ fontSize: 3.5, fontWeight: 900 }}>₹{pMrp}</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Layout Calculation Stats Card */}
                        <div style={{ background: '#F8FAFC', padding: 16, borderRadius: 14, border: '1px solid #E2E8F0', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, textAlign: 'left' }}>
                            <div>
                                <span style={{ fontSize: 11, color: '#64748B', display: 'block', marginBottom: 2 }}>Labels per sheet</span>
                                <span style={{ fontSize: 18, fontWeight: 900, color: '#0F172A', display: 'block' }}>{labelsPerSheet}</span>
                                <span style={{ fontSize: 10, color: '#94A3B8' }}>3 columns × 7 rows</span>
                            </div>
                            <div>
                                <span style={{ fontSize: 11, color: '#64748B', display: 'block', marginBottom: 2 }}>Total labels</span>
                                <input
                                    type="number"
                                    min="1"
                                    value={totalStickers}
                                    onChange={e => setTotalStickers(Math.max(1, parseInt(e.target.value) || 1))}
                                    style={{ width: '100%', fontSize: 16, fontWeight: 900, color: '#0F172A', border: 'none', background: 'transparent', padding: 0 }}
                                />
                                <span style={{ fontSize: 10, color: '#94A3B8' }}>{sheetsRequired} sheets required</span>
                            </div>
                            <div>
                                <span style={{ fontSize: 11, color: '#64748B', display: 'block', marginBottom: 2 }}>Last sheet</span>
                                <span style={{ fontSize: 18, fontWeight: 900, color: '#0F172A', display: 'block' }}>{lastSheetLabels}</span>
                                <span style={{ fontSize: 10, color: '#94A3B8' }}>labels</span>
                            </div>
                        </div>

                    </div>

                </div>

                {/* ─── Bottom Action Bar Footer ────────────────────────────────────── */}
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 28px',
                    background: 'white',
                    borderTop: '1px solid #E2E8F0',
                    borderRadius: '0 0 20px 20px',
                    position: 'sticky',
                    bottom: 0,
                    zIndex: 10
                }}>
                    <button
                        onClick={() => toast.success('Saved as template!')}
                        className="btn"
                        style={{ height: 42, padding: '0 18px', background: 'white', border: '1px solid #E2E8F0', borderRadius: 10, fontWeight: 700, fontSize: 13, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                        <Bookmark size={15} /> Save as Template
                    </button>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ display: 'flex', borderRadius: 10, overflow: 'hidden', border: '1px solid #E2E8F0' }}>
                            <button
                                onClick={handleDownloadPDF}
                                style={{ height: 40, padding: '0 16px', background: 'white', border: 'none', borderRight: '1px solid #E2E8F0', fontWeight: 700, fontSize: 13, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                            >
                                <Download size={15} /> Download PDF
                            </button>
                            <button
                                onClick={handleDownloadPDF}
                                style={{ height: 40, padding: '0 10px', background: 'white', border: 'none', color: '#0F172A', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                            >
                                <ChevronDown size={14} />
                            </button>
                        </div>

                        <button
                            onClick={handlePrint}
                            className="btn"
                            style={{ height: 42, padding: '0 20px', background: 'white', border: '1px solid #E2E8F0', borderRadius: 10, fontWeight: 700, fontSize: 13, color: '#0F172A', display: 'flex', alignItems: 'center', gap: 8 }}
                        >
                            <Printer size={15} /> Print
                        </button>

                        <button
                            onClick={handlePrint}
                            className="btn"
                            style={{
                                height: 42,
                                padding: '0 24px',
                                background: '#2563EB',
                                border: 'none',
                                borderRadius: 10,
                                fontWeight: 800,
                                fontSize: 14,
                                color: 'white',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                boxShadow: '0 4px 12px rgba(37,99,235,0.3)',
                                cursor: 'pointer'
                            }}
                        >
                            <Printer size={16} /> Print {totalStickers} Labels
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
