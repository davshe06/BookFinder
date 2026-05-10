import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { useSession } from '../context/SessionContext';
import { useTheme } from '../hooks/useTheme';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { addBook } from '../hooks/useBookList';
import {
  searchBooks,
  lookupByISBN,
  getCoverUrl,
  extractAuthor,
  extractISBN,
} from '../services/openLibrary';
import { cacheImage } from '../services/imageCache';
import { pushNewBook, buildNormalizedIndex } from '../services/sync';
import { OpenLibraryBook } from '../types';
import { palette } from '../theme';

type Mode = 'search' | 'barcode';

export function AddBookScreen() {
  const { session } = useSession();
  const colors = useTheme();
  const isOnline = useNetworkStatus();

  const [mode, setMode] = useState<Mode>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<OpenLibraryBook[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [scanned, setScanned] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();

  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearch = useCallback(
    (text: string) => {
      setQuery(text);
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
      if (text.trim().length < 2) {
        setResults([]);
        return;
      }
      searchTimeout.current = setTimeout(async () => {
        setSearching(true);
        try {
          const books = await searchBooks(text.trim());
          setResults(books);
        } catch {
          Alert.alert('Search failed', 'Check your internet connection and try again.');
        } finally {
          setSearching(false);
        }
      }, 400);
    },
    [],
  );

  const handleAddBook = useCallback(
    async (book: OpenLibraryBook) => {
      if (!session) {
        Alert.alert('No list', 'Create or join a list in Settings first.');
        return;
      }

      const isbn = extractISBN(book);
      const author = extractAuthor(book);
      const coverUrl = book.cover_i ? getCoverUrl(book.cover_i, 'M') : null;
      const normalizedIndex = buildNormalizedIndex(book.title, author);

      setAdding(book.key);
      try {
        const newBook = await addBook({
          listId: session.listId,
          title: book.title,
          author,
          isbn,
          coverUrl,
          normalizedIndex,
        });

        // Cache cover image in background
        if (coverUrl && isbn) {
          cacheImage(coverUrl, isbn).then((path) => {
            if (path) {
              import('../hooks/useBookList').then(({ updateBookCachedPath }) => {
                updateBookCachedPath(newBook, path).catch(console.warn);
              });
            }
          });
        }

        // Push to Supabase in background
        if (isOnline) {
          pushNewBook(newBook, session.listId)
            .then((supabaseId) => {
              if (supabaseId) {
                import('@nozbe/watermelondb').then(({ database: _ }) => {
                  import('../db').then(({ database }) => {
                    database.write(async () => {
                      await newBook.update((b) => {
                        b._raw.supabase_id = supabaseId;
                      });
                    });
                  });
                });
              }
            })
            .catch(console.warn);
        }

        setResults((prev) => prev.filter((r) => r.key !== book.key));
        Alert.alert('Added!', `"${book.title}" added to your list.`);
      } catch (e) {
        Alert.alert('Error', 'Failed to add book. Please try again.');
      } finally {
        setAdding(null);
      }
    },
    [session, isOnline],
  );

  const handleBarcodeScan = useCallback(
    async ({ data }: BarcodeScanningResult) => {
      if (scanned) return;
      setScanned(true);

      try {
        const book = await lookupByISBN(data);
        if (!book) {
          Alert.alert('Not found', `No book found for ISBN ${data}.`, [
            { text: 'OK', onPress: () => setScanned(false) },
          ]);
          return;
        }

        Alert.alert(book.title, `by ${extractAuthor(book)}\n\nAdd to your list?`, [
          { text: 'Cancel', style: 'cancel', onPress: () => setScanned(false) },
          { text: 'Add', onPress: () => { handleAddBook(book); setScanned(false); } },
        ]);
      } catch {
        Alert.alert('Error', 'Could not look up this barcode.', [
          { text: 'OK', onPress: () => setScanned(false) },
        ]);
      }
    },
    [scanned, handleAddBook],
  );

  if (!session) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Text style={[styles.noListText, { color: colors.textSecondary }]}>
            Go to Settings to create or join a list before adding books.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Mode tabs */}
      <View style={[styles.modeTabs, { borderBottomColor: colors.border }]}>
        <TouchableOpacity
          style={[styles.modeTab, mode === 'search' && { borderBottomColor: palette.purple, borderBottomWidth: 2 }]}
          onPress={() => { setMode('search'); setScanned(false); }}
        >
          <Text style={[styles.modeLabel, { color: mode === 'search' ? palette.purple : colors.textSecondary }]}>
            Search
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeTab, mode === 'barcode' && { borderBottomColor: palette.purple, borderBottomWidth: 2 }]}
          onPress={() => setMode('barcode')}
        >
          <Text style={[styles.modeLabel, { color: mode === 'barcode' ? palette.purple : colors.textSecondary }]}>
            Scan Barcode
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'search' ? (
        <>
          <View style={[styles.searchBox, { backgroundColor: colors.input }]}>
            <TextInput
              style={[styles.searchInput, { color: colors.inputText }]}
              placeholder="Search by title or author…"
              placeholderTextColor={colors.textSecondary}
              value={query}
              onChangeText={handleSearch}
              autoCorrect={false}
              clearButtonMode="while-editing"
              returnKeyType="search"
            />
            {searching && <ActivityIndicator size="small" color={palette.purple} />}
          </View>

          <FlatList
            data={results}
            keyExtractor={(b) => b.key}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const author = extractAuthor(item);
              const coverUrl = item.cover_i ? getCoverUrl(item.cover_i, 'S') : null;
              const isAdding = adding === item.key;

              return (
                <TouchableOpacity
                  style={[styles.resultRow, { borderBottomColor: colors.border, backgroundColor: colors.card }]}
                  onPress={() => handleAddBook(item)}
                  disabled={isAdding}
                >
                  {coverUrl ? (
                    <Image source={{ uri: coverUrl }} style={styles.thumb} resizeMode="cover" />
                  ) : (
                    <View style={[styles.thumbPlaceholder, { backgroundColor: colors.cardAlt }]}>
                      <Text style={{ fontSize: 18 }}>📖</Text>
                    </View>
                  )}
                  <View style={styles.resultMeta}>
                    <Text style={[styles.resultTitle, { color: colors.text }]} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={[styles.resultAuthor, { color: colors.textSecondary }]} numberOfLines={1}>
                      {author}
                    </Text>
                  </View>
                  {isAdding ? (
                    <ActivityIndicator size="small" color={palette.purple} />
                  ) : (
                    <Text style={[styles.addBtn, { color: palette.purple }]}>Add</Text>
                  )}
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              query.length > 1 && !searching ? (
                <View style={styles.center}>
                  <Text style={{ color: colors.textSecondary }}>No results for "{query}"</Text>
                </View>
              ) : null
            }
          />
        </>
      ) : (
        <BarcodeScanner
          permission={permission}
          requestPermission={requestPermission}
          scanned={scanned}
          onScan={handleBarcodeScan}
          colors={colors}
        />
      )}
    </SafeAreaView>
  );
}

