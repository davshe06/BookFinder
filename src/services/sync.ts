import { Q } from '@nozbe/watermelondb';
import { database } from '../db';
import { Book } from '../db/models/Book';
import { supabase } from './supabase';
import { normalize } from '../utils/fuzzyMatch';

interface RemoteBook {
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

export async function fullSync(listId: string): Promise<void> {
  const { data: remoteBooks, error } = await supabase
    .from('books')
    .select('*')
    .eq('list_id', listId);

  if (error) {
    console.warn('Sync fetch failed:', error.message);
    return;
  }

  const localBooks = await database
    .get<Book>('books')
    .query(Q.where('list_id', listId))
    .fetch();

  const localBySupabaseId = new Map(
    localBooks.filter((b) => b.supabaseId).map((b) => [b.supabaseId!, b]),
  );

  await database.write(async () => {
    for (const remote of remoteBooks as RemoteBook[]) {
      const local = localBySupabaseId.get(remote.id);
      const remoteUpdatedMs = new Date(remote.updated_at).getTime();

      if (!local) {
        await database.get<Book>('books').create((book) => {
          book._raw.supabase_id = remote.id;
          book._raw.list_id = remote.list_id;
          book._raw.title = remote.title;
          book._raw.author = remote.author;
          book._raw.isbn = remote.isbn ?? '';
          book._raw.cover_url = remote.cover_url ?? '';
          book._raw.status = remote.status;
          book._raw.normalized_index = remote.normalized_index;
          book._raw.created_at = remoteUpdatedMs;
          book._raw.updated_at = remoteUpdatedMs;
        });
      } else if (remoteUpdatedMs > local.updatedAt) {
        // last-write-wins on status
        await local.update((b) => {
          b._raw.status = remote.status;
          b._raw.updated_at = remoteUpdatedMs;
        });
      }
    }
  });

  // Push local-only books to Supabase
  const unsynced = localBooks.filter((b) => !b.supabaseId);
  for (const book of unsynced) {
    const { data, error: pushError } = await supabase
      .from('books')
      .insert({
        list_id: listId,
        title: book.title,
        author: book.author,
        isbn: book.isbn,
        cover_url: book.coverUrl,
        status: book.status,
        normalized_index: book.normalizedIndex,
      })
      .select()
      .single();

    if (!pushError && data) {
      await database.write(async () => {
        await book.update((b) => {
          b._raw.supabase_id = data.id;
        });
      });
    }
  }
}

export async function pushBookStatus(book: Book): Promise<void> {
  if (!book.supabaseId) return;
  await supabase
    .from('books')
    .update({ status: book.status, updated_at: new Date().toISOString() })
    .eq('id', book.supabaseId);
}

export async function pushNewBook(
  book: Book,
  listId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('books')
    .insert({
      list_id: listId,
      title: book.title,
      author: book.author,
      isbn: book.isbn,
      cover_url: book.coverUrl,
      status: book.status,
      normalized_index: book.normalizedIndex,
    })
    .select()
    .single();

  if (error || !data) return null;
  return data.id as string;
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
      {
        event: 'DELETE',
        schema: 'public',
        table: 'books',
        filter: `list_id=eq.${listId}`,
      },
      (payload) => onDelete((payload.old as { id: string }).id),
    )
    .subscribe();

  return () => supabase.removeChannel(channel);
}

export async function createList(
  name: string,
  joinCode: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('lists')
    .insert({ name, join_code: joinCode })
    .select()
    .single();

  if (error || !data) {
    console.warn('createList failed:', error?.message);
    return null;
  }
  return data.id as string;
}

export async function joinList(
  joinCode: string,
): Promise<{ id: string; name: string } | null> {
  const { data, error } = await supabase
    .from('lists')
    .select('id, name')
    .eq('join_code', joinCode.toUpperCase())
    .single();

  if (error || !data) return null;
  return { id: data.id as string, name: data.name as string };
}

export function buildNormalizedIndex(title: string, author: string): string {
  return `${normalize(title)} ${normalize(author)}`.trim();
}
