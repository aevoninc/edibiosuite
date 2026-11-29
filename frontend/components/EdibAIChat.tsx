'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useStore, useActiveCompany, useCompanyData } from '@/lib/store';
import {
    ChatMessage,
    getStoredGeminiKey,
    setStoredGeminiKey,
    buildStoreContext,
    sendEdibAiMessage
} from '@/lib/edibai';
import {
    Send, X, Key, RefreshCw, Copy, Check,
    Trash2, ExternalLink, Eye, EyeOff, ShieldCheck,
    BarChart3, FileSpreadsheet, Presentation, ChevronRight, ChevronLeft, Download, PieChart
} from 'lucide-react';
import toast from 'react-hot-toast';
import { authenticatedFetch } from '@/lib/api-client';

// Eddie Iridescent Animated Avatar (Pinterest Reference: https://pin.it/4Yl58WFhw)
export function EddieAvatar({ size = 36, className = '', style }: { size?: number; className?: string; style?: React.CSSProperties }) {
    return (
        <div
            className={`eddie-avatar-container ${className}`}
            style={{
                width: size,
                height: size,
                borderRadius: '50%',
                overflow: 'hidden',
                position: 'relative',
                background: 'linear-gradient(135deg, #4285F4 0%, #34A853 35%, #FBBC04 70%, #EA4335 100%)',
                boxShadow: '0 2px 10px rgba(66, 133, 244, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                ...style,
            }}
        >
            <img
                src="https://i.pinimg.com/736x/e2/74/46/e2744666c4a7277c4f743d26ab640a85.jpg"
                alt="Eddie AI"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            {/* Animated iridescent shimmer overlay */}
            <div style={{
                position: 'absolute',
                inset: 0,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.35), transparent 65%)',
                pointerEvents: 'none',
            }} className="eddie-shimmer-pulse" />
        </div>
    );
}

