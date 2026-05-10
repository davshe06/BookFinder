export type BookStatus = 'want' | 'owned' | 'found';

export interface OpenLibraryBook {
  key: string;
  title: string;
  author_name?: string[];
  isbn?: string[];
  cover_i?: number;
}

export interface ScanMatch {
  bookId: string;
  title: string;
  author: string;
  confidence: number;
  frame: { x: number; y: number; width: number; height: number };
  lastSeen: number;
}

export interface ListSession {
  listId: string;
  joinCode: string;
  displayName: string;
}
