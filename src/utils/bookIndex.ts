import { fuzzyScore, normalize } from './fuzzyMatch';

export interface IndexEntry {
  id: string;
  title: string;
  author: string;
  normalizedTitle: string;
  normalizedAuthor: string;
}

export interface MatchResult {
  bookId: string;
  title: string;
  author: string;
  confidence: number;
}

let index: IndexEntry[] = [];

export function buildIndex(
  books: Array<{ id: string; title: string; author: string }>,
): void {
  index = books.map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    normalizedTitle: normalize(b.title),
    normalizedAuthor: normalize(b.author),
  }));
}

export function getIndexSize(): number {
  return index.length;
}

export function matchText(
  text: string,
  threshold = 0.75,
): MatchResult | null {
  if (index.length === 0) return null;

  const normalized = normalize(text);
  if (normalized.length < 3) return null;

  let bestScore = 0;
  let bestEntry: IndexEntry | null = null;

  for (const entry of index) {
    const titleScore = fuzzyScore(normalized, entry.normalizedTitle);
    const authorScore = fuzzyScore(normalized, entry.normalizedAuthor);
    const score = Math.max(titleScore, authorScore);

    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  if (bestScore >= threshold && bestEntry) {
    return {
      bookId: bestEntry.id,
      title: bestEntry.title,
      author: bestEntry.author,
      confidence: bestScore,
    };
  }

  return null;
}

export function matchAllText(
  blocks: Array<{ text: string }>,
  threshold = 0.75,
): Map<string, MatchResult> {
  const results = new Map<string, MatchResult>();

  for (const block of blocks) {
    const lines = block.text.split('\n');

    // Try each line individually
    for (const line of lines) {
      const match = matchText(line, threshold);
      if (match && !results.has(match.bookId)) {
        results.set(match.bookId, match);
      }
    }

    // Also try the full block text (catches multi-line titles)
    if (lines.length > 1) {
      const match = matchText(block.text.replace(/\n/g, ' '), threshold);
      if (match && !results.has(match.bookId)) {
        results.set(match.bookId, match);
      }
    }
  }

  return results;
}
