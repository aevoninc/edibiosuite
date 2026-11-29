'use client';
import { useState, useRef, useEffect, useMemo } from 'react';
import { useCompanyData, useActiveCompany, useStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { formatDate, r2 } from '@/lib/utils';
import { BarChart3, TrendingUp, TrendingDown, FileText, DollarSign, Calendar, Download, Lock, BookOpen, HelpCircle, X, Users, Award, Coins, Percent, Clock } from 'lucide-react';
import { downloadGSTR1 } from '@/lib/gst-utils';
import type { Invoice } from '@/lib/types';

function InfoTooltip({ text, title }: { text: string; title: string }) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLSpanElement>(null);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (ref.current && !ref.current.contains(event.target as Node)) {
                setOpen(false);
            }
        }
        if (open) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [open]);

    return (
        <span ref={ref} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', marginLeft: 6, verticalAlign: 'middle' }}>
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
                style={{
                    background: 'none',
                    border: 'none',
                    padding: 2,
                    cursor: 'pointer',
                    color: open ? '#4285F4' : '#A0AEC0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '50%',
                    transition: 'all 0.2s',
                    outline: 'none'
                }}
                onMouseEnter={e => e.currentTarget.style.color = '#4285F4'}
                onMouseLeave={e => { if (!open) e.currentTarget.style.color = '#A0AEC0'; }}
            >
                <HelpCircle size={13} />
            </button>
            {open && (
                <span style={{
                    position: 'absolute',
                    bottom: '100%',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    marginBottom: 8,
                    width: 240,
                    background: 'white',
                    border: '1px solid #E2E8F0',
                    borderRadius: 12,
                    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                    padding: '12px 14px',
                    zIndex: 999,
                    textAlign: 'left',
                    color: '#4A5568',
                    animation: 'fadeIn 0.15s ease-out',
                    display: 'block',
                    lineHeight: 1.4
                }}>
                    <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, borderBottom: '1px solid #F1F5F9', paddingBottom: 4 }}>
                        <span style={{ fontWeight: 800, fontSize: 10, color: '#1A202C', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{title}</span>
                        <button 
                            onClick={(e) => { e.stopPropagation(); setOpen(false); }} 
                            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#A0AEC0', display: 'flex', alignItems: 'center' }}
                        >
                            <X size={12} />
                        </button>
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 500, display: 'block', color: '#4A5568' }}>{text}</span>
                    <span style={{
                        position: 'absolute',
                        top: '100%',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        width: 0,
                        height: 0,
                        borderLeft: '6px solid transparent',
                        borderRight: '6px solid transparent',
                        borderTop: '6px solid white',
                        zIndex: 1000,
                        display: 'block'
                    }} />
                    <span style={{
                        position: 'absolute',
                        top: '100%',
                        left: '50%',
                        transform: 'translateX(-50%)',
                        width: 0,
                        height: 0,
                        borderLeft: '7px solid transparent',
                        borderRight: '7px solid transparent',
                        borderTop: '7px solid #E2E8F0',
                        zIndex: 998,
                        marginTop: 1,
                        display: 'block'
                    }} />
                </span>
            )}
        </span>
    );
}

function MiniBar({ value, max, color }: { value: number; max: number; color: string }) {
    const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
    return (
        <div style={{ height: 8, background: '#F1F3F5', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 4, transition: 'width 0.6s ease' }} />
        </div>
    );
}

type ReportPeriod = 'today' | 'week' | 'month' | 'year' | 'custom' | 'all';

