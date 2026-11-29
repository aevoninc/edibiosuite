import React from 'react';
import { QRCodeSVG } from 'qrcode.react';

export const POSReceiptTemplate = ({ invoice, company }: { invoice: any, company: any }) => {
    if (!invoice) return null;

    const showQrCode = (!!company?.bankDetails?.upiId || !!company?.bankDetails?.qrCodeUrl);
    const upiLink = (showQrCode && company?.bankDetails?.upiId)
        ? `upi://pay?pa=${company.bankDetails.upiId}&pn=${encodeURIComponent(company.name)}&am=${invoice.grandTotal.toFixed(2)}&cu=INR`
        : null;
    const customQrUrl = showQrCode && company?.bankDetails?.qrCodeUrl ? company.bankDetails.qrCodeUrl : null;
    const hasQrCode = !!(customQrUrl || upiLink);

    const formatTime = (timeStr: string) => {
        if (!timeStr) return '';
        // assuming HH:mm or HH:mm:ss format
        try {
            const [h, m] = timeStr.split(':');
            const hour = parseInt(h, 10);
            const ampm = hour >= 12 ? 'PM' : 'AM';
            const hour12 = hour % 12 || 12;
            return `${hour12}:${m} ${ampm}`;
        } catch {
            return timeStr;
        }
    };

    const formatDate = (dateStr: string) => {
        if (!dateStr) return '';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            return `${d.getDate().toString().padStart(2, '0')}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getFullYear()}`;
        } catch {
            return dateStr;
        }
    };

    const gstHalf = invoice.totalGst > 0 ? invoice.totalGst / 2 : 0;

    return (
        <div style={{
            fontFamily: 'monospace, "Courier New", Courier',
            width: '80mm',
            maxWidth: '80mm',
            margin: '0 auto',
            background: 'white',
            color: 'black',
            padding: '5mm',
            boxSizing: 'border-box',
            fontSize: '12px',
            lineHeight: 1.4,
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
        }}>
            {/* Header */}
            <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                {company?.logoUrl || company?.logo ? (
                    <img src={company.logoUrl || company.logo} alt="Logo" style={{ height: '40px', objectFit: 'contain', marginBottom: '4px', filter: 'grayscale(100%)' }} />
                ) : null}
                <div style={{ fontSize: '18px', fontWeight: 'bold', textTransform: 'uppercase' }}>{company?.name || 'Supermarket'}</div>
                <div style={{ fontSize: '11px', marginTop: '2px', fontWeight: 'bold' }}>FRESH QUALITY • GREAT PRICES • ALWAYS HERE</div>

                <div style={{ marginTop: '4px', fontSize: '11px' }}>
                    {company?.address}<br />
                    {company?.city ? `${company.city}` : ''}
                </div>
                <div style={{ fontSize: '11px' }}>Ph: {company?.phone || 'N/A'}</div>
                {company?.gstNumber && <div style={{ fontSize: '11px' }}>GSTIN: {company.gstNumber}</div>}
            </div>

            <div style={{ borderBottom: '1px dashed black', margin: '6px 0' }} />

            {/* Details Block */}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                <div>
                    <div><strong>Bill No:</strong> {invoice.invoiceNumber}</div>
                    <div><strong>Cashier:</strong> {invoice.counter || 'Counter 1'}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                    <div><strong>Date:</strong> {formatDate(invoice.date)}</div>
                    <div><strong>Time:</strong> {formatTime(invoice.time || '')}</div>
                </div>
            </div>

            <div style={{ borderBottom: '1px dashed black', margin: '6px 0' }} />

            {/* Itemized Table */}
            <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse' }}>
                <thead>
                    <tr>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid black', paddingBottom: '4px' }}>#</th>
                        <th style={{ textAlign: 'left', borderBottom: '1px solid black', paddingBottom: '4px' }}>Item</th>
                        <th style={{ textAlign: 'center', borderBottom: '1px solid black', paddingBottom: '4px' }}>Qty</th>
                        <th style={{ textAlign: 'right', borderBottom: '1px solid black', paddingBottom: '4px' }}>Rate</th>
                        <th style={{ textAlign: 'right', borderBottom: '1px solid black', paddingBottom: '4px' }}>Amt</th>
                    </tr>
                </thead>
                <tbody>
                    {invoice.items.map((item: any, i: number) => (
                        <tr key={i}>
                            <td style={{ verticalAlign: 'top', paddingTop: '4px' }}>{i + 1}</td>
                            <td style={{ verticalAlign: 'top', paddingTop: '4px', paddingRight: '4px', wordBreak: 'break-word', maxWidth: '80px' }}>
                                {item.name}
                            </td>
                            <td style={{ verticalAlign: 'top', paddingTop: '4px', textAlign: 'center' }}>{item.qty}</td>
                            <td style={{ verticalAlign: 'top', paddingTop: '4px', textAlign: 'right' }}>{item.rate.toFixed(2)}</td>
                            <td style={{ verticalAlign: 'top', paddingTop: '4px', textAlign: 'right' }}>{item.amount.toFixed(2)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <div style={{ borderBottom: '1px dashed black', margin: '6px 0' }} />

            {/* Totals */}
            <div style={{ width: '100%', fontSize: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                    <span>Subtotal</span>
                    <span>{invoice.subTotal.toFixed(2)}</span>
                </div>
                {invoice.totalDiscount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                        <span>Discount</span>
                        <span>-{invoice.totalDiscount.toFixed(2)}</span>
                    </div>
                )}
                {invoice.totalGst > 0 && (
                    <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                            <span>CGST</span>
                            <span>{gstHalf.toFixed(2)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                            <span>SGST</span>
                            <span>{gstHalf.toFixed(2)}</span>
                        </div>
                    </>
                )}
                {invoice.roundOff !== 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                        <span>Round Off</span>
                        <span>{invoice.roundOff > 0 ? '+' : ''}{invoice.roundOff.toFixed(2)}</span>
                    </div>
                )}
                {invoice.pointsValueRedeemed > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                        <span>Loyalty Redeem</span>
                        <span>-{invoice.pointsValueRedeemed.toFixed(2)}</span>
                    </div>
                )}
                <div style={{ borderBottom: '1px dashed black', margin: '4px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '14px', margin: '6px 0' }}>
                    <span>Grand Total</span>
                    <span>₹{invoice.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
                <div style={{ borderBottom: '1px dashed black', margin: '4px 0' }} />
            </div>

            {/* UPI QR Code */}
            {hasQrCode && (
                <div style={{ textAlign: 'center', marginTop: '12px' }}>
                    <div style={{ fontWeight: 'bold', fontSize: '12px', marginBottom: '4px' }}>SCAN TO PAY (UPI)</div>
                    <div style={{ display: 'inline-block', padding: '4px', background: 'white' }}>
                        {customQrUrl ? (
                            <img src={customQrUrl} alt="UPI" style={{ width: '100px', height: '100px', filter: 'grayscale(100%)' }} />
                        ) : (
                            <QRCodeSVG value={upiLink!} size={100} />
                        )}
                    </div>
                    <div style={{ fontSize: '10px', marginTop: '4px', color: '#333' }}>
                        UPI • PhonePe • GPay • Paytm
                    </div>
                </div>
            )}

            {/* Footer */}
            <div style={{ textAlign: 'center', marginTop: '16px', fontSize: '11px' }}>
                <div>THANK YOU FOR SHOPPING WITH US!</div>
                <div>PLEASE VISIT AGAIN</div>
                <div style={{ marginTop: '12px', fontSize: '9px', fontStyle: 'italic' }}>
                    Powered by Edibio
                </div>
            </div>

            {/* Page padding for thermal cuts */}
            <div style={{ height: '30px' }} />
        </div>
    );
};
