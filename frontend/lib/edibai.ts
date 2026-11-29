'use client';
import { GoogleGenerativeAI } from '@google/generative-ai';

export interface ChatMessage {
    id: string;
    sender: 'user' | 'ai';
    text: string;
    timestamp: string;
    isPptReport?: boolean;
}

export function getStoredGeminiKey(): string {
    if (typeof window === 'undefined') return '';
    const localKey = localStorage.getItem('edibai_gemini_api_key');
    if (localKey && localKey.trim()) return localKey.trim();
    try {
        const { useStore } = require('./store');
        const storeKey = useStore.getState().aiApiKey;
        if (storeKey && storeKey.trim()) return storeKey.trim();
    } catch (e) { }
    return process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
}

export function setStoredGeminiKey(key: string): void {
    if (typeof window !== 'undefined') {
        const cleanKey = key.trim();
        localStorage.setItem('edibai_gemini_api_key', cleanKey);
        try {
            const { useStore } = require('./store');
            useStore.getState().setAiApiKey(cleanKey);
        } catch (e) { }
    }
}

export function buildStoreContext(
    company: any,
    products: any[] = [],
    invoices: any[] = [],
    parties: any[] = [],
    expenses: any[] = [],
    userLocation?: { lat?: number; lng?: number; locationName?: string }
): string {
    if (!company) return 'No store data currently selected.';

    const todayStr = new Date().toISOString().slice(0, 10);
    const DRAFT_TYPES = ['estimate', 'proforma', 'delivery_challan'];

    const todayInvoices = invoices.filter(inv => inv.date === todayStr && inv.invoiceType === 'sale' && !DRAFT_TYPES.includes(inv.invoiceType));
    const todaySales = todayInvoices.reduce((sum, inv) => sum + (inv.grandTotal || 0), 0);
    const todayCollected = todayInvoices.reduce((sum, inv) => sum + (inv.amountPaid || 0), 0);
    const todayPending = todayInvoices.reduce((sum, inv) => sum + (inv.balanceDue || 0), 0);

    const totalReceivable = parties.filter(p => p.balance > 0).reduce((a, b) => a + b.balance, 0);
    const totalPayable = parties.filter(p => p.balance < 0).reduce((a, b) => a + Math.abs(b.balance), 0);

    const lowStockItems = products.filter(p => p.stockQty <= (p.lowStockAlertQty || 5));
    const outOfStockItems = products.filter(p => p.stockQty <= 0);
    const totalStockValue = products.reduce((sum, p) => sum + ((p.stockQty || 0) * (p.purchasePrice || 0)), 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);

    const topReceivableParties = parties
        .filter(p => p.balance > 0)
        .sort((a, b) => b.balance - a.balance)
        .slice(0, 5)
        .map(p => `${p.name} (Phone: ${p.phone || 'N/A'}, Balance Due: ₹${p.balance.toLocaleString('en-IN')})`);

    const topSellingProductsSummary = products
        .slice(0, 8)
        .map(p => `- ${p.name}: Stock ${p.stockQty} ${p.unit || 'units'}, Price ₹${p.salePrice || 0}`);

    const locationDetails = userLocation?.locationName || `${company.city || 'Madurai'}, ${company.state || 'Tamil Nadu'}, India`;

    return `
Store Name: ${company.name || 'Edibio Store'}
Business Category: ${company.type || 'Retail Supermarket'}
City & Location: ${locationDetails}
GSTIN: ${company.gstin || 'N/A'}

[LIVE TODAY METRICS - ${new Date().toLocaleDateString('en-IN')}]
- Today's Sales Revenue: ₹${todaySales.toLocaleString('en-IN')} (${todayInvoices.length} bills)
- Today's Cash/UPI Collected: ₹${todayCollected.toLocaleString('en-IN')}
- Today's Credit/Pending: ₹${todayPending.toLocaleString('en-IN')}

[FINANCIAL LEDGER OVERVIEW]
- Total Outstanding Receivables (Customers owe you): ₹${totalReceivable.toLocaleString('en-IN')}
- Total Outstanding Payables (You owe suppliers): ₹${totalPayable.toLocaleString('en-IN')}
- Total Recorded Expenses: ₹${totalExpenses.toLocaleString('en-IN')}

[INVENTORY SNAPSHOT]
- Total Products in Catalog: ${products.length}
- Total Asset Valuation: ₹${totalStockValue.toLocaleString('en-IN')}
- Low Stock Items Count: ${lowStockItems.length} (${lowStockItems.slice(0, 5).map(p => p.name).join(', ') || 'None'})
- Out of Stock Items Count: ${outOfStockItems.length} (${outOfStockItems.slice(0, 5).map(p => p.name).join(', ') || 'None'})

[TOP DEBTOR CUSTOMERS]
${topReceivableParties.length > 0 ? topReceivableParties.join('\n') : 'No pending receivables.'}

[PRODUCT CATALOG SAMPLE]
${topSellingProductsSummary.join('\n')}
`.trim();
}

