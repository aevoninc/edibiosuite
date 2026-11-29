import { NextResponse } from 'next/server';
import { suggestHsn } from '@/lib/matchHsn';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url);
        const barcode = searchParams.get('barcode');

        if (!barcode || barcode.length < 5) {
            return NextResponse.json({ error: 'Invalid barcode' }, { status: 400 });
        }

        let name = '';
        let brand = '';
        let categoryStr = '';
        let categories: string[] = [];
        let found = false;
        let source = '';

        // Stage 1: Open Food Facts (FMCG Focus)
        try {
            // Using 5s timeout
            const offRes = await fetch(`https://world.openfoodfacts.org/api/v0/product/${barcode}.json`, { 
                signal: AbortSignal.timeout(5000),
                headers: { 'User-Agent': 'EdibioInventory/1.0' } 
            });
            if (offRes.ok) {
                const data = await offRes.json();
                if (data.status === 1 && data.product) {
                    found = true;
                    source = 'OpenFoodFacts';
                    name = data.product.product_name || data.product.generic_name || '';
                    brand = data.product.brands || '';
                    categoryStr = data.product.categories || '';
                    categories = categoryStr.split(',').map(c => c.trim()).filter(Boolean);
                }
            }
        } catch (e) {
            console.warn('[Barcode] OFF fetch failed:', e);
        }

        // Stage 2: UPCitemdb (General goods) - fallback
        if (!found) {
            try {
                const upcRes = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${barcode}`, { 
                    signal: AbortSignal.timeout(5000) 
                });
                if (upcRes.ok) {
                    const data = await upcRes.json();
                    if (data.code === 'OK' && data.items && data.items.length > 0) {
                        found = true;
                        source = 'UPCitemdb';
                        const item = data.items[0];
                        name = item.title || '';
                        brand = item.brand || '';
                        categoryStr = item.category || '';
                        categories = categoryStr.split(/ > |>|, /).map(c => c.trim()).filter(Boolean);
                    }
                }
            } catch (e) {
                console.warn('[Barcode] UPCitemdb fetch failed:', e);
            }
        }

        if (!found) {
            return NextResponse.json({ found: false, barcode });
        }

        // Stage 3: HSN/GST Fuzzy matching locally
        const hsnMath = suggestHsn(name, brand, categories);

        return NextResponse.json({
            found: true,
            source,
            barcode,
            name,
            brand,
            category: categories[0] || categoryStr.split(',')[0] || '', // Take the primary category
            hsnSuggestion: hsnMath?.hsnCode || '',
            gstSuggestion: hsnMath?.gstRate ?? null,
            confidence: hsnMath?.confidence || 'none'
        });

    } catch (error: any) {
        console.error('GET /api/barcode error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
