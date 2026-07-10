const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'of', 'in', 'to', 'for', 'is', 'by',
  'with', 'at', 'or', 'on', 'as', 'be', 'it', 'its', 'was', 'are',
]);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
    .join(' ');
}

export function tokenize(text: string): string[] {
  const normalized = normalize(text);
  return normalized.length > 0 ? normalized.split(' ') : [];
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  // Use two rows instead of full matrix to save memory
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr = new Array(b.length + 1).fill(0);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      curr[j] =
        a[i - 1] === b[j - 1]
          ? prev[j - 1]
          : 1 + Math.min(prev[j], curr[j - 1], prev[j - 1]);
    }
    [prev, curr] = [curr, prev];
  }

  return prev[b.length];
}

function tokenSim(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  // Edit distance is at least the length difference; if that bound alone
  // puts similarity below 0.5 the token can't meaningfully match, so skip
  // the O(n*m) computation. Runs once per token pair per frame.
  const lengthBound = 1 - Math.abs(a.length - b.length) / maxLen;
  if (lengthBound < 0.5) return 0;
  return 1 - levenshtein(a, b) / maxLen;
}

// Scores pre-tokenized strings. Tokenization of index entries happens once
// at build time (see bookIndex.ts), not per frame.
export function fuzzyScoreTokens(qTokens: string[], cTokens: string[]): number {
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  let totalScore = 0;
  let matchedCount = 0;

  for (const qt of qTokens) {
    let best = 0;

    for (const ct of cTokens) {
      let score: number;

      if (qt === ct) {
        score = 1.0;
      } else if (ct.includes(qt) || qt.includes(ct)) {
        // Substring match — reward proportionally to overlap length
        const overlapLen = Math.min(qt.length, ct.length);
        const maxLen = Math.max(qt.length, ct.length);
        score = 0.75 + 0.25 * (overlapLen / maxLen);
      } else {
        score = tokenSim(qt, ct);
      }

      if (score > best) best = score;
      if (best === 1.0) break;
    }

    totalScore += best;
    if (best >= 0.5) matchedCount++;
  }

  const avgScore = totalScore / qTokens.length;
  // Penalise if many query tokens went unmatched
  const coverageBonus = matchedCount / qTokens.length;

  return avgScore * (0.65 + 0.35 * coverageBonus);
}
