import { useEffect, useState } from 'react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../db';
import { Book } from '../db/models/Book';
import { uuidv4 } from '../utils/uuid';
import type { BookStatus } from '../types';

export function useBookList(listId: string | null, statusFilter: BookStatus | 'all' = 'all') {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!listId) {
      setBooks([]);
      setLoading(false);
      return;
    }

    const conditions = [Q.where('list_id', listId)];
    if (statusFilter !== 'all') {
      conditions.push(Q.where('status', statusFilter));
    }

    const subscription = database
      .get<Book>('books')
      .query(...conditions)
      .observe()
      .subscribe((result) => {
        setBooks(result);
        setLoading(false);
      });

    return () => subscription.unsubscribe();
  }, [listId, statusFilter]);

  return { books, loading };
}

export async function addBook(params: {
  listId: string;
  title: string;
  author: string;
  isbn: string | null;
  coverUrl: string | null;
  normalizedIndex: string;
}): Promise<Book> {
  let book!: Book;
  await database.write(async () => {
    book = await database.get<Book>('books').create((b) => {
      // The Supabase row id is generated client-side so the realtime echo of
      // our own INSERT can be recognized and skipped (no duplicate books).
      b.supabaseId = uuidv4();
      b.pushed = false;
      b.listId = params.listId;
      b.title = params.title;
      b.author = params.author;
      b.isbn = params.isbn ?? '';
      b.coverUrl = params.coverUrl ?? '';
      b.status = 'want';
      b.normalizedIndex = params.normalizedIndex;
      b.createdAt = Date.now();
      b.updatedAt = Date.now();
    });
  });
  return book;
}

export async function updateBookStatus(book: Book, status: BookStatus): Promise<void> {
  await database.write(async () => {
    await book.update((b) => {
      b.status = status;
      b.updatedAt = Date.now();
    });
  });
}

export async function updateBookCachedPath(book: Book, path: string): Promise<void> {
  await database.write(async () => {
    await book.update((b) => {
      b.coverCachedPath = path;
    });
  });
}

export async function deleteBook(book: Book): Promise<void> {
  await database.write(async () => {
    await book.destroyPermanently();
  });
}
