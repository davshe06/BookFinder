import { OpenLibraryBook } from '../types';

const BASE = 'https://openlibrary.org';
const FIELDS = 'key,title,author_name,isbn,cover_i';

export async function searchBooks(query: string): Promise<OpenLibraryBook[]> {
  const url = `${BASE}/search.json?q=${encodeURIComponent(query)}&fields=${FIELDS}&limit=15`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`OpenLibrary search failed: ${res.status}`);
  const data = await res.json();
  return data.docs ?? [];
}

export async function lookupByISBN(isbn: string): Promise<OpenLibraryBook | null> {
  const clean = isbn.replace(/[^0-9X]/gi, '');
  const url = `${BASE}/search.json?isbn=${clean}&fields=${FIELDS}&limit=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const data = await res.json();
  return data.docs?.[0] ?? null;
}

export function getCoverUrl(coverId: number, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`;
}

export function extractAuthor(book: OpenLibraryBook): string {
  return book.author_name?.[0] ?? 'Unknown Author';
}

export function extractISBN(book: OpenLibraryBook): string | null {
  const isbn = book.isbn?.find((i) => i.length === 13) ?? book.isbn?.[0] ?? null;
  return isbn;
}