function BarcodeScanner({
  permission,
  requestPermission,
  scanned,
  onScan,
  colors,
}: {
  permission: { granted: boolean } | null;
  requestPermission: () => void;
  scanned: boolean;
  onScan: (r: BarcodeScanningResult) => void;
  colors: ReturnType<typeof import('../hooks/useTheme').useTheme>;
}) {
  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={palette.purple} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={[styles.permText, { color: colors.text }]}>
          Camera access is needed to scan barcodes.
        </Text>
        <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
          <Text style={styles.permBtnText}>Grant Permission</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.cameraContainer}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        onBarcodeScanned={scanned ? undefined : onScan}
        barcodeScannerSettings={{
          barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
        }}
      />
      <View style={styles.scanFrame}>
        <View style={styles.scanCornerTL} />
        <View style={styles.scanCornerTR} />
        <View style={styles.scanCornerBL} />
        <View style={styles.scanCornerBR} />
      </View>
      <View style={styles.scanHint}>
        <Text style={styles.scanHintText}>
          Point at an ISBN barcode on a book's back cover
        </Text>
      </View>
    </View>
  );
}

const CORNER = 24;
const CORNER_THICKNESS = 3;
const cornerStyle = {
  position: 'absolute' as const,
  width: CORNER,
  height: CORNER,
  borderColor: '#fff',
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  noListText: { textAlign: 'center', fontSize: 15, lineHeight: 22 },
  modeTabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modeLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    margin: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  thumb: {
    width: 40,
    height: 56,
    borderRadius: 3,
  },
  thumbPlaceholder: {
    width: 40,
    height: 56,
    borderRadius: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resultMeta: { flex: 1, gap: 3 },
  resultTitle: { fontSize: 14, fontWeight: '600' },
  resultAuthor: { fontSize: 13 },
  addBtn: { fontSize: 14, fontWeight: '700' },
  cameraContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#000',
  },
  scanFrame: {
    position: 'absolute',
    top: '30%',
    left: '10%',
    right: '10%',
    height: 100,
  },
  scanCornerTL: {
    ...cornerStyle,
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
  },
  scanCornerTR: {
    ...cornerStyle,
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
  },
  scanCornerBL: {
    ...cornerStyle,
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
  },
  scanCornerBR: {
    ...cornerStyle,
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
  },
  scanHint: {
    position: 'absolute',
    bottom: 48,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  scanHintText: {
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    fontSize: 13,
  },
  permText: {
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 22,
  },
  permBtn: {
    backgroundColor: palette.purple,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  permBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
});
