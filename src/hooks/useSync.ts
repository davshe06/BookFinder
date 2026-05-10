import { useEffect, useRef } from 'react';
import { Q } from '@nozbe/watermelondb';
import { database } from '../db';
import { Book } from '../db/models/Book';
import {
  fullSync,
  subscribeToList,
} from '../services/sync';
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
        // INSERT: add if not already present
        const existing = await database
          .get<Book>('books')
          .query(Q.where('supabase_id', remote.id))
          .fetch();
        if (existing.length > 0) return;

        await database.write(async () => {
          await database.get<Book>('books').create((book) => {
            book._raw.supabase_id = remote.id;
            book._raw.list_id = remote.list_id;
            book._raw.title = remote.title;
            book._raw.author = remote.author;
            book._raw.isbn = remote.isbn ?? '';
            book._raw.cover_url = remote.cover_url ?? '';
            book._raw.status = remote.status;
            book._raw.normalized_index = remote.normalized_index;
            book._raw.created_at = Date.now();
            book._raw.updated_at = Date.now();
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
              b._raw.status = remote.status;
              b._raw.updated_at = remoteTs;
            });
          });
        }
      },
      async (id) => {
        // DELETE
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
