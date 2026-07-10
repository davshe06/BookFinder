import { useEffect, useRef } from 'react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../db';
import { Book } from '../db/models/Book';
import { fullSync, subscribeToList } from '../services/sync';
import { useNetworkStatus } from './useNetworkStatus';
import { buildIndex } from '../utils/bookIndex';

export function useSync(listId: string | null) {
  const isOnline = useNetworkStatus();
  const isSyncing = useRef(false);

  // Keep the in-memory index up to date with local DB
  useEffect(() => {
    if (!listId) return;

    const subscription = database
      .get<Book>('books')
      .query(Q.where('list_id', listId))
      .observe()
      .subscribe((books) => {
        buildIndex(books.map((b) => ({ id: b.id, title: b.title, author: b.author })));
      });

    return () => subscription.unsubscribe();
  }, [listId]);

  // Full sync + realtime subscription when online
  useEffect(() => {
    if (!listId || !isOnline) return;

    if (!isSyncing.current) {
      isSyncing.current = true;
      fullSync(listId).finally(() => {
        isSyncing.current = false;
      });
    }

    const unsubscribe = subscribeToList(
      listId,
      async (remote) => {
        // INSERT: locally-added books already carry their client-generated
        // supabase_id, so our own inserts echoing back are found and skipped.
        const existing = await database
          .get<Book>('books')
          .query(Q.where('supabase_id', remote.id))
          .fetch();
        if (existing.length > 0) return;

        await database.write(async () => {
          await database.get<Book>('books').create((book) => {
            book.supabaseId = remote.id;
            book.listId = remote.list_id;
            book.title = remote.title;
            book.author = remote.author;
            book.isbn = remote.isbn ?? '';
            book.coverUrl = remote.cover_url ?? '';
            book.status = remote.status;
            book.normalizedIndex = remote.normalized_index;
            book.pushed = true;
            book.createdAt = Date.now();
            book.updatedAt = Date.now();
          });
        });
      },
      async (remote) => {
        // UPDATE: last-write-wins on status
        const [local] = await database
          .get<Book>('books')
          .query(Q.where('supabase_id', remote.id))
          .fetch();
        if (!local) return;

        const remoteTs = new Date(remote.updated_at).getTime();
        if (remoteTs > local.updatedAt) {
          await database.write(async () => {
            await local.update((b) => {
              b.status = remote.status;
              b.updatedAt = remoteTs;
            });
          });
        }
      },
      async (id) => {
        // DELETE (unfiltered — see subscribeToList): only acts if the id
        // belongs to a local book, so other lists' deletes are no-ops.
        const [local] = await database
          .get<Book>('books')
          .query(Q.where('supabase_id', id))
          .fetch();
        if (local) {
          await database.write(async () => {
            await local.destroyPermanently();
          });
        }
      },
    );

    return unsubscribe;
  }, [listId, isOnline]);
}
