import { fuzzyScoreTokens, tokenize } from './fuzzyMatch';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface IndexEntry {
  id: string;
  title: string;
  author: string;
  titleTokens: string[];
  authorTokens: string[];
}

export interface FrameMatch {
  bookId: string;
  title: string;
  author: string;
  confidence: number;
  frame: Rect | null;
}

// OCR input shape. ML Kit block/line frames vary between {left, top} and
// {x, y} across platform versions, so frames are accepted loosely and
// normalized by rectOf().
interface OcrUnit {
  text: string;
  frame?: Record<string, number> | null;
}

interface OcrBlock extends OcrUnit {
  lines?: OcrUnit[];
}

let index: IndexEntry[] = [];

export function buildIndex(
  books: Array<{ id: string; title: string; author: string }>,
): void {
  index = books.map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    titleTokens: tokenize(b.title),
    authorTokens: tokenize(b.author),
  }));
}

export function getIndexSize(): number {
  return index.length;
}

function rectOf(frame?: Record<string, number> | null): Rect | null {
  if (!frame) return null;
  const x = frame.x ?? frame.left;
  const y = frame.y ?? frame.top;
  const { width, height } = frame;
  if (x == null || y == null || !width || !height) return null;
  return { x, y, width, height };
}

function matchTokens(
  tokens: string[],
  threshold: number,
): { entry: IndexEntry; confidence: number } | null {
  if (tokens.length === 0) return null;

  let bestScore = 0;
  let bestEntry: IndexEntry | null = null;

  for (const entry of index) {
    const score = Math.max(
      fuzzyScoreTokens(tokens, entry.titleTokens),
      fuzzyScoreTokens(tokens, entry.authorTokens),
    );
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  if (bestScore >= threshold && bestEntry) {
    return { entry: bestEntry, confidence: bestScore };
  }
  return null;
}

export function matchAllText(
  blocks: OcrBlock[],
  threshold = 0.75,
): FrameMatch[] {
  if (index.length === 0) return [];

  const results = new Map<string, FrameMatch>();

  const consider = (text: string, frame?: Record<string, number> | null) => {
    const tokens = tokenize(text);
    if (tokens.length === 0 || tokens.join('').length < 3) return;

    const match = matchTokens(tokens, threshold);
    if (!match) return;

    const existing = results.get(match.entry.id);
    if (existing && existing.confidence >= match.confidence) return;

    results.set(match.entry.id, {
      bookId: match.entry.id,
      title: match.entry.title,
      author: match.entry.author,
      confidence: match.confidence,
      frame: rectOf(frame),
    });
  };

  for (const block of blocks) {
    // Per-line frames give tight highlights on individual spines
    const lines = block.lines ?? [];
    for (const line of lines) {
      consider(line.text, line.frame);
    }

    // The whole block catches multi-line titles split across lines
    if (lines.length > 1) {
      consider(block.text.replace(/\n/g, ' '), block.frame);
    } else if (lines.length === 0) {
      consider(block.text, block.frame);
    }
  }

  return Array.from(results.values());
}
