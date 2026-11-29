import hsnMaster from './data/hsnMaster.json';

export interface HsnSuggestion {
  hsnCode: string;
  gstRate: number;
  description: string;
  confidence: 'high' | 'medium' | 'low';
}

/**
 * Fuzzy matches product details against the local HSN master JSON file.
 * Returns the best candidate based on keyword matching and category overlap.
 */
export function suggestHsn(name: string, brand?: string, categories?: string[]): HsnSuggestion | null {
  const normName = (name || '').toLowerCase();
  const normBrand = (brand || '').toLowerCase();
  
  // Normalize categories if provided, e.g. "Snacks, Chips, Potato" -> ["snacks", "chips", "potato"]
  const normCats: string[] = [];
  if (categories && categories.length > 0) {
    categories.forEach(c => {
      c.split(/[,&]/).forEach(word => {
        const t = word.trim().toLowerCase();
        if (t) normCats.push(t);
      });
    });
  }

  let bestMatch = null;
  let highestScore = 0;

  for (const entry of hsnMaster) {
    let score = 0;

    // 1. Direct Keyword Match inside Name or Brand
    const matchedKeywords = entry.keywords.filter(kw => normName.includes(kw) || normBrand.includes(kw));
    if (matchedKeywords.length > 0) {
      score += matchedKeywords.length * 10;
    }

    // 2. Exact match priority (if keyword exactly matches brand or a word in name)
    const exactWordMatch = entry.keywords.some(kw => {
        const regex = new RegExp(`\\b${kw}\\b`);
        return regex.test(normName) || regex.test(normBrand);
    });
    if (exactWordMatch) {
      score += 20;
    }

    // 3. Category Match
    if (normCats.length > 0) {
      const matchedCats = entry.categories.filter(ec => normCats.some(nc => nc.includes(ec) || ec.includes(nc)));
      if (matchedCats.length > 0) {
        score += matchedCats.length * 5;
      }
    } else {
        // Evaluate categories against name if no explicit categories provided
        const matchedCatsInName = entry.categories.filter(ec => normName.includes(ec));
        if (matchedCatsInName.length > 0) {
           score += matchedCatsInName.length * 3;
        }
    }

    if (score > 0) {
      score += (entry.priority || 0); // factor in priority weighting for very generic fallbacks
      
      if (score > highestScore) {
        highestScore = score;
        bestMatch = entry;
      }
    }
  }

  if (!bestMatch) {
    return null;
  }

  let confidence: 'high' | 'medium' | 'low' = 'low';
  if (highestScore > 25) confidence = 'high';
  else if (highestScore >= 15) confidence = 'medium';

  return {
    hsnCode: bestMatch.hsnCode,
    gstRate: bestMatch.gstRate,
    description: bestMatch.description,
    confidence
  };
}