export async function discoverAvailableGeminiModels(apiKey: string): Promise<string[]> {
    try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
        if (res.ok) {
            const data = await res.json();
            const modelsList: any[] = data.models || [];
            const valid = modelsList
                .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
                .map(m => (m.name || '').replace(/^models\//, ''));
            if (valid.length > 0) return valid;
        } else {
            const errData = await res.json().catch(() => ({}));
            if (errData.error?.message) {
                const msg = errData.error.message;
                if (msg.toLowerCase().includes('api key') || msg.toLowerCase().includes('generative language api')) {
                    throw new Error(msg);
                }
            }
        }
    } catch (err: any) {
        if (err?.message && (err.message.toLowerCase().includes('api key') || err.message.toLowerCase().includes('generative language api'))) {
            throw err;
        }
    }
    return [];
}

/**
 * Aggressively strips thinking processes, self-correction comments, drafting preambles,
 * and chain-of-thought blocks from LLM responses to ensure clean, direct ChatGPT/Gemini style answers.
 */
function sanitizeResponse(raw: string): string {
    let clean = raw;

    // 1. Remove markdown thinking/reasoning tags like <think>...</think> or <reasoning>...</reasoning>
    clean = clean.replace(/<think>[\s\S]*?<\/think>/gi, '');
    clean = clean.replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '');

    // 2. Remove block quotes or code blocks that contain self-correction or drafting tags
    clean = clean.replace(/^\s*\*\s*Self-Correction[\s\S]*?\*\s*/gim, '');
    clean = clean.replace(/^\s*\*\s*Drafting[\s\S]*?\*\s*/gim, '');

    // 3. Split by lines and remove internal monologue / drafting headers
    const lines = clean.split('\n');
    const result: string[] = [];
    let foundContent = false;

    for (const line of lines) {
        const t = line.trim();

        if (!foundContent) {
            if (t === '') continue; // skip blank leading lines

            // Skip italicized or bolded internal commentary (e.g. *Self-Correction during drafting: ...*)
            if (/^\*.*(Self-Correction|Drafting|Thinking|Plan|Internal).*?\*/i.test(t)) continue;

            // Skip common CoT/planning openers
            if (/^(User says|The user|Context:|Plan:|Step \d|Note:|Let me|I need|I should|I will|Looking at|Given (that|the|I)|Since (I|the|this)|Based on|Wait,|Actually,|Hmm,|Alright,|Okay,)/i.test(t)) continue;

            // Skip drafting markers like "Drafting final response:"
            if (/^(Drafting|Refining|Self-Correction|Thought Process|Thinking Process):?/i.test(t)) continue;
        }

        foundContent = true;
        result.push(line);
    }

    let cleaned = result.join('\n').trim();

    // If cleaned response is wrapped in quotes or includes leftovers from drafting blocks, unquote it
    if (cleaned.startsWith('"') && cleaned.endsWith('"') && cleaned.length > 2) {
        cleaned = cleaned.slice(1, -1).trim();
    }

    if (!cleaned) {
        const lastLine = lines.filter(l => l.trim()).pop() || '';
        const quoted = lastLine.match(/["\u201C\u201D]([^"\u201C\u201D]+)["\u201C\u201D]/);
        return quoted ? quoted[1].trim() : lastLine.trim();
    }

    return cleaned;
}

export async function sendEdibAiMessage({
    apiKey,
    history,
    userMessage,
    storeContext
}: {
    apiKey: string;
    history: { sender: 'user' | 'ai'; text: string }[];
    userMessage: string;
    storeContext: string;
}): Promise<string> {
    if (!apiKey || !apiKey.trim()) {
        throw new Error('Gemini API key is required. Please paste your free Gemini API key.');
    }

    const cleanKey = apiKey.trim();

    const systemInstructionText = `You are Eddie, an intelligent business AI assistant for Edibio ERP.
Respond directly, naturally, and professionally like ChatGPT or Gemini.

STRICT RULES:
1. NEVER output your internal thinking, self-correction, drafting notes, or planning blocks (e.g., do NOT include "*Self-Correction*", "Drafting final response:", or "<think>").
2. Give clear, direct, precise, and helpful answers based on the store data provided.
3. Be concise and friendly, just like a smart AI assistant.

[STORE DATA]
${storeContext}`.trim();

    // Discover live models for this API key
    let discoveredModels: string[] = [];
    try {
        discoveredModels = await discoverAvailableGeminiModels(cleanKey);
    } catch (listErr: any) {
        throw new Error(`🔑 Gemini API Key Error: ${listErr.message}. Get a free key at https://aistudio.google.com/app/apikey`);
    }

    // Prefer stable non-thinking models first; gemini-2.5-flash can leak CoT
    const defaultCandidates = [
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite',
        'gemini-1.5-flash',
        'gemini-1.5-flash-latest',
        'gemini-1.5-pro',
        'gemini-2.5-flash',
        'gemini-pro'
    ];
    // Put default candidates first so non-thinking models are always tried before discovered ones
    const modelsToTry = Array.from(new Set([...defaultCandidates, ...discoveredModels]));

    // Deduplicate trailing user message from history
    const allHistory = [...history];
    const lastMsg = allHistory[allHistory.length - 1];
    if (lastMsg && lastMsg.sender === 'user' && lastMsg.text.trim() === userMessage.trim()) {
        allHistory.pop();
    }

    // Only last 6 turns; sanitize AI messages to strip any historical CoT pollution
    const contents = [
        ...allHistory.slice(-6).map(m => ({
            role: m.sender === 'user' ? 'user' : 'model',
            parts: [{ text: m.sender === 'ai' ? sanitizeResponse(m.text) : m.text }]
        })),
        { role: 'user', parts: [{ text: userMessage.trim() }] }
    ];

    let lastErrorMessage = '';

    // Try official SDK — thinkingBudget:0 disables CoT output on thinking models
    for (const modelName of modelsToTry) {
        try {
            const genAI = new GoogleGenerativeAI(cleanKey);
            const model = genAI.getGenerativeModel({
                model: modelName,
                systemInstruction: systemInstructionText,
                generationConfig: {
                    ...(modelName.includes('2.5') ? { thinkingConfig: { thinkingBudget: 0 } } as any : {}),
                    temperature: 0.7,
                    maxOutputTokens: 1024,
                },
            });

            const result = await model.generateContent({ contents } as any);
            const rawText = result.response.text();
            if (rawText && rawText.trim()) {
                return sanitizeResponse(rawText);
            }
        } catch (sdkErr: any) {
            const errMsg = sdkErr?.message || String(sdkErr);
            console.warn(`SDK Model "${modelName}" failed:`, errMsg);
            if (!lastErrorMessage) lastErrorMessage = errMsg;
            if (errMsg.toLowerCase().includes('api_key_invalid') || errMsg.toLowerCase().includes('api key not valid')) {
                throw new Error('🔑 Invalid Gemini API Key. Get a free key at https://aistudio.google.com/app/apikey');
            }
        }
    }

    // Direct REST fallback (v1beta & v1)
    for (const modelName of modelsToTry) {
        for (const apiVer of ['v1beta', 'v1']) {
            try {
                const restUrl = `https://generativelanguage.googleapis.com/${apiVer}/models/${modelName}:generateContent?key=${cleanKey}`;
                const payload = {
                    system_instruction: { parts: [{ text: systemInstructionText }] },
                    contents,
                };
                const res = await fetch(restUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                if (res.ok) {
                    const data = await res.json();
                    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
                    if (text && text.trim()) return sanitizeResponse(text);
                } else {
                    const errData = await res.json().catch(() => ({}));
                    if (errData.error?.message && !lastErrorMessage) lastErrorMessage = errData.error.message;
                }
            } catch (restErr: any) {
                if (!lastErrorMessage) lastErrorMessage = restErr?.message || String(restErr);
            }
        }
    }

    if (lastErrorMessage.includes('not found') || lastErrorMessage.includes('404')) {
        throw new Error('⚠️ Gemini model not found. Please generate a new API key from: https://aistudio.google.com/app/apikey');
    }

    throw new Error(lastErrorMessage || 'Gemini API Error. Verify your key at https://aistudio.google.com/app/apikey');
}