export default function EdibAIChat() {
    const { user } = useStore();
    const company = useActiveCompany();
    const products = useCompanyData('products') as any[] || [];
    const invoices = useCompanyData('invoices') as any[] || [];
    const parties = useCompanyData('parties') as any[] || [];
    const expenses = useCompanyData('expenses') as any[] || [];

    const [isOpen, setIsOpen] = useState(false);
    const [apiKey, setApiKey] = useState('');
    const [showKeyModal, setShowKeyModal] = useState(false);
    const [showKeyText, setShowKeyText] = useState(false);
    const [inputKey, setInputKey] = useState('');
    const [inputMessage, setInputMessage] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [activeSlideIndex, setActiveSlideIndex] = useState<{ [msgId: string]: number }>({});
    const [userLocation, setUserLocation] = useState<{ lat?: number; lng?: number; locationName?: string } | undefined>(undefined);

    // Start completely silent / empty when opened! No automatic welcome message or PPT.
    const [messages, setMessages] = useState<ChatMessage[]>([]);

    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const storedKey = getStoredGeminiKey();
        if (storedKey) {
            setApiKey(storedKey);
            setShowKeyModal(false);
        }

        // Fetch live GPS location if allowed by browser
        if (typeof window !== 'undefined' && navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    const city = company?.city || 'Madurai';
                    const state = company?.state || 'Tamil Nadu';
                    setUserLocation({
                        lat: pos.coords.latitude,
                        lng: pos.coords.longitude,
                        locationName: `${city}, ${state}, India (Coordinates: ${pos.coords.latitude.toFixed(4)}° N, ${pos.coords.longitude.toFixed(4)}° E)`
                    });
                },
                () => {
                    setUserLocation({
                        locationName: `${company?.city || 'Madurai'}, Tamil Nadu, India`
                    });
                }
            );
        }

        const handleOpenChat = () => {
            setIsOpen(true);
            const currentKey = getStoredGeminiKey();
            if (!currentKey) {
                setShowKeyModal(true);
            } else {
                setShowKeyModal(false);
            }
        };
        window.addEventListener('open-edibai-chat', handleOpenChat);
        return () => window.removeEventListener('open-edibai-chat', handleOpenChat);
    }, [company]);

    useEffect(() => {
        if (isOpen && messages.length > 0) {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages, isOpen, isLoading]);

    const storeContext = useMemo(() => {
        return buildStoreContext(company, products, invoices, parties, expenses, userLocation);
    }, [company, products, invoices, parties, expenses, userLocation]);

    // Live Metrics for Inline Charts
    const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
    const todayInvoices = useMemo(() => invoices.filter(i => i.date === todayStr && i.invoiceType === 'sale'), [invoices, todayStr]);
    const todaySales = useMemo(() => todayInvoices.reduce((sum, inv) => sum + (inv.grandTotal || 0), 0), [todayInvoices]);
    const todayCollected = useMemo(() => todayInvoices.reduce((sum, inv) => sum + (inv.amountPaid || 0), 0), [todayInvoices]);
    const todayPending = useMemo(() => todayInvoices.reduce((sum, inv) => sum + (inv.balanceDue || 0), 0), [todayInvoices]);
    const totalReceivable = useMemo(() => parties.filter(p => p.balance > 0).reduce((a, b) => a + b.balance, 0), [parties]);
    const lowStockCount = useMemo(() => products.filter(p => p.stockQty <= (p.lowStockAlertQty || 5)).length, [products]);

    const handleSaveApiKey = (e: React.FormEvent) => {
        e.preventDefault();
        if (!inputKey.trim()) {
            toast.error('Please paste your Gemini API key');
            return;
        }
        const cleanKey = inputKey.trim();
        setStoredGeminiKey(cleanKey);
        setApiKey(cleanKey);
        setInputKey('');
        setShowKeyModal(false);
        toast.success('Gemini API key saved securely!');
    };

    const handleDownloadPPT = async () => {
        const toastId = toast.loading('Generating PowerPoint Executive Report...');
        try {
            const response = await authenticatedFetch('/api/generate-ppt', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    company: { id: company?.id, name: company?.name },
                    products: products.map(product => ({
                        stockQty: product.stockQty,
                        purchasePrice: product.purchasePrice,
                        lowStockAlertQty: product.lowStockAlertQty,
                    })),
                    invoices: invoices.map(invoice => ({
                        date: invoice.date,
                        grandTotal: invoice.grandTotal,
                    })),
                    parties: parties.map(party => ({ balance: party.balance })),
                    expenses: expenses.map(expense => ({
                        date: expense.date,
                        amount: expense.amount,
                        category: expense.category,
                    })),
                }),
            });

            if (!response.ok) {
                let message = 'Failed to generate PowerPoint report.';
                try {
                    const errorBody: unknown = await response.json();
                    if (
                        typeof errorBody === 'object' &&
                        errorBody !== null &&
                        'error' in errorBody &&
                        typeof errorBody.error === 'string'
                    ) {
                        message = errorBody.error;
                    }
                } catch {
                    // Keep the user-facing fallback for non-JSON error responses.
                }
                throw new Error(message);
            }

            const blob = await response.blob();
            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const disposition = response.headers.get('content-disposition') || '';
            const filename = disposition.match(/filename="([a-zA-Z0-9._-]+)"/)?.[1]
                || 'Edibio_Executive_Report.pptx';
            link.href = objectUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
            toast.success('PowerPoint Executive Report downloaded!', { id: toastId });
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to generate PowerPoint report', { id: toastId });
        }
    };

    // Only match explicit user requests for PPT/PowerPoint/slides
    const isPptRequest = (text: string) => {
        const lower = text.toLowerCase();
        return (
            lower.includes('generate ppt') ||
            lower.includes('download ppt') ||
            lower.includes('powerpoint report') ||
            lower.includes('make a ppt') ||
            lower.includes('create slides') ||
            lower.includes('generate slides') ||
            (lower.includes('ppt') && lower.includes('generate')) ||
            (lower.includes('slide') && (lower.includes('make') || lower.includes('create') || lower.includes('generate')))
        );
    };

    const handleSend = async (customText?: string) => {
        const textToSend = customText || inputMessage;
        if (!textToSend || !textToSend.trim()) return;

        const currentKey = apiKey || getStoredGeminiKey();
        if (!currentKey) {
            setShowKeyModal(true);
            toast('Please paste your Gemini API key to activate Eddie AI', { icon: '🔑' });
            return;
        }

        const userMsgId = 'usr_' + Date.now();
        const newMsg: ChatMessage = {
            id: userMsgId,
            sender: 'user',
            text: textToSend.trim(),
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        const updatedMessages = [...messages, newMsg];
        setMessages(updatedMessages);
        if (!customText) setInputMessage('');
        setIsLoading(true);

        try {
            const aiText = await sendEdibAiMessage({
                apiKey: currentKey,
                history: updatedMessages.map(m => ({ sender: m.sender, text: m.text })),
                userMessage: textToSend.trim(),
                storeContext,
            });

            // Only mark as PPT report if the USER's message explicitly asked for PPT
            const userAskedForPpt = isPptRequest(textToSend.trim());
            const aiMsg: ChatMessage = {
                id: 'ai_' + Date.now(),
                sender: 'ai',
                text: aiText,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                isPptReport: userAskedForPpt,
            };
            setMessages(prev => [...prev, aiMsg]);
        } catch (err: any) {
            const errMsg = err?.message || 'Failed to get response from Gemini API';
            toast.error(errMsg);

            const errAiMsg: ChatMessage = {
                id: 'err_' + Date.now(),
                sender: 'ai',
                text: `⚠️ **Error:** ${errMsg}\n\nPlease check your Gemini API key or internet connection.`,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            };
            setMessages(prev => [...prev, errAiMsg]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleCopy = (id: string, text: string) => {
        navigator.clipboard.writeText(text);
        setCopiedId(id);
        toast.success('Copied to clipboard');
        setTimeout(() => setCopiedId(null), 2000);
    };

    const handleClearChat = () => {
        setMessages([]);
        toast('Chat cleared', { icon: '🧹' });
    };

    const renderFormattedText = (text: string) => {
        const lines = text.split('\n');
        return lines.map((line, idx) => {
            const parts = line.split(/(\*\*.*?\*\*)/g);
            const formattedLine = parts.map((part, pIdx) => {
                if (part.startsWith('**') && part.endsWith('**')) {
                    return <strong key={pIdx} style={{ fontWeight: 800, color: '#0F172A' }}>{part.slice(2, -2)}</strong>;
                }
                return part;
            });

            return (
                <span key={idx} style={{ display: 'block', minHeight: line.trim() ? 'auto' : '8px', marginBottom: 2 }}>
                    {formattedLine}
                </span>
            );
        });
    };

    // Render In-Chat Interactive PPT & Charts Card ONLY when explicitly asked
    const renderInChatPptCard = (msgId: string) => {
        const currentSlide = activeSlideIndex[msgId] || 0;

        const maxVal = Math.max(todaySales, todayCollected, todayPending, 1);
        const collectedPct = Math.min(100, Math.round((todayCollected / maxVal) * 100));
        const pendingPct = Math.min(100, Math.round((todayPending / maxVal) * 100));
        const salesPct = 100;

        return (
            <div style={{
                marginTop: 12,
                background: 'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)',
                borderRadius: 16,
                padding: 16,
                color: 'white',
                boxShadow: '0 8px 24px rgba(15,23,42,0.25)',
                border: '1px solid rgba(66, 133, 244, 0.3)',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Presentation size={18} color="#4285F4" />
                        <span style={{ fontSize: 13, fontWeight: 900, color: '#F8FAFC' }}>
                            Interactive Slide {currentSlide + 1} of 3
                        </span>
                    </div>
                    <div style={{ display: 'flex', gap: 4 }}>
                        <button
                            onClick={() => setActiveSlideIndex(prev => ({ ...prev, [msgId]: Math.max(0, currentSlide - 1) }))}
                            disabled={currentSlide === 0}
                            style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 6, color: 'white', padding: '3px 6px', cursor: currentSlide === 0 ? 'default' : 'pointer', opacity: currentSlide === 0 ? 0.4 : 1 }}
                        >
                            <ChevronLeft size={14} />
                        </button>
                        <button
                            onClick={() => setActiveSlideIndex(prev => ({ ...prev, [msgId]: Math.min(2, currentSlide + 1) }))}
                            disabled={currentSlide === 2}
                            style={{ background: 'rgba(255,255,255,0.1)', border: 'none', borderRadius: 6, color: 'white', padding: '3px 6px', cursor: currentSlide === 2 ? 'default' : 'pointer', opacity: currentSlide === 2 ? 0.4 : 1 }}
                        >
                            <ChevronRight size={14} />
                        </button>
                    </div>
                </div>

                {/* Slide 1: Sales & Collection Bar Chart */}
                {currentSlide === 0 && (
                    <div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: '#93C5FD', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <BarChart3 size={15} /> 📊 Executive Sales & Revenue Breakdown
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                                    <span style={{ color: '#E2E8F0' }}>Total Revenue</span>
                                    <span style={{ fontWeight: 800, color: '#60A5FA' }}>₹{todaySales.toLocaleString('en-IN')}</span>
                                </div>
                                <div style={{ height: 8, background: 'rgba(255,255,255,0.1)', borderRadius: 99, overflow: 'hidden' }}>
                                    <div style={{ height: '100%', width: `${salesPct}%`, background: 'linear-gradient(90deg, #4285F4, #60A5FA)', borderRadius: 99 }} />
                                </div>
                            </div>
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                                    <span style={{ color: '#E2E8F0' }}>Cash/UPI Collected</span>
                                    <span style={{ fontWeight: 800, color: '#34A853' }}>₹{todayCollected.toLocaleString('en-IN')}</span>
                                </div>
                                <div style={{ height: 8, background: 'rgba(255,255,255,0.1)', borderRadius: 99, overflow: 'hidden' }}>
                                    <div style={{ height: '100%', width: `${collectedPct}%`, background: 'linear-gradient(90deg, #34A853, #4ADE80)', borderRadius: 99 }} />
                                </div>
                            </div>
                            <div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                                    <span style={{ color: '#E2E8F0' }}>Credit / Pending</span>
                                    <span style={{ fontWeight: 800, color: '#EA4335' }}>₹{todayPending.toLocaleString('en-IN')}</span>
                                </div>
                                <div style={{ height: 8, background: 'rgba(255,255,255,0.1)', borderRadius: 99, overflow: 'hidden' }}>
                                    <div style={{ height: '100%', width: `${pendingPct}%`, background: 'linear-gradient(90deg, #EA4335, #F87171)', borderRadius: 99 }} />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Slide 2: Inventory & Stock Health */}
                {currentSlide === 1 && (
                    <div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: '#FDE047', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <FileSpreadsheet size={15} /> 📦 Inventory & Catalog Snapshot
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11 }}>
                            <div style={{ background: 'rgba(255,255,255,0.06)', padding: 8, borderRadius: 8 }}>
                                <span style={{ color: '#94A3B8', display: 'block', fontSize: 10 }}>Total Products</span>
                                <strong style={{ fontSize: 14, color: 'white' }}>{products.length} Items</strong>
                            </div>
                            <div style={{ background: 'rgba(255,255,255,0.06)', padding: 8, borderRadius: 8 }}>
                                <span style={{ color: '#94A3B8', display: 'block', fontSize: 10 }}>Low Stock Alerts</span>
                                <strong style={{ fontSize: 14, color: lowStockCount > 0 ? '#FBBC04' : '#34A853' }}>{lowStockCount} Items</strong>
                            </div>
                        </div>
                    </div>
                )}

                {/* Slide 3: Growth Action Plan */}
                {currentSlide === 2 && (
                    <div>
                        <div style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80', marginBottom: 8 }}>
                            📈 Growth Action Plan & Financial Ledger
                        </div>
                        <p style={{ fontSize: 11, color: '#CBD5E1', lineHeight: 1.4, margin: 0 }}>
                            Total customer receivables stand at <strong>₹{totalReceivable.toLocaleString('en-IN')}</strong>. Follow up on top pending accounts to boost working capital.
                        </p>
                    </div>
                )}

                {/* Direct Download PPT Button */}
                <button
                    onClick={handleDownloadPPT}
                    style={{
                        marginTop: 12,
                        width: '100%',
                        background: 'linear-gradient(135deg, #4285F4 0%, #34A853 100%)',
                        color: 'white',
                        border: 'none',
                        borderRadius: 10,
                        padding: '8px 14px',
                        fontSize: 11.5,
                        fontWeight: 900,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        boxShadow: '0 4px 12px rgba(66, 133, 244, 0.35)',
                    }}
                >
                    <Download size={14} /> Download Full PowerPoint File (.pptx)
                </button>
            </div>
        );
    };

    return (
        <>
            {/* FLOATING TRIGGER BUTTON (Square with Rounded Radius 20 & Centered Eddie Animated Avatar) */}
            {!isOpen && (
                <button
                    onClick={() => {
                        const currentKey = getStoredGeminiKey();
                        setIsOpen(true);
                        if (!currentKey) {
                            setShowKeyModal(true);
                        } else {
                            setShowKeyModal(false);
                        }
                    }}
                    style={{
                        position: 'fixed',
                        bottom: 24,
                        right: 24,
                        zIndex: 9990,
                        width: 64,
                        height: 64,
                        borderRadius: 20, // Square with rounded corner radius 20!
                        background: 'rgba(255, 255, 255, 0.95)',
                        backdropFilter: 'blur(10px)',
                        color: '#0F172A',
                        border: '1.5px solid rgba(66, 133, 244, 0.35)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center', // Centered alignment!
                        boxShadow: '0 12px 35px rgba(15, 23, 42, 0.15), 0 0 25px rgba(66, 133, 244, 0.35)',
                        cursor: 'pointer',
                        transition: 'all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
                    }}
                    className="edibai-floating-btn"
                    title="Eddie - Edibio AI Assistant"
                >
                    <EddieAvatar size={42} />
                </button>
            )}

            {/* CHAT DRAWER WIDGET (ENLARGED MODAL & MOBILE RESPONSIVE LAYOUT) */}
            {isOpen && (
                <div style={{
                    position: 'fixed',
                    bottom: 20,
                    right: 20,
                    width: 540, // Bigger card size on desktop!
                    maxWidth: 'calc(100vw - 24px)',
                    height: 720, // Bigger height on desktop!
                    maxHeight: 'calc(100vh - 36px)',
                    zIndex: 9999,
                    background: 'white',
                    borderRadius: 24,
                    boxShadow: '0 25px 65px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(0,0,0,0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                }} className="edibai-chat-modal">

                    {/* Standard Edibio Navy Header */}
                    <div style={{
                        background: '#0F172A',
                        color: 'white',
                        padding: '14px 18px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <EddieAvatar size={38} />
                            <div>
                                <h3 style={{ fontSize: 15, fontWeight: 900, color: 'white', margin: 0, lineHeight: 1.2 }}>
                                    Eddie - Edibio AI Assistant
                                </h3>
                                <p style={{ fontSize: 11, color: '#94A3B8', margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#34A853', boxShadow: '0 0 6px #34A853' }} />
                                    {company?.name || 'Active Store'} · Online
                                </p>
                            </div>
                        </div>

                        {/* Right side header action buttons cleanly styled & aligned */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
                            <button
                                onClick={handleClearChat}
                                style={{
                                    background: 'rgba(255, 255, 255, 0.08)',
                                    border: '1px solid rgba(255, 255, 255, 0.12)',
                                    borderRadius: 8,
                                    width: 32,
                                    height: 32,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#CBD5E1',
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease',
                                }}
                                className="header-action-btn"
                                title="Clear Conversation"
                            >
                                <Trash2 size={15} />
                            </button>
                            <button
                                onClick={() => setIsOpen(false)}
                                style={{
                                    background: 'rgba(255, 255, 255, 0.08)',
                                    border: '1px solid rgba(255, 255, 255, 0.12)',
                                    borderRadius: 8,
                                    width: 32,
                                    height: 32,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#CBD5E1',
                                    cursor: 'pointer',
                                    transition: 'all 0.15s ease',
                                }}
                                className="header-action-btn"
                                title="Close Eddie AI"
                            >
                                <X size={16} />
                            </button>
                        </div>
                    </div>

                    {/* COLOURED LINES APPEAR AT BOTTOM OF HEADER UI */}
                    <div style={{ height: 4, background: 'linear-gradient(90deg, #4285F4 25%, #34A853 25% 50%, #FBBC04 50% 75%, #EA4335 75%)' }} />

                    {/* Show Key Warning Banner ONLY IF API Key is completely missing */}
                    {!apiKey && !getStoredGeminiKey() && (
                        <div style={{
                            background: '#FFFBEB', borderBottom: '1px solid #FCD34D', padding: '10px 16px',
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10
                        }}>
                            <div style={{ fontSize: 12, color: '#92400E', fontWeight: 600 }}>
                                🔑 Paste your free <strong>Gemini API key</strong> to activate Eddie AI.
                            </div>
                            <button
                                onClick={() => setShowKeyModal(true)}
                                style={{ background: '#D97706', color: 'white', border: 'none', padding: '4px 10px', borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}
                            >
                                Paste Key
                            </button>
                        </div>
                    )}

                    {/* Chat Messages Body */}
                    <div style={{
                        flex: 1,
                        padding: '18px',
                        overflowY: 'auto',
                        background: '#efeae2',
                        backgroundImage: 'radial-gradient(#d5ceb8 1px, transparent 1px)',
                        backgroundSize: '16px 16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 14,
                    }} className="whatsapp-chat-body">
                        {/* CLEAN SILENT INITIAL OPEN STATE */}
                        {messages.length === 0 && (
                            <div style={{
                                flex: 1,
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                textAlign: 'center',
                                padding: '30px 20px',
                                color: '#64748B'
                            }}>
                                <EddieAvatar size={54} />
                                <h4 style={{ fontSize: 16, fontWeight: 900, color: '#0F172A', marginTop: 14, marginBottom: 6 }}>
                                    Eddie - Edibio AI Assistant
                                </h4>
                                <p style={{ fontSize: 12.5, color: '#64748B', maxWidth: 280, margin: 0, lineHeight: 1.5 }}>
                                    Ask me anything about your sales today, inventory, customer dues, or click the analytics button below!
                                </p>
                            </div>
                        )}

                        {messages.map(msg => {
                            const isUser = msg.sender === 'user';
                            // Only show PPT slide UI when explicitly flagged — never based on AI response text
                            const showPpt = !isUser && msg.isPptReport === true;

                            return (
                                <div
                                    key={msg.id}
                                    style={{
                                        alignSelf: isUser ? 'flex-end' : 'flex-start',
                                        maxWidth: '90%',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: 2,
                                    }}
                                >
                                    <div style={{
                                        background: isUser ? '#dcf8c6' : '#ffffff',
                                        color: '#111b21',
                                        padding: '14px 18px',
                                        borderRadius: isUser ? '20px 20px 4px 20px' : '20px 20px 20px 4px',
                                        boxShadow: '0 2px 6px rgba(11,20,26,0.1)',
                                        fontSize: 14,
                                        lineHeight: 1.6,
                                        position: 'relative',
                                        border: isUser ? 'none' : '1px solid #E2E8F0',
                                    }}>
                                        {!isUser && (
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, borderBottom: '1px solid #F1F5F9', paddingBottom: 6 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <EddieAvatar size={20} />
                                                    <span style={{ fontSize: 12.5, fontWeight: 900, color: '#0F172A' }}>
                                                        Eddie - Edibio AI Assistant
                                                    </span>
                                                </div>
                                                <button
                                                    onClick={() => handleCopy(msg.id, msg.text)}
                                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94A3B8', padding: 2 }}
                                                    title="Copy Message"
                                                >
                                                    {copiedId === msg.id ? <Check size={14} color="#10B981" /> : <Copy size={14} />}
                                                </button>
                                            </div>
                                        )}

                                        {renderFormattedText(msg.text)}

                                        {/* IN-CHAT PPT & CHARTS CARD GENERATION (ONLY ON EXPLICIT REQUEST) */}
                                        {showPpt && renderInChatPptCard(msg.id)}

                                        <div style={{
                                            textAlign: 'right',
                                            fontSize: 10,
                                            color: '#667781',
                                            marginTop: 6,
                                            fontWeight: 600
                                        }}>
                                            {msg.timestamp}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}

                        {/* Animated Typing Indicator for Message Loading */}
                        {isLoading && (
                            <div style={{
                                alignSelf: 'flex-start',
                                background: '#ffffff',
                                borderRadius: '20px 20px 20px 4px',
                                padding: '12px 18px',
                                boxShadow: '0 2px 6px rgba(11,20,26,0.1)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 10,
                                border: '1px solid #E2E8F0'
                            }}>
                                <EddieAvatar size={20} className="edibai-sparkle-spin" />
                                <span style={{ fontSize: 13, color: '#475569', fontWeight: 700 }}>Eddie is analyzing store data</span>
                                <div className="typing-wave">
                                    <span className="dot" />
                                    <span className="dot" />
                                    <span className="dot" />
                                </div>
                            </div>
                        )}

                        <div ref={messagesEndRef} />
                    </div>

                    {/* Quick Action Suggestion Pills */}
                    <div style={{
                        background: '#f0f2f5', borderTop: '1px solid #e9edef', padding: '10px 14px',
                        display: 'flex', gap: 8, overflowX: 'auto', WebkitOverflowScrolling: 'touch'
                    }} className="suggestion-pills">
                        {[
                            '📊 Sales Analytics',
                            '⚠️ Low Stock Alert',
                            '💰 Customer Balances',
                            '📈 Growth Strategy',
                            '📊 Generate Sales PPT'
                        ].map(pill => (
                            <button
                                key={pill}
                                onClick={() => {
                                    handleSend(pill);
                                }}
                                style={{
                                    background: pill.includes('PPT') ? '#EFF6FF' : 'white',
                                    border: pill.includes('PPT') ? '1px solid #BFDBFE' : '1px solid #d1d7db',
                                    borderRadius: 99,
                                    padding: '6px 14px', fontSize: 12, fontWeight: 700,
                                    color: pill.includes('PPT') ? '#2563EB' : '#111b21',
                                    whiteSpace: 'nowrap', cursor: 'pointer', flexShrink: 0,
                                    display: 'inline-flex', alignItems: 'center', gap: 4
                                }}
                            >
                                {pill}
                            </button>
                        ))}
                    </div>

                    {/* Chat Input Box with Dedicated Analytics Icon Button */}
                    <div style={{
                        background: '#f0f2f5', padding: '12px 14px', borderTop: '1px solid #d1d7db',
                        display: 'flex', alignItems: 'center', gap: 8
                    }}>
                        {/* Dedicated Analytics Icon Button */}
                        <button
                            onClick={() => handleSend('📊 Analyze store performance & sales analytics')}
                            style={{
                                width: 42,
                                height: 42,
                                borderRadius: 14,
                                background: '#EFF6FF',
                                border: '1.5px solid #BFDBFE',
                                color: '#2563EB',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                transition: 'all 0.2s ease',
                                flexShrink: 0,
                            }}
                            title="Check Analytics & Discuss with Eddie AI"
                            className="analytics-quick-btn"
                        >
                            <BarChart3 size={19} />
                        </button>

                        <input
                            type="text"
                            placeholder="Ask Eddie anything..."
                            value={inputMessage}
                            onChange={(e) => setInputMessage(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSend();
                                }
                            }}
                            style={{
                                flex: 1, background: 'white', border: '1px solid #e9edef',
                                borderRadius: 22, padding: '12px 18px', fontSize: 14,
                                color: '#111b21', outline: 'none'
                            }}
                        />

                        <button
                            onClick={() => handleSend()}
                            disabled={isLoading || !inputMessage.trim()}
                            style={{
                                width: 42, height: 42, borderRadius: '50%',
                                background: inputMessage.trim() ? '#4285F4' : '#94A3B8',
                                border: 'none', color: 'white', display: 'flex',
                                alignItems: 'center', justifyContent: 'center',
                                cursor: inputMessage.trim() ? 'pointer' : 'default',
                                transition: 'background 0.15s', flexShrink: 0
                            }}
                        >
                            <Send size={18} />
                        </button>
                    </div>
                </div>
            )}

            {/* Secure API Key Modal Drawer */}
            {showKeyModal && (
                <div style={{
                    position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.5)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16
                }} onClick={() => setShowKeyModal(false)}>
                    <div style={{
                        background: 'white', borderRadius: 20, maxWidth: 420, width: '100%',
                        padding: 24, boxShadow: '0 20px 50px rgba(0,0,0,0.2)'
                    }} onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div style={{ width: 36, height: 36, borderRadius: 10, background: '#E0F2FE', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <ShieldCheck size={20} color="#0284C7" />
                                </div>
                                <div>
                                    <h3 style={{ fontSize: 16, fontWeight: 900, color: '#1E293B', margin: 0 }}>
                                        Gemini API Key Security
                                    </h3>
                                    <p style={{ fontSize: 11, color: '#64748B', margin: 0 }}>Stored locally in browser</p>
                                </div>
                            </div>
                            <button onClick={() => setShowKeyModal(false)} style={{ background: '#F1F5F9', border: 'none', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <X size={14} color="#64748B" />
                            </button>
                        </div>

                        <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.5, marginBottom: 16 }}>
                            Paste your free Google Gemini API key to activate <strong>Eddie - Edibio AI Assistant</strong>.
                        </p>

                        <form onSubmit={handleSaveApiKey}>
                            <div style={{ position: 'relative', marginBottom: 16 }}>
                                <input
                                    type={showKeyText ? 'text' : 'password'}
                                    placeholder="Paste your key"
                                    value={inputKey}
                                    onChange={(e) => setInputKey(e.target.value)}
                                    style={{
                                        width: '100%', padding: '12px 42px 12px 14px', borderRadius: 12,
                                        border: '1.5px solid #CBD5E1', fontSize: 13, outline: 'none',
                                        fontFamily: showKeyText ? 'monospace' : 'inherit'
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowKeyText(v => !v)}
                                    style={{
                                        position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
                                        background: 'none', border: 'none', cursor: 'pointer', color: '#64748B'
                                    }}
                                    title={showKeyText ? 'Hide API key' : 'Show API key'}
                                >
                                    {showKeyText ? <EyeOff size={16} /> : <Eye size={16} />}
                                </button>
                            </div>

                            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', alignItems: 'center' }}>
                                <a
                                    href="https://aistudio.google.com/app/apikey"
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{
                                        display: 'inline-flex', alignItems: 'center', gap: 6,
                                        fontSize: 12, color: '#2563EB', fontWeight: 700, textDecoration: 'none',
                                        marginRight: 'auto'
                                    }}
                                >
                                    Get Free Gemini Key <ExternalLink size={12} />
                                </a>
                                <button
                                    type="submit"
                                    style={{
                                        background: 'linear-gradient(135deg, #10B981, #059669)', color: 'white', border: 'none',
                                        padding: '10px 20px', borderRadius: 12, fontWeight: 800,
                                        fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 12px rgba(16,185,129,0.3)'
                                    }}
                                >
                                    Save & Activate
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            <style>{`
                .whatsapp-chat-body::-webkit-scrollbar {
                    width: 5px;
                }
                .whatsapp-chat-body::-webkit-scrollbar-thumb {
                    background: #CBD5E1;
                    border-radius: 4px;
                }
                .suggestion-pills::-webkit-scrollbar {
                    display: none;
                }
                .header-action-btn:hover {
                    background: rgba(255, 255, 255, 0.2) !important;
                    color: #FFFFFF !important;
                    border-color: rgba(255, 255, 255, 0.3) !important;
                }
                .analytics-quick-btn:hover {
                    background: #DBEAFE !important;
                    transform: scale(1.04);
                }
                .eddie-avatar-container {
                    animation: orbPulse 3s ease-in-out infinite alternate;
                }
                @keyframes orbPulse {
                    0% { transform: scale(1); filter: drop-shadow(0 0 4px rgba(66,133,244,0.4)); }
                    100% { transform: scale(1.05); filter: drop-shadow(0 0 8px rgba(52,168,83,0.5)); }
                }
                .edibai-floating-btn:hover {
                    transform: translateY(-3px) scale(1.05);
                    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.6), 0 0 25px rgba(66, 133, 244, 0.4) !important;
                }
                .edibai-sparkle-spin {
                    animation: sparklePulse 3s infinite ease-in-out;
                }
                @keyframes sparklePulse {
                    0%, 100% { transform: scale(1) rotate(0deg); opacity: 1; }
                    50% { transform: scale(1.12) rotate(10deg); opacity: 0.9; }
                }
                .typing-wave {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                }
                .typing-wave .dot {
                    width: 5px;
                    height: 5px;
                    background: #3B82F6;
                    border-radius: 50%;
                    animation: waveDot 1.4s infinite ease-in-out;
                }
                .typing-wave .dot:nth-child(1) { animation-delay: 0s; }
                .typing-wave .dot:nth-child(2) { animation-delay: 0.2s; }
                .typing-wave .dot:nth-child(3) { animation-delay: 0.4s; }
                @keyframes waveDot {
                    0%, 60%, 100% { transform: translateY(0); opacity: 0.4; }
                    30% { transform: translateY(-5px); opacity: 1; }
                }
                @media (max-width: 640px) {
                    .edibai-chat-modal {
                        bottom: 0 !important;
                        right: 0 !important;
                        width: 100vw !important;
                        max-width: 100vw !important;
                        height: 100dvh !important;
                        max-height: 100dvh !important;
                        border-radius: 0 !important;
                    }
                    .edibai-floating-btn {
                        bottom: 16px !important;
                        right: 16px !important;
                        width: 54px !important;
                        height: 54px !important;
                    }
                }
            `}</style>
        </>
    );
}
