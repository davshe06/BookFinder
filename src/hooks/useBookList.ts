import { useEffect, useState } from 'react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../db';
import { Book } from '../db/models/Book';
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
      b._raw.list_id = params.listId;
      b._raw.title = params.title;
      b._raw.author = params.author;
      b._raw.isbn = params.isbn ?? '';
      b._raw.cover_url = params.coverUrl ?? '';
      b._raw.status = 'want';
      b._raw.normalized_index = params.normalizedIndex;
      b._raw.created_at = Date.now();
      b._raw.updated_at = Date.now();
    });
  });
  return book;
}

export async function updateBookStatus(book: Book, status: BookStatus): Promise<void> {
  await database.write(async () => {
    await book.update((b) => {
      b._raw.status = status;
      b._raw.updated_at = Date.now();
    });
  });
}

export async function updateBookCachedPath(book: Book, path: string): Promise<void> {
  await database.write(async () => {
    await book.update((b) => {
      b._raw.cover_cached_path = path;
    });
  });
}

export async function deleteBook(book: Book): Promise<void> {
  await database.write(async () => {
    await book.destroyPermanently();
  });
}
