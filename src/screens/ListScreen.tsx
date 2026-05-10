import React, { useCallback, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSession } from '../context/SessionContext';
import { useBookList, updateBookStatus, deleteBook } from '../hooks/useBookList';
import { useSync } from '../hooks/useSync';
import { useTheme } from '../hooks/useTheme';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { BookCard } from '../components/BookCard';
import { OnlineIndicator } from '../components/OnlineIndicator';
import { Book } from '../db/models/Book';
import { BookStatus } from '../types';
import { pushBookStatus, deleteBookRemote, fullSync } from '../services/sync';
import { palette } from '../theme';

type FilterTab = BookStatus | 'all';
const FILTERS: { key: FilterTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'want', label: 'Want' },
  { key: 'owned', label: 'Owned' },
  { key: 'found', label: 'Found' },
];

export function ListScreen() {
  const { session } = useSession();
  const colors = useTheme();
  const isOnline = useNetworkStatus();
  const [filter, setFilter] = useState<FilterTab>('all');
  const [refreshing, setRefreshing] = useState(false);

  const { books, loading } = useBookList(session?.listId ?? null, filter);
  useSync(session?.listId ?? null);

  const handleStatusChange = useCallback(
    async (book: Book, status: BookStatus) => {
      await updateBookStatus(book, status);
      if (isOnline) pushBookStatus(book).catch(console.warn);
    },
    [isOnline],
  );

  const handleDelete = useCallback(
    async (book: Book) => {
      const supabaseId = book.supabaseId;
      await deleteBook(book);
      if (isOnline && supabaseId) deleteBookRemote(supabaseId).catch(console.warn);
    },
    [isOnline],
  );

  const handleRefresh = useCallback(async () => {
    if (!session?.listId || !isOnline) return;
    setRefreshing(true);
    await fullSync(session.listId).catch(console.warn);
    setRefreshing(false);
  }, [session, isOnline]);

  if (!session) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>📚</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No list yet</Text>
          <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
            Go to Settings to create or join a shared list.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View>
          <Text style={[styles.headerTitle, { color: colors.text }]}>ShelfMatch</Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
            Code: {session.joinCode}
          </Text>
        </View>
        <OnlineIndicator />
      </View>

      {/* Filter tabs */}
      <View style={[styles.filterRow, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            onPress={() => setFilter(f.key)}
            style={[
              styles.filterBtn,
              filter === f.key && { borderBottomColor: palette.purple, borderBottomWidth: 2 },
            ]}
          >
            <Text
              style={[
                styles.filterLabel,
                { color: filter === f.key ? palette.purple : colors.textSecondary },
              ]}
            >
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Book list */}
      {loading ? (
        <View style={styles.center}>
          <Text style={{ color: colors.textSecondary }}>Loading…</Text>
        </View>
      ) : books.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.emptyEmoji]}>🔍</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>
            {filter === 'all' ? 'No books yet' : `No "${filter}" books`}
          </Text>
          <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
            {filter === 'all'
              ? 'Tap Add to search or scan a barcode.'
              : 'Change the filter to see other books.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={books}
          keyExtractor={(b) => b.id}
          renderItem={({ item }) => (
            <BookCard
              book={item}
              colors={colors}
              onStatusChange={(status) => handleStatusChange(item, status)}
              onDelete={() => handleDelete(item)}
            />
          )}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          contentContainerStyle={styles.list}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 12,
    marginTop: 1,
  },
  filterRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  list: {
    flexGrow: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 32,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 32,
  },
  emptyEmoji: {
    fontSize: 48,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
