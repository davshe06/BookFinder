import React, { useRef } from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import { Book } from '../db/models/Book';
import { BookStatus } from '../types';
import { palette, ThemeColors } from '../theme';
import { StatusBadge } from './StatusBadge';

interface BookCardProps {
  book: Book;
  colors: ThemeColors;
  onStatusChange: (status: BookStatus) => void;
  onDelete: () => void;
}

export function BookCard({ book, colors, onStatusChange, onDelete }: BookCardProps) {
  const swipeRef = useRef<Swipeable>(null);

  const renderRightActions = (
    _progress: Animated.AnimatedInterpolation<number>,
    dragX: Animated.AnimatedInterpolation<number>,
  ) => {
    const scale = dragX.interpolate({
      inputRange: [-80, 0],
      outputRange: [1, 0.6],
      extrapolate: 'clamp',
    });

    return (
      <TouchableOpacity
        style={styles.deleteAction}
        onPress={() => {
          swipeRef.current?.close();
          onDelete();
        }}
      >
        <Animated.Text style={[styles.deleteText, { transform: [{ scale }] }]}>
          Delete
        </Animated.Text>
      </TouchableOpacity>
    );
  };

  const statuses: BookStatus[] = ['want', 'owned', 'found'];
  const currentIndex = statuses.indexOf(book.status as BookStatus);
  const nextStatus = statuses[(currentIndex + 1) % statuses.length];

  const coverSource = book.coverCachedPath
    ? { uri: `file://${book.coverCachedPath}` }
    : book.coverUrl
    ? { uri: book.coverUrl }
    : null;

  return (
    <Swipeable ref={swipeRef} renderRightActions={renderRightActions} overshootRight={false}>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {coverSource ? (
          <Image source={coverSource} style={styles.cover} resizeMode="cover" />
        ) : (
          <View style={[styles.coverPlaceholder, { backgroundColor: colors.cardAlt }]}>
            <Text style={styles.coverPlaceholderText}>📚</Text>
          </View>
        )}

        <View style={styles.meta}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {book.title}
          </Text>
          <Text style={[styles.author, { color: colors.textSecondary }]} numberOfLines={1}>
            {book.author}
          </Text>
          {book.isbn ? (
            <Text style={[styles.isbn, { color: colors.textSecondary }]}>
              ISBN {book.isbn}
            </Text>
          ) : null}
        </View>

        <StatusBadge
          status={book.status as BookStatus}
          onPress={() => onStatusChange(nextStatus)}
          size="sm"
        />
      </View>
    </Swipeable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  cover: {
    width: 48,
    height: 68,
    borderRadius: 4,
  },
  coverPlaceholder: {
    width: 48,
    height: 68,
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  coverPlaceholderText: {
    fontSize: 22,
  },
  meta: {
    flex: 1,
    gap: 3,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
  },
  author: {
    fontSize: 13,
  },
  isbn: {
    fontSize: 11,
  },
  deleteAction: {
    backgroundColor: palette.danger,
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
  },
  deleteText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
});