function toLocalDateInput(date: Date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getPeriodDates(period: Exclude<ReportPeriod, 'custom'>, now = new Date()) {
    const end = toLocalDateInput(now);
    if (period === 'all') return { start: '', end: '' };
    if (period === 'today') return { start: end, end };
    if (period === 'week') {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const daysSinceMonday = (start.getDay() + 6) % 7;
        start.setDate(start.getDate() - daysSinceMonday);
        return { start: toLocalDateInput(start), end };
    }
    if (period === 'year') return { start: `${now.getFullYear()}-01-01`, end };
    return { start: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`, end };
}

function dateKey(value: unknown): string {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    if (typeof value === 'string') {
        const parsed = new Date(value);
        return Number.isNaN(parsed.getTime()) ? '' : toLocalDateInput(parsed);
    }
    if (value instanceof Date && !Number.isNaN(value.getTime())) return toLocalDateInput(value);
    return '';
}

function invoiceBaseAmount(invoice: Partial<Pick<Invoice, 'taxableAmount' | 'subTotal' | 'grandTotal'>>) {
    const taxableAmount = Number(invoice?.taxableAmount);
    if (Number.isFinite(taxableAmount)) return taxableAmount;
    const subtotal = Number(invoice?.subTotal);
    if (Number.isFinite(subtotal)) return subtotal;
    return Number(invoice?.grandTotal) || 0;
}

function isWithinReportPeriod(value: unknown, start: string, end: string) {
    if (!start && !end) return true;
    const key = dateKey(value);
    return Boolean(key) && (!start || key >= start) && (!end || key <= end);
}

function getPreviousDate(date: string) {
    if (!date) return '';
    const previous = new Date(`${date}T00:00:00`);
    previous.setDate(previous.getDate() - 1);
    return toLocalDateInput(previous);
}

function getInventoryValueAt(products: any[], cutoffDate: string) {
    return products.reduce((total: number, product: any) => {
        const branches = product.branchStock || {};
        const hasHeadOfficeBucket = Object.prototype.hasOwnProperty.call(branches, 'head_office');
        const buckets: Array<[string, number]> = [
            [hasHeadOfficeBucket ? 'head_office' : '__main__', Number(branches.head_office ?? product.stockQty) || 0],
            ...Object.entries(branches)
                .filter(([id]) => id !== 'head_office')
                .map(([id, quantity]) => [id, Number(quantity) || 0] as [string, number]),
        ];

        const logs = [...(product.stockLogs || [])].sort((a: any, b: any) =>
            `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`)
        );
        const stockAtDate = buckets.reduce((quantityTotal, [bucketId, currentQuantity]) => {
            const logBucketId = bucketId === '__main__' ? undefined : bucketId;
            const laterLogs = !cutoffDate ? [] : logs.filter((log: any) => {
                const matchesBucket = bucketId === '__main__' || bucketId === 'head_office'
                    ? !log.branchId || log.branchId === 'head_office'
                    : log.branchId === logBucketId;
                return matchesBucket && dateKey(log.date) > cutoffDate;
            });
            const quantity = laterLogs.reduce((value: number, log: any) => {
                const qty = Number(log.qty) || 0;
                if (log.type === 'in') return value - qty;
                if (log.type === 'out') return value + qty;
                return value;
            }, currentQuantity);
            return quantityTotal + quantity;
        }, 0);

        return total + stockAtDate * (Number(product.purchasePrice) || 0);
    }, 0);
}

function getBranchInventoryValueAt(products: any[], branchId: string, cutoffDate: string) {
    const branchProducts = products.map((product: any) => {
        const isHeadOffice = branchId === 'head_office';
        const stockQty = isHeadOffice
            ? Number(product.branchStock?.head_office ?? product.stockQty) || 0
            : Number(product.branchStock?.[branchId]) || 0;
        const stockLogs = (product.stockLogs || [])
            .filter((log: any) => (log.branchId || 'head_office') === branchId)
            .map((log: any) => ({ ...log, branchId: undefined }));
        return { ...product, stockQty, branchStock: undefined, stockLogs };
    });
    return getInventoryValueAt(branchProducts, cutoffDate);
}

export default function ReportsPage() {
    const company = useActiveCompany();
    const router = useRouter();
    const invoices = useCompanyData('invoices') as any[];
    const expenses = useCompanyData('expenses') as any[];
    const products = useCompanyData('products') as any[];
    
    const { 
        isSubBranchLogin, 
        invoices: allInvoices = [], 
        expenses: allExpenses = [], 
        products: allProducts = [] 
    } = useStore();
    
    const [showConsolidatedModal, setShowConsolidatedModal] = useState(false);
    const DRAFT_TYPES = ['estimate', 'proforma', 'delivery_challan'];
    const initialPeriod = getPeriodDates('month');
    const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('month');
    const [startDate, setStartDate] = useState(initialPeriod.start);
    const [endDate, setEndDate] = useState(initialPeriod.end);
    const periodIsValid = !startDate || !endDate || startDate <= endDate;
    const filteredInvoices = useMemo(
        () => periodIsValid ? invoices.filter(i => isWithinReportPeriod(i.date, startDate, endDate)) : [],
        [invoices, startDate, endDate, periodIsValid]
    );
    const filteredExpenses = useMemo(
        () => periodIsValid ? expenses.filter(e => isWithinReportPeriod(e.date, startDate, endDate)) : [],
        [expenses, startDate, endDate, periodIsValid]
    );
    const setReportPreset = (period: ReportPeriod) => {
        setReportPeriod(period);
        if (period !== 'custom') {
            const dates = getPeriodDates(period);
            setStartDate(dates.start);
            setEndDate(dates.end);
        }
    };

    const consolidatedInvoices = useMemo(() => {
        return allInvoices.filter((i: any) =>
            i.companyId === company?.id && isWithinReportPeriod(i.date, startDate, endDate)
        );
    }, [allInvoices, company?.id, startDate, endDate]);

    const consolidatedExpensesList = useMemo(() => {
        return allExpenses.filter((e: any) =>
            e.companyId === company?.id && isWithinReportPeriod(e.date, startDate, endDate)
        );
    }, [allExpenses, company?.id, startDate, endDate]);

    const consolidatedProducts = useMemo(() => {
        return allProducts.filter((p: any) => p.companyId === company?.id);
    }, [allProducts, company?.id]);

    const consolidatedSales = useMemo(() => {
        return consolidatedInvoices
            .filter((i: any) => i.invoiceType === 'sale')
            .reduce((a: number, i: any) => a + (i.grandTotal || 0), 0);
    }, [consolidatedInvoices]);

    const consolidatedSalesReturns = useMemo(() => consolidatedInvoices
        .filter((i: any) => ['sale_return', 'credit_note'].includes(i.invoiceType))
        .reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0), [consolidatedInvoices]);

    const consolidatedPnlSales = useMemo(() => consolidatedInvoices
        .filter((i: any) => i.invoiceType === 'sale')
        .reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0), [consolidatedInvoices]);

    const consolidatedPurchase = useMemo(() => {
        return consolidatedInvoices
            .filter((i: any) => i.invoiceType === 'purchase')
            .reduce((a: number, i: any) => a + (i.grandTotal || 0), 0);
    }, [consolidatedInvoices]);

    const consolidatedPurchaseReturns = useMemo(() => consolidatedInvoices
        .filter((i: any) => ['purchase_return', 'debit_note'].includes(i.invoiceType))
        .reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0), [consolidatedInvoices]);

    const consolidatedPnlPurchase = useMemo(() => consolidatedInvoices
        .filter((i: any) => i.invoiceType === 'purchase')
        .reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0), [consolidatedInvoices]);

    const consolidatedExpenses = useMemo(() => {
        return consolidatedExpensesList.reduce((a: number, e: any) => a + (e.amount || 0), 0);
    }, [consolidatedExpensesList]);

    const consolidatedStockValue = useMemo(() => {
        return getInventoryValueAt(consolidatedProducts, endDate);
    }, [consolidatedProducts, endDate]);

    const consolidatedOpeningStockValue = useMemo(() => startDate
        ? getInventoryValueAt(consolidatedProducts, getPreviousDate(startDate))
        : 0, [consolidatedProducts, startDate]);

    const consolidatedNetPurchase = consolidatedPnlPurchase - consolidatedPurchaseReturns;
    const consolidatedCostOfGoodsSold = consolidatedOpeningStockValue + consolidatedNetPurchase - consolidatedStockValue;
    const consolidatedNetProfit = consolidatedPnlSales - consolidatedSalesReturns - consolidatedCostOfGoodsSold - consolidatedExpenses;

    const consolidatedGstCollected = useMemo(() => {
        return consolidatedInvoices
            .filter((i: any) => i.invoiceType === 'sale' && !DRAFT_TYPES.includes(i.invoiceType) && i.isGstBill)
            .reduce((a: number, i: any) => a + (i.totalGst || 0), 0);
    }, [consolidatedInvoices]);

    const consolidatedGstPaid = useMemo(() => {
        return consolidatedInvoices
            .filter((i: any) => i.invoiceType === 'purchase')
            .reduce((a: number, i: any) => a + (i.totalGst || 0), 0);
    }, [consolidatedInvoices]);

    const consolidatedGstLiability = useMemo(() => {
        return consolidatedGstCollected - consolidatedGstPaid;
    }, [consolidatedGstCollected, consolidatedGstPaid]);

    const [activeTab, setActiveTab] = useState<'overview' | 'pnl' | 'balance' | 'customer-insights' | 'waiter-analytics'>('overview');
    const [selectedCustomerKey, setSelectedCustomerKey] = useState<string | null>(null);
    const [selectedWaiterKey, setSelectedWaiterKey] = useState<string | null>(null);
    const parties = useCompanyData('parties') as any[];
    const [showGuide, setShowGuide] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        const val = localStorage.getItem('edibio_reports_guide_visible');
        setShowGuide(val !== 'false');
        setMounted(true);
    }, []);

    const toggleGuide = (visible: boolean) => {
        setShowGuide(visible);
        localStorage.setItem('edibio_reports_guide_visible', String(visible));
    };

    const calculateAvgDaysBetweenVisits = (custInvoices: any[]) => {
        if (custInvoices.length < 2) return '—';
        const sorted = [...custInvoices].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        let totalDays = 0;
        let intervals = 0;
        for (let i = 1; i < sorted.length; i++) {
            const d1 = new Date(sorted[i - 1].date);
            const d2 = new Date(sorted[i].date);
            const diffTime = Math.abs(d2.getTime() - d1.getTime());
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            totalDays += diffDays;
            intervals++;
        }
        return intervals > 0 ? (totalDays / intervals).toFixed(1) + ' days' : '—';
    };

    const customerInsights = useMemo(() => {
        const normPhone = (ph: string) => {
            const d = (ph || '').replace(/\D/g, '');
            return d.startsWith('91') && d.length > 10 ? d.slice(2) : d;
        };

        const customerMap = new Map<string, {
            name: string;
            phone: string;
            partyId?: string;
            totalSpent: number;
            invoiceCount: number;
            lastVisitDate: string;
            balanceDue: number;
            invoices: any[];
        }>();

        const DRAFT = ['estimate', 'proforma', 'delivery_challan'];
        const saleInvoices = filteredInvoices.filter(i => i.invoiceType === 'sale' && !DRAFT.includes(i.invoiceType));

        saleInvoices.forEach(inv => {
            const phoneKey = normPhone(inv.partyPhone || '');
            const key = phoneKey || inv.partyName || 'Cash / Walk-in Customer';
            
            if (!customerMap.has(key)) {
                customerMap.set(key, {
                    name: inv.partyName || 'Walk-in Customer',
                    phone: inv.partyPhone || '',
                    partyId: inv.partyId,
                    totalSpent: 0,
                    invoiceCount: 0,
                    lastVisitDate: inv.date,
                    balanceDue: 0,
                    invoices: [],
                });
            }
            
            const entry = customerMap.get(key)!;
            entry.totalSpent += inv.grandTotal || 0;
            entry.invoiceCount += 1;
            entry.balanceDue += inv.balanceDue || 0;
            entry.invoices.push(inv);
            if (new Date(inv.date) > new Date(entry.lastVisitDate)) {
                entry.lastVisitDate = inv.date;
            }
        });

        const list = Array.from(customerMap.values()).map(cust => {
            const party = parties.find(p => {
                if (cust.partyId && p.id === cust.partyId) return true;
                if (cust.phone && normPhone(p.phone) === normPhone(cust.phone)) return true;
                return false;
            });

            return {
                ...cust,
                loyaltyPoints: party?.loyaltyPoints || 0,
                partyId: party?.id || cust.partyId,
                name: party?.name || cust.name,
                phone: party?.phone || cust.phone,
            };
        });

        return list.sort((a, b) => b.totalSpent - a.totalSpent);
    }, [filteredInvoices, parties]);

    const activeCustomerKey = selectedCustomerKey || (customerInsights[0] ? (customerInsights[0].phone || customerInsights[0].name) : null);
    const selectedCustomerDetail = customerInsights.find(c => (c.phone || c.name) === activeCustomerKey);

    const waiterInsights = useMemo(() => {
        const waiterMap = new Map<string, {
            name: string;
            totalSpent: number;
            invoiceCount: number;
            serviceCharges: number;
            invoices: any[];
        }>();

        const DRAFT = ['estimate', 'proforma', 'delivery_challan'];
        const saleInvoices = filteredInvoices.filter(i => i.invoiceType === 'sale' && !DRAFT.includes(i.invoiceType));

        saleInvoices.forEach(inv => {
            const waiterName = inv.servedBy || 'Self Service';
            if (!waiterMap.has(waiterName)) {
                waiterMap.set(waiterName, {
                    name: waiterName,
                    totalSpent: 0,
                    invoiceCount: 0,
                    serviceCharges: 0,
                    invoices: [],
                });
            }
            const entry = waiterMap.get(waiterName)!;
            entry.totalSpent += inv.grandTotal || 0;
            entry.invoiceCount += 1;
            entry.serviceCharges += inv.adjustmentAmount || 0;
            entry.invoices.push(inv);
        });

        const list = Array.from(waiterMap.values()).map(w => ({
            ...w,
            averageBillValue: w.invoiceCount > 0 ? w.totalSpent / w.invoiceCount : 0,
            estimatedCommission: w.totalSpent * 0.05,
        }));

        return list.sort((a, b) => b.totalSpent - a.totalSpent);
    }, [filteredInvoices]);

    const activeWaiterKey = selectedWaiterKey || (waiterInsights[0] ? waiterInsights[0].name : null);
    const selectedWaiterDetail = waiterInsights.find(w => w.name === activeWaiterKey);

    const now = new Date();
    const todayKey = toLocalDateInput(now);
    const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonth = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

    const saleInvoices = filteredInvoices.filter(i => i.invoiceType === 'sale' && !DRAFT_TYPES.includes(i.invoiceType));
    const saleReturnInvoices = filteredInvoices.filter(i => ['sale_return', 'credit_note'].includes(i.invoiceType));
    const purchaseInvoices = filteredInvoices.filter(i => i.invoiceType === 'purchase');
    const purchaseReturnInvoices = filteredInvoices.filter(i => ['purchase_return', 'debit_note'].includes(i.invoiceType));

    const totalSales = saleInvoices.reduce((a: number, i: any) => a + (i.grandTotal || 0), 0);
    const pnlSales = saleInvoices.reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0);
    const totalSalesReturns = saleReturnInvoices.reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0);
    const netSales = pnlSales - totalSalesReturns;
    const totalPurchase = purchaseInvoices.reduce((a: number, i: any) => a + (i.grandTotal || 0), 0);
    const pnlPurchases = purchaseInvoices.reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0);
    const totalPurchaseReturns = purchaseReturnInvoices.reduce((a: number, i: any) => a + invoiceBaseAmount(i), 0);
    const netPurchases = pnlPurchases - totalPurchaseReturns;
    const totalExpenses = filteredExpenses.reduce((a: number, e: any) => a + (e.amount || 0), 0);
    const openingStockValue = startDate ? getInventoryValueAt(products, getPreviousDate(startDate)) : 0;
    const closingStockValue = getInventoryValueAt(products, endDate);
    const costOfGoodsSold = openingStockValue + netPurchases - closingStockValue;
    const grossProfit = netSales - costOfGoodsSold;
    const netProfit = grossProfit - totalExpenses;
    const gstSaleInvoices = saleInvoices.filter((i: any) => i.isGstBill);
    const totalGstCollected = gstSaleInvoices.reduce((a: number, i: any) => a + (i.totalGst || 0), 0);
    const totalGstPaid = purchaseInvoices.reduce((a: number, i: any) => a + (i.totalGst || 0), 0);
    const gstLiability = r2(totalGstCollected - totalGstPaid);

    const accountsReceivable = saleInvoices.reduce((a: number, i: any) => a + (i.balanceDue || 0), 0);
    const accountsPayable = purchaseInvoices.reduce((a: number, i: any) => a + (i.balanceDue || 0), 0);
    const cashInBank = 'Not tracked';

    const thisMonthSales = saleInvoices.filter((i: any) => i.date?.slice(0, 7) === thisMonthKey).reduce((a: number, i: any) => a + i.grandTotal, 0);
    const lastMonthSales = saleInvoices.filter((i: any) => i.date?.slice(0, 7) === lastMonth).reduce((a: number, i: any) => a + i.grandTotal, 0);

    const months: any[] = [];
    for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleString('en-IN', { month: 'short', year: '2-digit' });
        const s = saleInvoices.filter((inv: any) => inv.date?.slice(0, 7) === key).reduce((a: number, inv: any) => a + inv.grandTotal, 0);
        months.push({ key, label, sales: s });
    }
    const maxMonthSale = Math.max(...months.map(m => m.sales), 1);

    const customerMap: Record<string, any> = {};
    saleInvoices.forEach((inv: any) => {
        const k = inv.partyName || 'Walk-in';
        if (!customerMap[k]) customerMap[k] = { name: k, total: 0 };
        customerMap[k].total += inv.grandTotal;
    });
    const topCustomers = Object.values(customerMap).sort((a, b) => b.total - a.total).slice(0, 8);

    const itemMap: Record<string, any> = {};
    saleInvoices.forEach((inv: any) => {
        (inv.items || []).forEach((item: any) => {
            const k = item.name;
            if (!itemMap[k]) itemMap[k] = { name: k, qty: 0, revenue: 0 };
            itemMap[k].qty += item.qty;
            itemMap[k].revenue += item.amount;
        });
    });
    const topItems = Object.values(itemMap).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
    const maxItemRevenue = Math.max(...topItems.map(i => i.revenue), 1);

    const exportReport = () => {
        const csv = [
            `Period,${startDate || 'All time'} to ${endDate || 'Today'}`,
            `Total Sales,₹${totalSales}`,
            `P&L Sales (excluding GST),₹${pnlSales}`,
            `Sales Returns,₹${totalSalesReturns}`,
            `Net Sales,₹${netSales}`,
            `P&L Purchases (excluding GST),₹${pnlPurchases}`,
            `Net Purchases,₹${netPurchases}`,
            `Opening Stock,₹${openingStockValue}`,
            `Closing Stock,₹${closingStockValue}`,
            `Cost of Goods Sold,₹${costOfGoodsSold}`,
            `Operating Expenses,₹${totalExpenses}`,
            `Net Profit,₹${netProfit}`,
        ].join('\n');
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = 'business_report.csv'; a.click();
    };

    const handleGSTR1 = () => {
        if (!company?.gstNumber) {
            alert("GST Number required for GSTR-1 export.");
            return;
        }
        downloadGSTR1(filteredInvoices, company.name, company.gstNumber);
    };

    const KPI = ({ label, value, sub, color, Icon, tooltipText }: any) => (
        <div className="card" style={{ padding: '18px 20px', display: 'flex', gap: 14, alignItems: 'center', position: 'relative' }}>
            <div style={{ width: 48, height: 48, borderRadius: 14, background: color + '15', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={22} color={color} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 10, fontWeight: 700, color: '#A0AEC0', textTransform: 'uppercase', display: 'flex', alignItems: 'center', margin: 0 }}>
                    {label}
                    {tooltipText && <InfoTooltip text={tooltipText} title={label} />}
                </p>
                <p style={{ fontSize: 20, fontWeight: 900, color: '#1A1A2E', margin: '2px 0 0' }}>{value}</p>
                {sub && <p style={{ fontSize: 11, color: '#718096', margin: '2px 0 0' }}>{sub}</p>}
            </div>
        </div>
    );

    const FinancialRow = ({ label, amount, isTotal = false, isSub = false, tooltipText }: any) => (
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: isTotal ? '16px 0' : '12px 0', borderBottom: isTotal ? 'none' : '1px solid #F1F5F9', borderTop: isTotal ? '2px solid #E2E8F0' : 'none', fontWeight: isTotal ? 800 : (isSub ? 500 : 700), fontSize: isTotal ? 16 : 14, color: isTotal ? '#1A1A2E' : (isSub ? '#64748B' : '#334155'), paddingLeft: isSub ? 20 : 0, position: 'relative' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                {label}
                {tooltipText && <InfoTooltip text={tooltipText} title={label} />}
            </span>
            <span>{typeof amount === 'number' ? `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : amount}</span>
        </div>
    );

    return (
        <>
            <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                        <h1 style={{ fontWeight: 900, fontSize: 22 }}>Financial Reports</h1>
                        <p style={{ fontSize: 13, color: '#718096' }}>{company?.name} · Enterprise Reporting</p>
                    </div>
                    <div style={{ display: 'flex', gap: 10 }}>
                        <button onClick={() => toggleGuide(!showGuide)} className="btn btn-outline btn-sm" style={{ gap: 5, color: '#4285F4', borderColor: '#4285F4' }}>
                            <BookOpen size={13} /> {showGuide ? 'Hide Guide' : 'Learn Reports'}
                        </button>
                        {!isSubBranchLogin && company?.franchiseEnabled && (
                            <button onClick={() => setShowConsolidatedModal(true)} className="btn btn-sm" style={{ gap: 5, background: 'linear-gradient(135deg, #7C3AED, #9333EA)', color: 'white', border: 'none' }}>
                                <BarChart3 size={13} /> Consolidated Reports
                            </button>
                        )}
                        <button onClick={handleGSTR1} className="btn btn-green btn-sm" style={{ gap: 5 }}>
                            <FileText size={13} /> GSTR-1 (JSON)
                        </button>
                        <button onClick={exportReport} className="btn btn-outline btn-sm" style={{ gap: 5 }}>
                            <Download size={13} /> Export CSV
                        </button>
                    </div>
                </div>

                <div className="card" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <label htmlFor="report-period" style={{ fontSize: 12, fontWeight: 800, color: '#4A5568' }}>Report period</label>
                    <select id="report-period" className="e-select" value={reportPeriod} onChange={e => setReportPreset(e.target.value as ReportPeriod)} style={{ width: 150 }}>
                        <option value="today">Today</option>
                        <option value="week">This week</option>
                        <option value="month">This month</option>
                        <option value="year">This year</option>
                        <option value="custom">Custom range</option>
                        <option value="all">All time</option>
                    </select>
                    <label htmlFor="report-start" style={{ fontSize: 12, fontWeight: 700, color: '#64748B' }}>From</label>
                    <input id="report-start" type="date" className="e-input" value={startDate} onChange={e => { setReportPeriod('custom'); setStartDate(e.target.value); }} style={{ width: 160 }} />
                    <label htmlFor="report-end" style={{ fontSize: 12, fontWeight: 700, color: '#64748B' }}>To</label>
                    <input id="report-end" type="date" className="e-input" value={endDate} onChange={e => { setReportPeriod('custom'); setEndDate(e.target.value); }} style={{ width: 160 }} />
                    {!periodIsValid && <span role="alert" style={{ color: '#B91C1C', fontSize: 12, fontWeight: 700 }}>Start date must be on or before end date.</span>}
                </div>

                <div style={{ display: 'flex', gap: 10, borderBottom: '1px solid #E2E8F0', paddingBottom: 0, overflowX: 'auto', whiteSpace: 'nowrap' }} className="no-scrollbar">
                    {[
                        { id: 'overview', label: 'Overview' },
                        { id: 'pnl', label: 'Profit & Loss Statement' },
                        { id: 'balance', label: 'Balance Sheet' },
                        { id: 'customer-insights', label: 'Customer Value Insights' },
                        { id: 'waiter-analytics', label: 'Waiter Analytics' }
                    ].map(tab => (
                        <button key={tab.id} onClick={() => setActiveTab(tab.id as any)} style={{ background: 'none', border: 'none', padding: '12px 20px', fontWeight: activeTab === tab.id ? 800 : 600, color: activeTab === tab.id ? '#4285F4' : '#64748B', borderBottom: activeTab === tab.id ? '3px solid #4285F4' : '3px solid transparent', cursor: 'pointer', fontSize: 14, transition: 'all 0.2s', marginBottom: -1 }}>
                            {tab.label}
                        </button>
                    ))}
                </div>

                {mounted && showGuide && (
                    <div className="card" style={{
                        padding: '20px 24px',
                        background: 'linear-gradient(135deg, #F8FAFC 0%, #EFF6FF 100%)',
                        border: '1px solid #BFDBFE',
                        borderRadius: 16,
                        position: 'relative',
                        animation: 'slideDown 0.3s ease-out',
                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)'
                    }}>
                        <button
                            onClick={() => toggleGuide(false)}
                            style={{
                                position: 'absolute',
                                top: 16,
                                right: 16,
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                color: '#64748B',
                                padding: 4,
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                transition: 'background-color 0.2s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.backgroundColor = '#E2E8F0'}
                            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                        >
                            <X size={16} />
                        </button>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
                            <BookOpen size={20} color="#3B82F6" />
                            <h3 style={{ fontWeight: 800, fontSize: 15, color: '#1E3A8A', margin: 0 }}>
                                Guide: {activeTab === 'overview' ? 'Reports Overview & KPIs' : activeTab === 'pnl' ? 'Understanding Profit & Loss' : activeTab === 'balance' ? 'Understanding Balance Sheets' : activeTab === 'customer-insights' ? 'Understanding Customer Value Insights' : 'Understanding Waiter Analytics'}
                            </h3>
                        </div>
                        
                        <div style={{ fontSize: 13, color: '#334155', lineHeight: 1.6 }}>
                            {activeTab === 'overview' && (
                                <>
                                    <p style={{ margin: '0 0 8px' }}>
                                        The <strong>Overview Dashboard</strong> provides a high-level summary of your company's performance. It pulls data from all your finalized sales bills, purchase orders, expenses, and inventory values.
                                    </p>
                                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                                        <li><strong>Daily Closing Report:</strong> Run a daily register count to audit your cash drawer, bank collections, and match expected cash against physical cash.</li>
                                        <li><strong>Net Profit vs GST Liability:</strong> Net Profit is calculated as <em>Net Sales - COGS - Operating Expenses</em>. GST Liability shows GST collected on GST sales minus GST paid on purchases.</li>
                                    </ul>
                                </>
                            )}
                            {activeTab === 'pnl' && (
                                <>
                                    <p style={{ margin: '0 0 8px' }}>
                                        The <strong>Profit & Loss Statement (P&L)</strong> measures your business revenues and expenses over time. It answers the fundamental question: <em>"Is the business making money?"</em>
                                    </p>
                                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                                        <li><strong>Cost of Goods Sold (COGS):</strong> Calculated as <em>Opening Stock + Purchases - Closing Stock</em>. It reflects the direct cost of producing/buying the items you sold.</li>
                                        <li><strong>Gross Profit:</strong> Revenue minus COGS. This represents your core markup before accounting for overhead expenses like rent or utilities.</li>
                                        <li><strong>Net Profit:</strong> Gross Profit minus Operating Expenses. If positive, your business is profitable; if negative, it is running at a loss.</li>
                                    </ul>
                                </>
                            )}
                            {activeTab === 'balance' && (
                                <>
                                    <p style={{ margin: '0 0 8px' }}>
                                        The <strong>Balance Sheet</strong> is a financial snapshot showing what your business owns (Assets) and owes (Liabilities) at a specific point in time. It must always balance: <strong>Assets = Liabilities + Equity</strong>.
                                    </p>
                                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                                        <li><strong>Owner's Equity:</strong> The initial funds/capital invested by the owners, adjusted by the cumulative Net Profit or Loss generated over time.</li>
                                        <li><strong>Assets:</strong> Includes Cash & Bank Balances, Accounts Receivable (debts due from customers), Inventory value (closing stock), and unused GST Input Tax Credit.</li>
                                        <li><strong>Liabilities:</strong> Includes Accounts Payable (dues owed to suppliers) and GST Payable (GST collected from customers but not yet paid to the government).</li>
                                    </ul>
                                </>
                            )}
                            {activeTab === 'customer-insights' && (
                                <>
                                    <p style={{ margin: '0 0 8px' }}>
                                        The <strong>Customer Value Insights</strong> dashboard highlights your most valuable customers, their purchase frequency, outstanding balances, and average days between visits.
                                    </p>
                                </>
                            )}
                            {activeTab === 'waiter-analytics' && (
                                <>
                                    <p style={{ margin: '0 0 8px' }}>
                                        The <strong>Waiter Analytics</strong> dashboard tracks the performance of your servers and waiters. It aggregates total revenue generated, orders count, service charges collected, and computes estimated commissions.
                                    </p>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'overview' && (
                    <>
                        {/* Daily Closing Report Banner */}
                        <div
                            onClick={() => router.push('/company/reports/daily-close')}
                            style={{ background: 'linear-gradient(135deg, #1A1A2E 0%, #2D3748 100%)', borderRadius: 20, padding: '20px 28px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'transform 0.15s', border: '1px solid rgba(255,255,255,0.08)' }}
                            onMouseEnter={e => (e.currentTarget.style.transform = 'scale(1.01)')}
                            onMouseLeave={e => (e.currentTarget.style.transform = 'scale(1)')}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                <div style={{ width: 48, height: 48, borderRadius: 14, background: 'rgba(52,168,83,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(52,168,83,0.3)' }}>
                                    <Lock size={22} color="#34A853" />
                                </div>
                                <div>
                                    <p style={{ fontWeight: 900, fontSize: 16, color: 'white', margin: 0 }}>📊 Daily Closing Report</p>
                                    <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)', margin: '3px 0 0' }}>
                                        Today · {now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })} · {invoices.filter(i => i.date === todayKey && i.invoiceType === 'sale').length} sale bills
                                    </p>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                <div style={{ textAlign: 'right' }}>
                                    <p style={{ fontSize: 22, fontWeight: 900, color: '#34A853', margin: 0 }}>
                                        ₹{invoices.filter(i => i.date === todayKey && i.invoiceType === 'sale').reduce((a, i) => a + i.grandTotal, 0).toLocaleString('en-IN')}
                                    </p>
                                    <p style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', margin: 0 }}>today's sales</p>
                                </div>
                                <div style={{ background: '#34A853', color: 'white', padding: '8px 18px', borderRadius: 10, fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap' }}>
                                    Open Report →
                                </div>
                            </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14 }}>
                            <KPI label="Total Sales" value={`₹${(totalSales / 1000).toFixed(1)}K`} sub="Gross billed · includes GST" color="#34A853" Icon={TrendingUp} tooltipText="Total value of finalized sales invoices, including non-GST sales and GST charged." />
                            <KPI label="Total Purchase" value={`₹${(totalPurchase / 1000).toFixed(1)}K`} color="#4285F4" Icon={TrendingDown} tooltipText="Cumulative value of all purchase invoices/bills logged in the system." />
                            <KPI label="Net Profit" value={`₹${(netProfit / 1000).toFixed(1)}K`} color={netProfit >= 0 ? '#34A853' : '#EA4335'} Icon={BarChart3} tooltipText="Calculated as net sales minus cost of goods sold and operating expenses. COGS uses opening stock + net purchases - closing stock." />
                            <KPI label="GST Liability" value={`₹${(gstLiability / 1000).toFixed(1)}K`} color="#FBBC04" Icon={FileText} tooltipText="Calculated as (GST Collected on Sales - GST Paid on Purchases). A positive amount is payable to the government." />
                        </div>

                        <div className="card" style={{ padding: 24 }}>
                            <h3 style={{ fontWeight: 800, fontSize: 16, marginBottom: 20 }}>Revenue Trend (Last 6 Months)</h3>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', height: 160 }}>
                                {months.map(m => (
                                    <div key={m.key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                                        <div style={{ width: '100%', height: maxMonthSale > 0 ? (m.sales / maxMonthSale) * 120 : 0, background: 'linear-gradient(to top, #34A853, #81C995)', borderRadius: '4px 4px 0 0' }} />
                                        <p style={{ fontSize: 10, color: '#718096', fontWeight: 600 }}>{m.label}</p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }} className="reports-grid">
                            <div className="card" style={{ padding: 20 }}>
                                <h3 style={{ fontWeight: 800, fontSize: 15, marginBottom: 16 }}>Top Customers by Revenue</h3>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    {topCustomers.map(c => (
                                        <div key={c.name}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                                                <span style={{ fontWeight: 600 }}>{c.name}</span>
                                                <span style={{ fontWeight: 800, color: '#334155' }}>₹{c.total.toLocaleString()}</span>
                                            </div>
                                            <MiniBar value={c.total} max={topCustomers[0].total} color="#4285F4" />
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className="card" style={{ padding: 20 }}>
                                <h3 style={{ fontWeight: 800, fontSize: 15, marginBottom: 16 }}>Top Performing Items</h3>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    {topItems.map(item => (
                                        <div key={item.name}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                                                <span style={{ fontWeight: 600 }}>{item.name}</span>
                                                <span style={{ fontWeight: 800, color: '#334155' }}>₹{item.revenue.toLocaleString()}</span>
                                            </div>
                                            <MiniBar value={item.revenue} max={maxItemRevenue} color="#34A853" />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {!isSubBranchLogin && company?.franchiseEnabled && (
                            <div className="card" style={{ padding: 24 }}>
                                <h3 style={{ fontWeight: 800, fontSize: 16, marginBottom: 16 }}>📍 Outlet Performance Breakdown</h3>
                                <div style={{ overflowX: 'auto' }}>
                                    <table className="e-table" style={{ minWidth: 600 }}>
                                        <thead>
                                            <tr>
                                                <th>Outlet Name</th>
                                                <th>GSTIN</th>
                                                <th>Sales Revenue</th>
                                                <th>Purchases</th>
                                                <th>Expenses</th>
                                                <th>Net Profit</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(() => {
                                                const branchInvoices = allInvoices.filter(i =>
                                                    i.companyId === company?.id &&
                                                    (!i.branchId || i.branchId === 'head_office') &&
                                                    isWithinReportPeriod(i.date, startDate, endDate)
                                                );
                                                const branchExpenses = allExpenses.filter(e =>
                                                    e.companyId === company?.id &&
                                                    (!e.branchId || e.branchId === 'head_office') &&
                                                    isWithinReportPeriod(e.date, startDate, endDate)
                                                );
                                                const hoSales = branchInvoices.filter(i => i.invoiceType === 'sale').reduce((a, i) => a + (i.grandTotal || 0), 0);
                                                const hoPnlSales = branchInvoices.filter(i => i.invoiceType === 'sale').reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const hoSalesReturns = branchInvoices.filter(i => ['sale_return', 'credit_note'].includes(i.invoiceType)).reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const hoPurchases = branchInvoices.filter(i => i.invoiceType === 'purchase').reduce((a, i) => a + (i.grandTotal || 0), 0);
                                                const hoPnlPurchases = branchInvoices.filter(i => i.invoiceType === 'purchase').reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const hoPurchaseReturns = branchInvoices.filter(i => ['purchase_return', 'debit_note'].includes(i.invoiceType)).reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const hoExpenses = branchExpenses.reduce((a, e) => a + (e.amount || 0), 0);
                                                const branchProducts = allProducts.filter(p => p.companyId === company?.id);
                                                const hoOpeningStock = startDate ? getBranchInventoryValueAt(branchProducts, 'head_office', getPreviousDate(startDate)) : 0;
                                                const hoClosingStock = getBranchInventoryValueAt(branchProducts, 'head_office', endDate);
                                                const hoCogs = hoOpeningStock + hoPnlPurchases - hoPurchaseReturns - hoClosingStock;
                                                const hoProfit = hoPnlSales - hoSalesReturns - hoCogs - hoExpenses;
                                                return (
                                                    <tr>
                                                        <td style={{ fontWeight: 700 }}>Head Office</td>
                                                        <td>{company?.gstNumber || '—'}</td>
                                                        <td style={{ fontWeight: 700 }}>₹{hoSales.toLocaleString('en-IN')}</td>
                                                        <td>₹{hoPurchases.toLocaleString('en-IN')}</td>
                                                        <td>₹{hoExpenses.toLocaleString('en-IN')}</td>
                                                        <td style={{ fontWeight: 800, color: hoProfit >= 0 ? '#34A853' : '#EA4335' }}>
                                                            ₹{hoProfit.toLocaleString('en-IN')}
                                                        </td>
                                                    </tr>
                                                );
                                            })()}
                                            {(company?.branches || []).map((b: any) => {
                                                const branchInvoices = allInvoices.filter(i =>
                                                    i.companyId === company?.id && i.branchId === b.id &&
                                                    isWithinReportPeriod(i.date, startDate, endDate)
                                                );
                                                const branchExpenses = allExpenses.filter(e =>
                                                    e.companyId === company?.id && e.branchId === b.id &&
                                                    isWithinReportPeriod(e.date, startDate, endDate)
                                                );
                                                const bSales = branchInvoices.filter(i => i.invoiceType === 'sale').reduce((a, i) => a + (i.grandTotal || 0), 0);
                                                const bPnlSales = branchInvoices.filter(i => i.invoiceType === 'sale').reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const bSalesReturns = branchInvoices.filter(i => ['sale_return', 'credit_note'].includes(i.invoiceType)).reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const bPurchases = branchInvoices.filter(i => i.invoiceType === 'purchase').reduce((a, i) => a + (i.grandTotal || 0), 0);
                                                const bPnlPurchases = branchInvoices.filter(i => i.invoiceType === 'purchase').reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const bPurchaseReturns = branchInvoices.filter(i => ['purchase_return', 'debit_note'].includes(i.invoiceType)).reduce((a, i) => a + invoiceBaseAmount(i), 0);
                                                const bExpenses = branchExpenses.reduce((a, e) => a + (e.amount || 0), 0);
                                                const branchProducts = allProducts.filter(p => p.companyId === company?.id);
                                                const bOpeningStock = startDate ? getBranchInventoryValueAt(branchProducts, b.id, getPreviousDate(startDate)) : 0;
                                                const bClosingStock = getBranchInventoryValueAt(branchProducts, b.id, endDate);
                                                const bCogs = bOpeningStock + bPnlPurchases - bPurchaseReturns - bClosingStock;
                                                const bProfit = bPnlSales - bSalesReturns - bCogs - bExpenses;
                                                return (
                                                    <tr key={b.id}>
                                                        <td style={{ fontWeight: 700 }}>{b.name}</td>
                                                        <td>{b.gstin || '—'}</td>
                                                        <td style={{ fontWeight: 700 }}>₹{bSales.toLocaleString('en-IN')}</td>
                                                        <td>₹{bPurchases.toLocaleString('en-IN')}</td>
                                                        <td>₹{bExpenses.toLocaleString('en-IN')}</td>
                                                        <td style={{ fontWeight: 800, color: bProfit >= 0 ? '#34A853' : '#EA4335' }}>
                                                            ₹{bProfit.toLocaleString('en-IN')}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {activeTab === 'pnl' && (
                    <div className="card" style={{ padding: 32, maxWidth: 800, margin: '0 auto', width: '100%' }}>
                        <div style={{ textAlign: 'center', marginBottom: 32 }}>
                            <h2 style={{ fontSize: 20, fontWeight: 900, marginBottom: 4 }}>Profit and Loss Statement</h2>
                            <p style={{ fontSize: 13, color: '#64748B' }}>
                                For {startDate ? formatDate(startDate) : 'all available history'} to {endDate ? formatDate(endDate) : 'today'}
                            </p>
                            <p style={{ fontSize: 11, color: '#A16207', marginTop: 8 }}>
                                Inventory valuation uses current product purchase prices and retained stock movement logs; older or incomplete history may make historical stock values estimates.
                            </p>
                        </div>

                        <h4 style={{ color: '#1E40AF', fontSize: 14, fontWeight: 800, textTransform: 'uppercase', marginBottom: 16 }}>1. Sales Account</h4>
                        <FinancialRow label="Revenue (excluding GST)" amount={pnlSales} tooltipText="Sales taxable value excluding GST, including non-GST sales." />
                        <FinancialRow label="Less: Sale Returns" amount={totalSalesReturns} isSub tooltipText="Value of customer returns and credit notes in the selected period." />
                        <FinancialRow label="Net Sales" amount={netSales} isTotal tooltipText="Total sales less returns for the selected period." />

                        <div style={{ height: 24 }} />

                        <h4 style={{ color: '#1E40AF', fontSize: 14, fontWeight: 800, textTransform: 'uppercase', marginBottom: 16 }}>2. Cost of Goods Sold</h4>
                        <FinancialRow label="Opening Stock" amount={openingStockValue} isSub tooltipText="Estimated stock value immediately before the selected period, reconstructed from available stock movements." />
                        <FinancialRow label="Add: Purchases (excluding GST)" amount={pnlPurchases} isSub tooltipText="Purchase taxable value excluding recoverable GST." />
                        <FinancialRow label="Less: Purchase Returns" amount={totalPurchaseReturns} isSub tooltipText="Value of supplier returns and debit notes in the selected period." />
                        <FinancialRow label="Less: Closing Stock" amount={closingStockValue} isSub tooltipText="The value of unsold inventory remaining at the end of the accounting period." />
                        <FinancialRow label="Cost of Goods Sold" amount={costOfGoodsSold} isTotal tooltipText="Calculated as opening stock + net purchases - closing stock." />

                        <div style={{ height: 24 }} />

                        <div style={{ background: '#F0FDF4', padding: '16px 20px', borderRadius: 8, display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 16, color: '#166534', border: '1px solid #BBF7D0' }}>
                            <span>GROSS PROFIT</span>
                            <span>₹{grossProfit.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                        </div>

                        <div style={{ height: 24 }} />

                        <h4 style={{ color: '#1E40AF', fontSize: 14, fontWeight: 800, textTransform: 'uppercase', marginBottom: 16 }}>3. Operating Expenses</h4>
                        {filteredExpenses.length === 0 ? (
                            <FinancialRow label="General Expenses" amount={0} isSub tooltipText="General company expenses logged when no specific entries are present." />
                        ) : (
                            filteredExpenses.map((e: any) => <FinancialRow key={e.id} label={e.title || e.category} amount={e.amount || 0} isSub tooltipText={`Operational expense logged for: ${e.title || e.category}`} />)
                        )}
                        <FinancialRow label="Total Operating Expenses" amount={totalExpenses} isTotal tooltipText="Sum of all indirect operational expenditures (e.g. rent, salaries, utilities) not directly tied to purchasing stock." />

                        <div style={{ height: 32 }} />

                        <div style={{ background: netProfit >= 0 ? '#1E293B' : '#7F1D1D', padding: '20px', borderRadius: 12, display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 18, color: 'white' }}>
                            <span>NET {netProfit >= 0 ? 'PROFIT' : 'LOSS'}</span>
                            <span>₹{Math.abs(netProfit).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                        </div>
                    </div>
                )}

                {activeTab === 'balance' && (
                    <div className="card" style={{ padding: 32, maxWidth: 900, margin: '0 auto', width: '100%' }}>
                        <div style={{ textAlign: 'center', marginBottom: 32 }}>
                            <h2 style={{ fontSize: 20, fontWeight: 900, marginBottom: 4 }}>Balance Sheet</h2>
                            <p style={{ fontSize: 13, color: '#64748B' }}>As on {new Date().toLocaleDateString('en-IN')}</p>
                            <p style={{ fontSize: 11, color: '#A16207', marginTop: 8 }}>
                                Cash/bank balances and opening capital are not tracked here. Totals below exclude those unrecorded balances and are not a reconciled balance sheet.
                            </p>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 32, alignItems: 'flex-start' }} className="reports-grid">
                            <div style={{ background: '#F8FAFC', padding: 24, borderRadius: 16, border: '1px solid #E2E8F0' }}>
                                <h3 style={{ fontSize: 16, fontWeight: 900, color: '#0F172A', marginBottom: 20, borderBottom: '2px solid #CBD5E1', paddingBottom: 8 }}>Liabilities & Equity</h3>

                                <h4 style={{ color: '#1E40AF', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', marginBottom: 12 }}>Owner's Equity</h4>
                                <FinancialRow label="Opening Capital / Funds" amount="Not tracked" isSub tooltipText="Owner capital and retained earnings are not recorded in this application." />
                                <FinancialRow label="Add: Net Profit/(Loss) for the period" amount={netProfit} isSub tooltipText="The net profit or loss generated by the business during this period, which increases or decreases equity." />
                                <FinancialRow label="Known Equity (excluding opening capital)" amount={netProfit} isTotal tooltipText="This includes only the selected-period net profit; opening capital is not tracked." />

                                <div style={{ height: 24 }} />

                                <h4 style={{ color: '#1E40AF', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', marginBottom: 12 }}>Current Liabilities</h4>
                                <FinancialRow label="Sundry Creditors (Accounts Payable)" amount={accountsPayable} isSub tooltipText="Total amount owed to suppliers/vendors for purchases made on credit." />
                                <FinancialRow label="GST Payable (Liability)" amount={Math.max(0, gstLiability)} isSub tooltipText="The net GST collected from customers that needs to be paid to the tax authority." />
                                <FinancialRow label="Total Current Liabilities" amount={accountsPayable + Math.max(0, gstLiability)} isTotal tooltipText="Short-term obligations due within one year, including trade payables and tax liabilities." />

                                <div style={{ height: 32 }} />

                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 16, color: '#0F172A', borderTop: '3px double #0F172A', paddingTop: 16 }}>
                                    <span>KNOWN LIABILITIES & EQUITY</span>
                                    <span>₹{(netProfit + accountsPayable + Math.max(0, gstLiability)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                </div>
                            </div>

                            <div style={{ background: '#F8FAFC', padding: 24, borderRadius: 16, border: '1px solid #E2E8F0' }}>
                                <h3 style={{ fontSize: 16, fontWeight: 900, color: '#0F172A', marginBottom: 20, borderBottom: '2px solid #CBD5E1', paddingBottom: 8 }}>Assets</h3>

                                <h4 style={{ color: '#1E40AF', fontSize: 13, fontWeight: 800, textTransform: 'uppercase', marginBottom: 12 }}>Current Assets</h4>
                                <FinancialRow label="Cash & Bank Balances" amount={cashInBank} isSub tooltipText="Cash and bank ledgers are not maintained, so a reliable balance cannot be calculated." />
                                <FinancialRow label="Sundry Debtors (Accounts Receivable)" amount={accountsReceivable} isSub tooltipText="Total outstanding payments due from customers for sales made on credit." />
                                <FinancialRow label="Closing Stock (Inventory)" amount={closingStockValue} isSub tooltipText="The cost value of unsold stock remaining in your inventory." />
                                <FinancialRow label="GST Input Credit" amount={Math.max(0, -gstLiability)} isSub tooltipText="GST paid on business purchases that can be offset against GST collected on sales." />
                                <FinancialRow label="Known Current Assets (excluding cash)" amount={accountsReceivable + closingStockValue + Math.max(0, -gstLiability)} isTotal tooltipText="Receivables, inventory and GST input credit; cash and bank balances are excluded because they are not tracked." />

                                <div style={{ height: 32 }} />
                                <div style={{ height: 110 }} />

                                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 16, color: '#0F172A', borderTop: '3px double #0F172A', paddingTop: 16 }}>
                                    <span>KNOWN TOTAL ASSETS</span>
                                    <span>₹{(accountsReceivable + closingStockValue + Math.max(0, -gstLiability)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'customer-insights' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.8fr', gap: 20 }} className="reports-grid">
                        {/* Left Column: Spenders Leaderboard */}
                        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div>
                                <h3 style={{ fontSize: 16, fontWeight: 900, color: '#0F172A', margin: 0 }}>🏆 Highest Spenders Leaderboard</h3>
                                <p style={{ fontSize: 12, color: '#718096', margin: '4px 0 0' }}>Customers ranked by total purchase volume.</p>
                            </div>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 600, overflowY: 'auto', paddingRight: 4 }}>
                                {customerInsights.length === 0 ? (
                                    <div style={{ textAlign: 'center', padding: '40px 0', color: '#A0AEC0', fontWeight: 600 }}>No customer transactions found.</div>
                                ) : (
                                    customerInsights.map((cust, idx) => {
                                        const isSelected = (cust.phone || cust.name) === activeCustomerKey;
                                        const rankBadge = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                                        return (
                                            <div 
                                                key={cust.phone || cust.name} 
                                                onClick={() => setSelectedCustomerKey(cust.phone || cust.name)}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    padding: '12px 14px',
                                                    borderRadius: 12,
                                                    border: isSelected ? '2px solid #4285F4' : '1px solid #E2E8F0',
                                                    background: isSelected ? '#EBF8FF' : 'white',
                                                    cursor: 'pointer',
                                                    transition: 'all 0.15s',
                                                    transform: isSelected ? 'scale(1.02)' : 'none',
                                                    boxShadow: isSelected ? '0 4px 6px -1px rgba(66, 133, 244, 0.1)' : 'none'
                                                }}
                                                onMouseEnter={e => { if (!isSelected) e.currentTarget.style.borderColor = '#CBD5E0'; }}
                                                onMouseLeave={e => { if (!isSelected) e.currentTarget.style.borderColor = '#E2E8F0'; }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                                                    <span style={{ fontSize: 13, fontWeight: 900, color: '#4A5568', width: 28, textAlign: 'center' }}>{rankBadge}</span>
                                                    <div style={{ minWidth: 0, flex: 1 }}>
                                                        <p style={{ fontSize: 13, fontWeight: 800, color: '#1A202C', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cust.name}</p>
                                                        <p style={{ fontSize: 11, color: '#718096', margin: '2px 0 0' }}>{cust.phone || 'No phone'}</p>
                                                    </div>
                                                </div>
                                                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                                    <p style={{ fontSize: 13, fontWeight: 900, color: '#34A853', margin: 0 }}>₹{cust.totalSpent.toLocaleString('en-IN')}</p>
                                                    <p style={{ fontSize: 10, color: '#718096', margin: '2px 0 0', fontWeight: 600 }}>{cust.invoiceCount} visits</p>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        {/* Right Column: Periodical Repeat Tracker & Timeline */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                            {selectedCustomerDetail ? (
                                <>
                                    {/* Customer Profile Summary */}
                                    <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                                            <div>
                                                <span style={{ background: '#EBF8FF', color: '#2B6CB0', fontSize: 10, fontWeight: 900, padding: '3px 8px', borderRadius: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Customer Profile</span>
                                                <h3 style={{ fontSize: 18, fontWeight: 900, color: '#1A202C', margin: '6px 0 2px' }}>{selectedCustomerDetail.name}</h3>
                                                {selectedCustomerDetail.phone && <p style={{ fontSize: 12, color: '#718096', margin: 0 }}>📞 {selectedCustomerDetail.phone}</p>}
                                            </div>
                                            
                                            {company?.loyaltyPointsEnabled && (
                                                <div style={{ background: '#E6FFFA', border: '1px solid #B2F5EA', borderRadius: 12, padding: '8px 16px', textAlign: 'right' }}>
                                                    <p style={{ fontSize: 10, color: '#00A389', fontWeight: 800, textTransform: 'uppercase', margin: '0 0 2px' }}>🌟 loyalty points</p>
                                                    <p style={{ fontSize: 18, fontWeight: 900, color: '#007766', margin: 0 }}>{selectedCustomerDetail.loyaltyPoints} pts</p>
                                                </div>
                                            )}
                                        </div>

                                        {/* Frequency Dues & Interval Metrics */}
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                                            <div style={{ background: '#F7FAFC', borderRadius: 12, padding: '12px 14px', border: '1px solid #EDF2F7' }}>
                                                <p style={{ fontSize: 10, color: '#718096', fontWeight: 700, textTransform: 'uppercase', margin: '0 0 4px' }}>Visit Frequency</p>
                                                <p style={{ fontSize: 18, fontWeight: 900, color: '#1A202C', margin: 0 }}>{selectedCustomerDetail.invoiceCount} orders</p>
                                            </div>
                                            <div style={{ background: '#FFF5F5', borderRadius: 12, padding: '12px 14px', border: '1px solid #FED7D7' }}>
                                                <p style={{ fontSize: 10, color: '#C53030', fontWeight: 700, textTransform: 'uppercase', margin: '0 0 4px' }}>Outstanding Dues</p>
                                                <p style={{ fontSize: 18, fontWeight: 900, color: '#9B2C2C', margin: 0 }}>₹{selectedCustomerDetail.balanceDue.toLocaleString('en-IN')}</p>
                                            </div>
                                            <div style={{ background: '#FAF5FF', borderRadius: 12, padding: '12px 14px', border: '1px solid #E9D8FD' }}>
                                                <p style={{ fontSize: 10, color: '#6B46C1', fontWeight: 700, textTransform: 'uppercase', margin: '0 0 4px' }}>Avg Visit Interval</p>
                                                <p style={{ fontSize: 18, fontWeight: 900, color: '#553C9A', margin: 0 }}>
                                                    {calculateAvgDaysBetweenVisits(selectedCustomerDetail.invoices)}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Timeline List */}
                                    <div className="card" style={{ padding: 24 }}>
                                        <h4 style={{ fontSize: 14, fontWeight: 900, color: '#0F172A', marginBottom: 16, textTransform: 'uppercase', letterSpacing: '0.04em' }}>📅 Periodical Purchase History</h4>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 400, overflowY: 'auto', paddingRight: 4 }}>
                                            {[...selectedCustomerDetail.invoices]
                                                .sort((a, b) => {
                                                    const dateCompare = (b.date || '').localeCompare(a.date || '');
                                                    if (dateCompare !== 0) return dateCompare;
                                                    const timeCompare = (b.time || '00:00').localeCompare(a.time || '00:00');
                                                    if (timeCompare !== 0) return timeCompare;
                                                    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
                                                })
                                                .map((inv) => (
                                                    <div 
                                                        key={inv.id} 
                                                        style={{ 
                                                            display: 'flex', 
                                                            justifyContent: 'space-between', 
                                                            alignItems: 'center', 
                                                            padding: '12px 16px', 
                                                            borderRadius: 10, 
                                                            border: '1px solid #E2E8F0', 
                                                            background: '#F8FAFC' 
                                                        }}
                                                    >
                                                        <div>
                                                            <p style={{ fontSize: 13, fontWeight: 800, color: '#1A202C', margin: 0 }}>Invoice #{inv.invoiceNumber}</p>
                                                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                                                                <span style={{ fontSize: 11, color: '#718096', fontWeight: 600 }}>{inv.date} {inv.time || ''}</span>
                                                                <span className={`badge ${inv.paymentStatus === 'paid' ? 'badge-green' : inv.paymentStatus === 'partial' ? 'badge-blue' : 'badge-red'}`} style={{ fontSize: 9 }}>
                                                                    {inv.paymentStatus}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div style={{ textAlign: 'right' }}>
                                                            <p style={{ fontSize: 14, fontWeight: 900, color: '#1A202C', margin: 0 }}>₹{inv.grandTotal.toLocaleString('en-IN')}</p>
                                                            {inv.pointsEarned !== undefined && inv.pointsEarned > 0 && (
                                                                <span style={{ fontSize: 10, color: '#2F855A', fontWeight: 700 }}>+{inv.pointsEarned} pts</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <div className="card" style={{ padding: 40, textAlign: 'center', color: '#A0AEC0', fontWeight: 600 }}>
                                    Select a customer from the leaderboard to view purchase frequency and timeline.
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {activeTab === 'waiter-analytics' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1.8fr', gap: 20 }} className="reports-grid">
                        {/* Left Column: Waiters Leaderboard */}
                        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                            <div>
                                <h3 style={{ fontSize: 16, fontWeight: 900, color: '#0F172A', margin: 0 }}>👤 Server & Waiter Leaderboard</h3>
                                <p style={{ fontSize: 12, color: '#718096', margin: '4px 0 0' }}>Ranked by total sales revenue attributed.</p>
                            </div>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 600, overflowY: 'auto', paddingRight: 4 }}>
                                {waiterInsights.length === 0 ? (
                                    <div style={{ textAlign: 'center', padding: '40px 0', color: '#A0AEC0', fontWeight: 600 }}>No waiter transactions found.</div>
                                ) : (
                                    waiterInsights.map((waiter, idx) => {
                                        const isSelected = waiter.name === activeWaiterKey;
                                        const rankBadge = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                                        const maxSales = waiterInsights[0]?.totalSpent || 1;
                                        return (
                                            <div 
                                                key={waiter.name} 
                                                onClick={() => setSelectedWaiterKey(waiter.name)}
                                                style={{
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 8,
                                                    padding: '12px 14px',
                                                    borderRadius: 12,
                                                    border: isSelected ? '2px solid #4285F4' : '1px solid #E2E8F0',
                                                    background: isSelected ? '#EBF8FF' : 'white',
                                                    cursor: 'pointer',
                                                    transition: 'all 0.15s',
                                                    transform: isSelected ? 'scale(1.02)' : 'none',
                                                    boxShadow: isSelected ? '0 4px 6px -1px rgba(66, 133, 244, 0.1)' : 'none'
                                                }}
                                                onMouseEnter={e => { if (!isSelected) e.currentTarget.style.borderColor = '#CBD5E0'; }}
                                                onMouseLeave={e => { if (!isSelected) e.currentTarget.style.borderColor = '#E2E8F0'; }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                                                        <span style={{ fontSize: 13, fontWeight: 900, color: '#4A5568', width: 28, textAlign: 'center' }}>{rankBadge}</span>
                                                        <div style={{ minWidth: 0, flex: 1 }}>
                                                            <p style={{ fontSize: 13, fontWeight: 800, color: '#1A202C', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{waiter.name}</p>
                                                            <p style={{ fontSize: 11, color: '#718096', margin: '2px 0 0' }}>{waiter.invoiceCount} orders served</p>
                                                        </div>
                                                    </div>
                                                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                                        <p style={{ fontSize: 13, fontWeight: 900, color: '#34A853', margin: 0 }}>₹{waiter.totalSpent.toLocaleString('en-IN')}</p>
                                                        {waiter.serviceCharges > 0 && (
                                                            <p style={{ fontSize: 10, color: '#718096', margin: '2px 0 0', fontWeight: 600 }}>₹{waiter.serviceCharges.toLocaleString('en-IN')} tips</p>
                                                        )}
                                                    </div>
                                                </div>
                                                <div style={{ marginTop: 4 }}>
                                                    <MiniBar value={waiter.totalSpent} max={maxSales} color="#4285F4" />
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </div>

                        {/* Right Column: Waiter Stats Detail */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                            {selectedWaiterDetail ? (
                                <>
                                    {/* Waiter Profile Summary */}
                                    <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                                <div style={{
                                                    width: 48,
                                                    height: 48,
                                                    borderRadius: '50%',
                                                    background: '#EBF8FF',
                                                    border: '1px solid #BFDBFE',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    fontWeight: 900,
                                                    fontSize: 18,
                                                    color: '#2B6CB0'
                                                }}>
                                                    {selectedWaiterDetail.name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)}
                                                </div>
                                                <div>
                                                    <span style={{ background: '#EBF8FF', color: '#2B6CB0', fontSize: 10, fontWeight: 900, padding: '3px 8px', borderRadius: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Server Profile</span>
                                                    <h3 style={{ fontSize: 18, fontWeight: 900, color: '#1A202C', margin: '4px 0 2px' }}>{selectedWaiterDetail.name}</h3>
                                                </div>
                                            </div>
                                            
                                            <div style={{ background: '#E6FFFA', border: '1px solid #B2F5EA', borderRadius: 12, padding: '8px 16px', textAlign: 'right' }}>
                                                <p style={{ fontSize: 10, color: '#00A389', fontWeight: 800, textTransform: 'uppercase', margin: '0 0 2px' }}>💰 Sales Commission (5%)</p>
                                                <p style={{ fontSize: 18, fontWeight: 900, color: '#007766', margin: 0 }}>₹{selectedWaiterDetail.estimatedCommission.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                                            </div>
                                        </div>

                                        {/* Server Performance Metrics */}
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                                            <div style={{ background: '#F7FAFC', borderRadius: 12, padding: '12px 14px', border: '1px solid #EDF2F7' }}>
                                                <p style={{ fontSize: 10, color: '#718096', fontWeight: 700, textTransform: 'uppercase', margin: '0 0 4px' }}>Total Revenue</p>
                                                <p style={{ fontSize: 18, fontWeight: 900, color: '#1A202C', margin: 0 }}>₹{selectedWaiterDetail.totalSpent.toLocaleString('en-IN')}</p>
                                            </div>
                                            <div style={{ background: '#F7FAFC', borderRadius: 12, padding: '12px 14px', border: '1px solid #EDF2F7' }}>
                                                <p style={{ fontSize: 10, color: '#718096', fontWeight: 700, textTransform: 'uppercase', margin: '0 0 4px' }}>Orders Served</p>
                                                <p style={{ fontSize: 18, fontWeight: 900, color: '#1A202C', margin: 0 }}>{selectedWaiterDetail.invoiceCount} bills</p>
                                            </div>
                                            <div style={{ background: '#FAF5FF', borderRadius: 12, padding: '12px 14px', border: '1px solid #E9D8FD' }}>
                                                <p style={{ fontSize: 10, color: '#6B46C1', fontWeight: 700, textTransform: 'uppercase', margin: '0 0 4px' }}>Avg Bill Value</p>
                                                <p style={{ fontSize: 18, fontWeight: 900, color: '#553C9A', margin: 0 }}>
                                                    ₹{selectedWaiterDetail.averageBillValue.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Dues and Tips Summary Card */}
                                    <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
                                        <h4 style={{ fontSize: 14, fontWeight: 900, color: '#0F172A', margin: 0, textTransform: 'uppercase', letterSpacing: '0.04em' }}>💵 Commission & Tips Summary</h4>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid #F1F5F9', fontSize: 13 }}>
                                                <span style={{ color: '#4A5568', fontWeight: 600 }}>5% Sales Commission</span>
                                                <span style={{ fontWeight: 800 }}>₹{selectedWaiterDetail.estimatedCommission.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid #F1F5F9', fontSize: 13 }}>
                                                <span style={{ color: '#4A5568', fontWeight: 600 }}>Service Charges (Tips Collected)</span>
                                                <span style={{ fontWeight: 800 }}>₹{selectedWaiterDetail.serviceCharges.toLocaleString('en-IN')}</span>
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 4, fontSize: 15, fontWeight: 900, color: '#1A202C' }}>
                                                <span>Total Dues Owed</span>
                                                <span style={{ color: '#34A853' }}>₹{(selectedWaiterDetail.estimatedCommission + selectedWaiterDetail.serviceCharges).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Recent Orders Served by Waiter */}
                                    <div className="card" style={{ padding: 24 }}>
                                        <h4 style={{ fontSize: 14, fontWeight: 900, color: '#0F172A', marginBottom: 16, textTransform: 'uppercase', letterSpacing: '0.04em' }}>📋 Recent Orders Handled</h4>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 400, overflowY: 'auto', paddingRight: 4 }}>
                                            {[...selectedWaiterDetail.invoices]
                                                .sort((a, b) => {
                                                    const dateCompare = (b.date || '').localeCompare(a.date || '');
                                                    if (dateCompare !== 0) return dateCompare;
                                                    const timeCompare = (b.time || '00:00').localeCompare(a.time || '00:00');
                                                    if (timeCompare !== 0) return timeCompare;
                                                    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
                                                })
                                                .map((inv) => (
                                                    <div 
                                                        key={inv.id} 
                                                        style={{ 
                                                            display: 'flex', 
                                                            justifyContent: 'space-between', 
                                                            alignItems: 'center', 
                                                            padding: '12px 16px', 
                                                            borderRadius: 10, 
                                                            border: '1px solid #E2E8F0', 
                                                            background: '#F8FAFC' 
                                                        }}
                                                    >
                                                        <div>
                                                            <p style={{ fontSize: 13, fontWeight: 800, color: '#1A202C', margin: 0 }}>Invoice #{inv.invoiceNumber}</p>
                                                            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4 }}>
                                                                <span style={{ fontSize: 11, color: '#718096', fontWeight: 600 }}>{inv.date} {inv.time || ''}</span>
                                                                <span style={{ fontSize: 10, color: '#4B5563', background: '#E5E7EB', padding: '2px 6px', borderRadius: 4, fontWeight: 700 }}>
                                                                    {inv.partyName || 'Dining'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div style={{ textAlign: 'right' }}>
                                                            <p style={{ fontSize: 14, fontWeight: 900, color: '#1A202C', margin: 0 }}>₹{inv.grandTotal.toLocaleString('en-IN')}</p>
                                                            {inv.adjustmentAmount !== undefined && inv.adjustmentAmount > 0 && (
                                                                <span style={{ fontSize: 10, color: '#2F855A', fontWeight: 700 }}>+₹{inv.adjustmentAmount} tip</span>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <div className="card" style={{ padding: 40, textAlign: 'center', color: '#A0AEC0', fontWeight: 600 }}>
                                    Select a server from the leaderboard to view statistics and order history.
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
            {showConsolidatedModal && (
                <div className="modal-overlay" onClick={() => setShowConsolidatedModal(false)}>
                    <div className="modal-box" onClick={e => e.stopPropagation()} style={{ maxWidth: 800, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
                        <div style={{ padding: '18px 24px 14px', borderBottom: '1px solid #E1E4E8', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
                            <div>
                                <h3 style={{ fontWeight: 900, fontSize: 18, color: '#1A1A2E', margin: 0 }}>📊 Consolidated Financial Reports (All Outlets)</h3>
                                <p style={{ fontSize: 11, color: '#718096', margin: '2px 0 0' }}>Aggregated across all branches and head office</p>
                            </div>
                            <button onClick={() => setShowConsolidatedModal(false)} className="btn btn-ghost btn-icon"><X size={18} /></button>
                        </div>
                        <div style={{ overflowY: 'auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: 24 }}>
                            {/* Consolidated KPIs */}
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
                                {[
                                    { l: 'Consolidated Sales', v: `₹${consolidatedSales.toLocaleString('en-IN')}`, color: '#34A853' },
                                    { l: 'Consolidated Purchases', v: `₹${consolidatedPurchase.toLocaleString('en-IN')}`, color: '#4285F4' },
                                    { l: 'Consolidated Net Profit', v: `₹${consolidatedNetProfit.toLocaleString('en-IN')}`, color: consolidatedNetProfit >= 0 ? '#34A853' : '#EA4335' },
                                    { l: 'Consolidated Stock Value', v: `₹${consolidatedStockValue.toLocaleString('en-IN')}`, color: '#9333EA' }
                                ].map(k => (
                                    <div key={k.l} style={{ background: '#F8FAFC', padding: 12, borderRadius: 10, border: '1px solid #E2E8F0' }}>
                                        <div style={{ fontSize: 9, fontWeight: 700, color: '#A0AEC0', textTransform: 'uppercase', marginBottom: 4 }}>{k.l}</div>
                                        <div style={{ fontSize: 15, fontWeight: 900, color: k.color }}>{k.v}</div>
                                    </div>
                                ))}
                            </div>

                            {/* Consolidated P&L Section */}
                            <div style={{ background: 'white', border: '1px solid #E2E8F0', padding: 20, borderRadius: 12 }}>
                                <h4 style={{ color: '#1E40AF', fontSize: 13, fontWeight: 900, textTransform: 'uppercase', marginBottom: 12, borderBottom: '1px solid #F1F5F9', paddingBottom: 6 }}>Consolidated Profit & Loss</h4>
                                <FinancialRow label="Revenue (excluding GST)" amount={consolidatedPnlSales} />
                                <FinancialRow label="Less: Sale Returns" amount={consolidatedSalesReturns} isSub />
                                <FinancialRow label="Net Sales" amount={consolidatedPnlSales - consolidatedSalesReturns} isTotal />
                                <FinancialRow label="Opening Stock" amount={consolidatedOpeningStockValue} isSub />
                                <FinancialRow label="Add: Purchases (excluding GST)" amount={consolidatedPnlPurchase} isSub />
                                <FinancialRow label="Less: Purchase Returns" amount={consolidatedPurchaseReturns} isSub />
                                <FinancialRow label="Less: Closing Stock" amount={consolidatedStockValue} isSub />
                                <FinancialRow label="Cost of Goods Sold" amount={consolidatedCostOfGoodsSold} isSub />
                                <FinancialRow label="Less: Total Operating Expenses" amount={consolidatedExpenses} isSub />
                                <div style={{ height: 12 }} />
                                <div style={{ background: consolidatedNetProfit >= 0 ? '#F0FDF4' : '#FEF2F2', padding: '10px 14px', borderRadius: 8, display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: 14, color: consolidatedNetProfit >= 0 ? '#15803D' : '#B91C1C', border: `1px solid ${consolidatedNetProfit >= 0 ? '#BBF7D0' : '#FCA5A5'}` }}>
                                    <span>CONSOLIDATED NET PROFIT</span>
                                    <span>₹{consolidatedNetProfit.toLocaleString('en-IN')}</span>
                                </div>
                            </div>

                            {/* Consolidated Balance Sheet Snapshot */}
                            <div style={{ background: 'white', border: '1px solid #E2E8F0', padding: 20, borderRadius: 12 }}>
                                <h4 style={{ color: '#1E40AF', fontSize: 13, fontWeight: 900, textTransform: 'uppercase', marginBottom: 12, borderBottom: '1px solid #F1F5F9', paddingBottom: 6 }}>Consolidated Balance Sheet Snapshot</h4>
                                <p style={{ fontSize: 11, color: '#A16207', margin: '0 0 12px' }}>Cash/bank balances and opening capital are not tracked; displayed totals are incomplete.</p>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                                    <div>
                                        <div style={{ fontSize: 11, fontWeight: 800, color: '#4A5568', textTransform: 'uppercase', marginBottom: 6 }}>Assets</div>
                                        <div style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #F1F5F9', padding: '4px 0' }}>
                                            <span>Cash & Bank</span>
                                            <span>Not tracked</span>
                                        </div>
                                        <div style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #F1F5F9', padding: '4px 0' }}>
                                            <span>Closing Stock</span>
                                            <span>₹{consolidatedStockValue.toLocaleString('en-IN')}</span>
                                        </div>
                                    </div>
                                    <div>
                                        <div style={{ fontSize: 11, fontWeight: 800, color: '#4A5568', textTransform: 'uppercase', marginBottom: 6 }}>Liabilities & Equity</div>
                                        <div style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #F1F5F9', padding: '4px 0' }}>
                                            <span>Known equity (opening capital excluded)</span>
                                            <span>₹{consolidatedNetProfit.toLocaleString('en-IN')}</span>
                                        </div>
                                        <div style={{ fontSize: 12, display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #F1F5F9', padding: '4px 0' }}>
                                            <span>GST Liability</span>
                                            <span>₹{Math.max(0, consolidatedGstLiability).toLocaleString('en-IN')}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div style={{ padding: '14px 24px', borderTop: '1px solid #E1E4E8', display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
                            <button onClick={() => setShowConsolidatedModal(false)} className="btn btn-outline">Close</button>
                        </div>
                    </div>
                </div>
            )}
            <style>{`
                .reports-grid { grid-template-columns: 1fr !important; }
                @media (min-width: 768px) { .reports-grid { grid-template-columns: 1fr 1fr !important; } }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateX(-50%) translateY(4px); }
                    to { opacity: 1; transform: translateX(-50%) translateY(0); }
                }
                @keyframes slideDown {
                    from { opacity: 0; transform: translateY(-8px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>
        </>
    );
}
