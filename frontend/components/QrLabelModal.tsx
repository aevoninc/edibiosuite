'use client';
import { useState, useRef, useEffect } from 'react';
import { X, Download, Printer, QrCode, Barcode as BarcodeIcon, Layers } from 'lucide-react';
import toast from 'react-hot-toast';

interface QrLabelModalProps {
    product: any;
    company: any;
    onClose: () => void;
}

export default function QrLabelModal({ product, company, onClose }: QrLabelModalProps) {
    const [downloading, setDownloading] = useState(false);
    const [labelMode, setLabelMode] = useState<'both' | 'barcode' | 'qr'>('both');
    const canvasRef = useRef<HTMLCanvasElement>(null);

    const barcodeCode = product.barcode || product.sku || `890${Math.floor(100000000 + Math.random() * 900000000)}`;
    const qrData = JSON.stringify({
        id: product.id,
        name: product.name,
        barcode: barcodeCode,
        price: product.sellingPrice,
        sku: product.sku || barcodeCode
    });
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&ecc=M&data=${encodeURIComponent(qrData)}`;

    useEffect(() => {
        drawPreview();
    }, [product, company, labelMode]);

    const drawBarcodeLines = (ctx: CanvasRenderingContext2D, code: string, x: number, y: number, width: number, height: number) => {
        let hash = 0;
        for (let i = 0; i < code.length; i++) {
            hash = (hash << 5) - hash + code.charCodeAt(i);
            hash |= 0;
        }
        const str = (Math.abs(hash) + 100000000000).toString().substring(0, 12);
        
        ctx.fillStyle = '#000000';
        const barUnit = width / (str.length * 6 + 12);
        let curX = x + barUnit * 2;

        // Start Guard
        ctx.fillRect(curX, y, barUnit * 1.5, height); curX += barUnit * 2.5;
        ctx.fillRect(curX, y, barUnit * 1.5, height); curX += barUnit * 2.5;

        for (let i = 0; i < str.length; i++) {
            const digit = parseInt(str[i], 10) || 0;
            const patterns = [
                [2, 1, 1, 2], [1, 2, 2, 1], [1, 1, 2, 2], [2, 2, 1, 1],
                [1, 2, 1, 2], [2, 1, 2, 1], [1, 1, 1, 3], [3, 1, 1, 1],
                [1, 3, 1, 1], [2, 1, 1, 1]
            ];
            const pattern = patterns[digit % 10];
            pattern.forEach((w, idx) => {
                if (idx % 2 === 0) {
                    ctx.fillRect(curX, y, barUnit * w, height * 0.84);
                }
                curX += barUnit * w;
            });
        }

        // End Guard
        ctx.fillRect(curX, y, barUnit * 1.5, height); curX += barUnit * 2.5;
        ctx.fillRect(curX, y, barUnit * 1.5, height);
    };

    const drawPreview = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        // Dynamic Canvas Height based on label mode
        const targetHeight = labelMode === 'both' ? 310 : labelMode === 'barcode' ? 210 : 270;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Fill background
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Outer Dashed Sticker Border
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
        ctx.setLineDash([]);

        // Company Name
        ctx.fillStyle = '#475569';
        ctx.font = '800 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(company?.name?.toUpperCase() || 'EDIBIO STORE', canvas.width / 2, 26);

        // Product Name
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 13px sans-serif';
        const name = product.name || 'Product Name';
        const truncatedName = name.length > 24 ? name.substring(0, 22) + '...' : name;
        ctx.fillText(truncatedName, canvas.width / 2, 46);

        // Price Badge
        ctx.fillStyle = '#16A34A';
        ctx.font = '900 17px sans-serif';
        ctx.fillText(`₹${product.sellingPrice}`, canvas.width / 2, 68);

        if (labelMode === 'barcode') {
            // ── Barcode Only Mode ──
            drawBarcodeLines(ctx, barcodeCode, 24, 80, canvas.width - 48, 50);

            ctx.fillStyle = '#334155';
            ctx.font = 'bold 11px monospace';
            ctx.fillText(barcodeCode, canvas.width / 2, 146);

            ctx.fillStyle = '#94A3B8';
            ctx.font = '800 8px sans-serif';
            ctx.fillText('POWERED BY EDIBIO SUITE', canvas.width / 2, canvas.height - 14);

        } else if (labelMode === 'qr') {
            // ── QR Code Only Mode ──
            const qrImg = new Image();
            qrImg.crossOrigin = 'anonymous';
            qrImg.src = qrUrl;

            qrImg.onload = () => {
                const qrSize = 125;
                const qrX = (canvas.width - qrSize) / 2;
                const qrY = 78;
                ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

                // Center Logo Overlay
                const logoBgSize = 32;
                const logoBgX = qrX + (qrSize - logoBgSize) / 2;
                const logoBgY = qrY + (qrSize - logoBgSize) / 2;
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.roundRect(logoBgX, logoBgY, logoBgSize, logoBgSize, 6);
                ctx.fill();
                ctx.strokeStyle = '#CBD5E1';
                ctx.lineWidth = 1;
                ctx.stroke();

                const logoImg = new Image();
                logoImg.crossOrigin = 'anonymous';
                logoImg.src = '/logo.png';
                logoImg.onload = () => {
                    const logoSize = 24;
                    const logoX = qrX + (qrSize - logoSize) / 2;
                    const logoY = qrY + (qrSize - logoSize) / 2;
                    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);

                    ctx.fillStyle = '#334155';
                    ctx.font = 'bold 10px monospace';
                    ctx.fillText(barcodeCode, canvas.width / 2, qrY + qrSize + 18);

                    ctx.fillStyle = '#94A3B8';
                    ctx.font = '800 8px sans-serif';
                    ctx.fillText('POWERED BY EDIBIO SUITE', canvas.width / 2, canvas.height - 14);
                };
                logoImg.onerror = () => {
                    ctx.fillStyle = '#334155';
                    ctx.font = 'bold 10px monospace';
                    ctx.fillText(barcodeCode, canvas.width / 2, qrY + qrSize + 18);

                    ctx.fillStyle = '#94A3B8';
                    ctx.font = '800 8px sans-serif';
                    ctx.fillText('POWERED BY EDIBIO SUITE', canvas.width / 2, canvas.height - 14);
                };
            };

        } else {
            // ── Both (Combined Barcode + QR) Mode ──
            drawBarcodeLines(ctx, barcodeCode, 24, 76, canvas.width - 48, 38);

            ctx.fillStyle = '#334155';
            ctx.font = 'bold 10px monospace';
            ctx.fillText(barcodeCode, canvas.width / 2, 126);

            ctx.strokeStyle = '#E2E8F0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(24, 134);
            ctx.lineTo(canvas.width - 24, 134);
            ctx.stroke();

            const qrImg = new Image();
            qrImg.crossOrigin = 'anonymous';
            qrImg.src = qrUrl;

            qrImg.onload = () => {
                const qrSize = 110;
                const qrX = (canvas.width - qrSize) / 2;
                const qrY = 142;
                ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

                const logoBgSize = 30;
                const logoBgX = qrX + (qrSize - logoBgSize) / 2;
                const logoBgY = qrY + (qrSize - logoBgSize) / 2;
                ctx.fillStyle = '#FFFFFF';
                ctx.beginPath();
                ctx.roundRect(logoBgX, logoBgY, logoBgSize, logoBgSize, 6);
                ctx.fill();
                ctx.strokeStyle = '#CBD5E1';
                ctx.lineWidth = 1;
                ctx.stroke();

                const logoImg = new Image();
                logoImg.crossOrigin = 'anonymous';
                logoImg.src = '/logo.png';
                logoImg.onload = () => {
                    const logoSize = 24;
                    const logoX = qrX + (qrSize - logoSize) / 2;
                    const logoY = qrY + (qrSize - logoSize) / 2;
                    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);

                    ctx.fillStyle = '#94A3B8';
                    ctx.font = '800 8px sans-serif';
                    ctx.fillText('POWERED BY EDIBIO SUITE', canvas.width / 2, canvas.height - 14);
                };
                logoImg.onerror = () => {
                    ctx.fillStyle = '#94A3B8';
                    ctx.font = '800 8px sans-serif';
                    ctx.fillText('POWERED BY EDIBIO SUITE', canvas.width / 2, canvas.height - 14);
                };
            };
        }
    };

    const handlePrint = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dataUrl = canvas.toDataURL('image/png');
        const printWin = window.open('', '_blank');
        if (!printWin) {
            toast.error('Pop-up blocked. Please allow pop-ups to print barcode tags.');
            return;
        }
        const heightMm = labelMode === 'both' ? '70mm' : labelMode === 'barcode' ? '45mm' : '60mm';
        printWin.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Print ${labelMode.toUpperCase()} Tag - ${product.name}</title>
                <style>
                    @page { size: 50mm ${heightMm}; margin: 0; }
                    body { margin: 0; padding: 4px; display: flex; justify-content: center; align-items: center; background: #ffffff; }
                    img { width: 100%; height: auto; max-width: 280px; display: block; border-radius: 4px; }
                    @media print {
                        body { -webkit-print-color-adjust: exact; }
                    }
                </style>
            </head>
            <body onload="window.print(); window.close();">
                <img src="${dataUrl}" />
            </body>
            </html>
        `);
        printWin.document.close();
    };

    const handleDownload = () => {
        setDownloading(true);
        const previewCanvas = canvasRef.current;
        if (!previewCanvas) { setDownloading(false); return; }

        const link = document.createElement('a');
        link.download = `${labelMode.toUpperCase()}_Sticker_${product.name.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
        link.href = previewCanvas.toDataURL('image/png');
        link.click();
        toast.success(`${labelMode.toUpperCase()} Tag downloaded!`);
        setDownloading(false);
    };

    return (
        <div className="modal-overlay" onClick={onClose}>
            <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 400, padding: 0, borderRadius: 20, overflow: 'hidden' }}>
                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #E2E8F0', background: '#FFFFFF' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ padding: 6, borderRadius: 8, background: '#F1F5F9', color: '#4285F4' }}>
                            {labelMode === 'barcode' ? <BarcodeIcon size={18} /> : labelMode === 'qr' ? <QrCode size={18} /> : <Layers size={18} />}
                        </div>
                        <div>
                            <div style={{ fontWeight: 800, fontSize: 15, color: '#0F172A' }}>Label Tag Generator</div>
                            <div style={{ fontSize: 11, color: '#64748B' }}>Code: {barcodeCode}</div>
                        </div>
                    </div>
                    <button onClick={onClose} className="btn btn-ghost btn-icon"><X size={18} /></button>
                </div>

                {/* Mode Selector Tabs */}
                <div style={{ padding: '12px 20px 0', background: '#F8FAFC', display: 'flex', gap: 6 }}>
                    <button
                        onClick={() => setLabelMode('both')}
                        style={{
                            flex: 1,
                            padding: '8px 10px',
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 700,
                            border: '1px solid',
                            borderColor: labelMode === 'both' ? '#4285F4' : '#E2E8F0',
                            background: labelMode === 'both' ? '#EFF6FF' : '#FFFFFF',
                            color: labelMode === 'both' ? '#2563EB' : '#64748B',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 5,
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <Layers size={14} />
                        Both
                    </button>
                    <button
                        onClick={() => setLabelMode('barcode')}
                        style={{
                            flex: 1,
                            padding: '8px 10px',
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 700,
                            border: '1px solid',
                            borderColor: labelMode === 'barcode' ? '#4285F4' : '#E2E8F0',
                            background: labelMode === 'barcode' ? '#EFF6FF' : '#FFFFFF',
                            color: labelMode === 'barcode' ? '#2563EB' : '#64748B',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 5,
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <BarcodeIcon size={14} />
                        Barcode Only
                    </button>
                    <button
                        onClick={() => setLabelMode('qr')}
                        style={{
                            flex: 1,
                            padding: '8px 10px',
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 700,
                            border: '1px solid',
                            borderColor: labelMode === 'qr' ? '#4285F4' : '#E2E8F0',
                            background: labelMode === 'qr' ? '#EFF6FF' : '#FFFFFF',
                            color: labelMode === 'qr' ? '#2563EB' : '#64748B',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 5,
                            transition: 'all 0.15s ease'
                        }}
                    >
                        <QrCode size={14} />
                        QR Only
                    </button>
                </div>

                {/* Sticker Preview Canvas */}
                <div style={{ padding: '16px 20px 20px', background: '#F8FAFC', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                    <div style={{ background: 'white', padding: 6, borderRadius: 16, boxShadow: '0 10px 25px rgba(15,23,42,0.08)', border: '1px solid #E2E8F0' }}>
                        <canvas ref={canvasRef} width={260} height={labelMode === 'both' ? 310 : labelMode === 'barcode' ? 210 : 270} style={{ display: 'block', borderRadius: 8 }} />
                    </div>
                </div>

                {/* Action buttons */}
                <div style={{ padding: '16px 20px', borderTop: '1px solid #E2E8F0', display: 'flex', gap: 10, background: '#FFFFFF' }}>
                    <button onClick={handleDownload} disabled={downloading} className="btn btn-outline" style={{ flex: 1, gap: 6 }}>
                        <Download size={15} />
                        Download
                    </button>
                    <button onClick={handlePrint} className="btn btn-blue" style={{ flex: 1.3, gap: 6, background: 'linear-gradient(135deg, #4285F4, #34A853)', border: 'none', color: '#FFFFFF', fontWeight: 700, boxShadow: '0 4px 12px rgba(66, 133, 244, 0.25)' }}>
                        <Printer size={15} />
                        Print Tag
                    </button>
                </div>
            </div>
        </div>
    );
}
