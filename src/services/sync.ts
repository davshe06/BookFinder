import { Q } from '@nozbe/watermelondb';
import { database } from '../db';
import { Book } from '../db/models/Book';
import { supabase } from './supabase';
import { normalize } from '../utils/fuzzyMatch';

export interface RemoteBook {
  id: string;
  list_id: string;
  title: string;
  author: string;
  isbn: string | null;
  cover_url: string | null;
  status: string;
  normalized_index: string;
  updated_at: string;
}

function remotePayload(book: Book, listId: string) {
  return {
    id: book.supabaseId,
    list_id: listId,
    title: book.title,
    author: book.author,
    isbn: book.isbn || null,
    cover_url: book.coverUrl || null,
    status: book.status,
    normalized_index: book.normalizedIndex,
  };
}

async function markPushed(book: Book): Promise<void> {
  await database.write(async () => {
    await book.update((b) => {
      b.pushed = true;
    });
  });
}

export async function fullSync(listId: string): Promise<void> {
  const { data: remoteBooks, error } = await supabase
    .from('books')
    .select('*')
    .eq('list_id', listId);

  if (error) {
    console.warn('Sync fetch failed:', error.message);
    return;
  }

  const remote = remoteBooks as RemoteBook[];
  const remoteIds = new Set(remote.map((r) => r.id));

  const localBooks = await database
    .get<Book>('books')
    .query(Q.where('list_id', listId))
    .fetch();

  const localBySupabaseId = new Map(
    localBooks.filter((b) => b.supabaseId).map((b) => [b.supabaseId!, b]),
  );

  await database.write(async () => {
    for (const r of remote) {
      const local = localBySupabaseId.get(r.id);
      const remoteUpdatedMs = new Date(r.updated_at).getTime();

      if (!local) {
        await database.get<Book>('books').create((book) => {
          book.supabaseId = r.id;
          book.listId = r.list_id;
          book.title = r.title;
          book.author = r.author;
          book.isbn = r.isbn ?? '';
          book.coverUrl = r.cover_url ?? '';
          book.status = r.status;
          book.normalizedIndex = r.normalized_index;
          book.pushed = true;
          book.createdAt = remoteUpdatedMs;
          book.updatedAt = remoteUpdatedMs;
        });
      } else if (remoteUpdatedMs > local.updatedAt) {
        // last-write-wins on status
        await local.update((b) => {
          b.status = r.status;
          b.updatedAt = remoteUpdatedMs;
        });
      }
    }

    // Books that were pushed but no longer exist remotely were deleted by
    // another device. Realtime DELETE events can be missed while offline,
    // so reconcile here. Unpushed local books are pending adds — keep them.
    for (const local of localBooks) {
      if (local.pushed && local.supabaseId && !remoteIds.has(local.supabaseId)) {
        await local.destroyPermanently();
      }
    }
  });

  // Push local-only books. Upsert keyed on our client-generated UUID makes
  // retries safe if a previous push half-completed.
  const pending = localBooks.filter((b) => !b.pushed && b.supabaseId);
  for (const book of pending) {
    const { error: pushError } = await supabase
      .from('books')
      .upsert(remotePayload(book, listId));
    if (!pushError) {
      await markPushed(book);
    }
  }
}

export async function pushBookStatus(book: Book): Promise<void> {
  // If the book hasn't been pushed yet, the pending upsert carries the status.
  if (!book.supabaseId || !book.pushed) return;
  await supabase
    .from('books')
    .update({ status: book.status, updated_at: new Date().toISOString() })
    .eq('id', book.supabaseId);
}

export async function pushNewBook(book: Book, listId: string): Promise<boolean> {
  if (!book.supabaseId) return false;
  const { error } = await supabase
    .from('books')
    .upsert(remotePayload(book, listId));
  if (error) return false;
  await markPushed(book);
  return true;
}

export async function deleteBookRemote(supabaseId: string): Promise<void> {
  await supabase.from('books').delete().eq('id', supabaseId);
}

export function subscribeToList(
  listId: string,
  onInsert: (remote: RemoteBook) => void,
  onUpdate: (remote: RemoteBook) => void,
  onDelete: (id: string) => void,
) {
  const channel = supabase
    .channel(`list:${listId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'books',
        filter: `list_id=eq.${listId}`,
      },
      (payload) => onInsert(payload.new as RemoteBook),
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'books',
        filter: `list_id=eq.${listId}`,
      },
      (payload) => onUpdate(payload.new as RemoteBook),
    )
    .on(
      'postgres_changes',
      // No filter: Supabase can't filter DELETE events (the old row only
      // carries its primary key). The handler looks the id up locally, so
      // events for other lists are harmless no-ops.
      { event: 'DELETE', schema: 'public', table: 'books' },
      (payload) => onDelete((payload.old as { id: string }).id),
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function createList(
  name: string,
  joinCode: string,
): Promise<string | null> {
  // SECURITY DEFINER RPC — the lists table has no direct insert/select policy,
  // so join codes can't be enumerated. See README "Security model".
  const { data, error } = await supabase.rpc('create_list', {
    p_name: name,
    p_code: joinCode,
  });

  if (error || !data) {
    console.warn('createList failed:', error?.message);
    return null;
  }
  return data as string;
}

export async function joinList(
  joinCode: string,
): Promise<{ id: string; name: string } | null> {
  // RPC returns at most the single exact-code match, so the table can't be
  // dumped the way an open SELECT policy allowed.
  const { data, error } = await supabase.rpc('join_list_by_code', {
    p_code: joinCode.toUpperCase(),
  });

  if (error || !data || data.length === 0) return null;
  return { id: data[0].id as string, name: data[0].name as string };
}

export function buildNormalizedIndex(title: string, author: string): string {
  return `${normalize(title)} ${normalize(author)}`.trim();
}
