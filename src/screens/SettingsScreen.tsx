import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Q } from '@nozbe/watermelondb';
import { database } from '../db';
import { Book } from '../db/models/Book';
import { useSession } from '../context/SessionContext';
import { useTheme } from '../hooks/useTheme';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { createList, joinList } from '../services/sync';
import {
  DEFAULT_MATCH_THRESHOLD,
  MAX_MATCH_THRESHOLD,
  MIN_MATCH_THRESHOLD,
  getMatchThreshold,
  setMatchThreshold,
} from '../services/prefs';
import { palette } from '../theme';

function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export function SettingsScreen() {
  const { session, saveSession, clearSession } = useSession();
  const colors = useTheme();
  const isOnline = useNetworkStatus();

  const [displayName, setDisplayName] = useState(session?.displayName ?? '');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [listName, setListName] = useState('');
  const [loading, setLoading] = useState(false);
  const [threshold, setThresholdState] = useState(DEFAULT_MATCH_THRESHOLD);

  useEffect(() => {
    getMatchThreshold().then(setThresholdState);
  }, []);

  const adjustThreshold = (delta: number) => {
    const next =
      Math.round(
        Math.min(MAX_MATCH_THRESHOLD, Math.max(MIN_MATCH_THRESHOLD, threshold + delta)) * 100,
      ) / 100;
    setThresholdState(next);
    setMatchThreshold(next).catch(console.warn);
  };

  const handleCreateList = async () => {
    if (!isOnline) {
      Alert.alert('Offline', 'You need an internet connection to create a list.');
      return;
    }
    const name = listName.trim() || (displayName.trim() ? `${displayName.trim()}'s Shelf` : 'My Shelf');
    const code = generateJoinCode();

    setLoading(true);
    const listId = await createList(name, code);
    setLoading(false);

    if (!listId) {
      Alert.alert('Error', 'Could not create a list. Check your Supabase configuration.');
      return;
    }

    await saveSession({
      listId,
      joinCode: code,
      displayName: displayName.trim() || 'Reader',
    });
    setListName('');
  };

  const handleJoinList = async () => {
    const code = joinCodeInput.trim().toUpperCase();
    if (code.length !== 6) {
      Alert.alert('Invalid code', 'Join codes are 6 characters long.');
      return;
    }
    if (!isOnline) {
      Alert.alert('Offline', 'You need an internet connection to join a list.');
      return;
    }

    setLoading(true);
    const list = await joinList(code);
    setLoading(false);

    if (!list) {
      Alert.alert('Not found', 'No list found with that code. Double-check and try again.');
      return;
    }

    await saveSession({
      listId: list.id,
      joinCode: code,
      displayName: displayName.trim() || 'Reader',
    });
    setJoinCodeInput('');
  };

  const handleLeaveList = () => {
    Alert.alert(
      'Leave list?',
      'Your local book data will be cleared. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            // Clear local books for this list
            if (session?.listId) {
              const books = await database
                .get<Book>('books')
                .query(Q.where('list_id', session.listId))
                .fetch();
              await database.write(async () => {
                for (const b of books) await b.destroyPermanently();
              });
            }
            await clearSession();
          },
        },
      ],
    );
  };

  const copyJoinCode = async () => {
    if (session?.joinCode) {
      await Clipboard.setStringAsync(session.joinCode);
      Alert.alert('Copied!', `Join code "${session.joinCode}" copied to clipboard.`);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>Settings</Text>

        {/* Display name */}
        <Section title="Your Name" colors={colors}>
          <TextInput
            style={[styles.input, { backgroundColor: colors.input, color: colors.inputText, borderColor: colors.border }]}
            placeholder="Display name"
            placeholderTextColor={colors.textSecondary}
            value={displayName}
            onChangeText={setDisplayName}
            autoCapitalize="words"
            onBlur={() => {
              if (session && displayName.trim()) {
                saveSession({ ...session, displayName: displayName.trim() });
              }
            }}
          />
        </Section>

        {/* Scanner sensitivity */}
        <Section title="Shelf Scanner" colors={colors}>
          <View style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.rowContent}>
              <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>
                Match sensitivity
              </Text>
              <Text style={[styles.thresholdValue, { color: colors.text }]}>
                {Math.round(threshold * 100)}%
              </Text>
            </View>
            <View style={styles.stepper}>
              <TouchableOpacity
                style={[styles.stepBtn, { borderColor: palette.purple }]}
                onPress={() => adjustThreshold(-0.05)}
                disabled={threshold <= MIN_MATCH_THRESHOLD}
              >
                <Text style={[styles.stepBtnText, { color: palette.purple }]}>−</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.stepBtn, { borderColor: palette.purple }]}
                onPress={() => adjustThreshold(0.05)}
                disabled={threshold >= MAX_MATCH_THRESHOLD}
              >
                <Text style={[styles.stepBtnText, { color: palette.purple }]}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
          <Text style={[styles.hint, { color: colors.textSecondary }]}>
            How closely shelf text must match a book before it's highlighted. Lower it
            if books aren't being detected; raise it if you see wrong matches.
          </Text>
        </Section>

        {session ? (
          <>
            {/* Current list */}
            <Section title="Your List" colors={colors}>
              <View style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.rowContent}>
                  <Text style={[styles.rowLabel, { color: colors.textSecondary }]}>Join Code</Text>
                  <Text style={[styles.joinCode, { color: palette.purple }]}>
                    {session.joinCode}
                  </Text>
                </View>
                <TouchableOpacity style={styles.copyBtn} onPress={copyJoinCode}>
                  <Text style={[styles.copyBtnText, { color: palette.purple }]}>Copy</Text>
                </TouchableOpacity>
              </View>
              <Text style={[styles.hint, { color: colors.textSecondary }]}>
                Share this code with friends so they can join your list.
              </Text>
            </Section>

            {/* Leave list */}
            <Section title="Danger Zone" colors={colors}>
              <TouchableOpacity
                style={[styles.dangerBtn, { borderColor: palette.danger }]}
                onPress={handleLeaveList}
              >
                <Text style={[styles.dangerBtnText, { color: palette.danger }]}>
                  Leave List &amp; Reset
                </Text>
              </TouchableOpacity>
            </Section>
          </>
        ) : (
          <>
            {/* Create a list */}
            <Section title="Create a New List" colors={colors}>
              <TextInput
                style={[styles.input, { backgroundColor: colors.input, color: colors.inputText, borderColor: colors.border }]}
                placeholder="List name (optional)"
                placeholderTextColor={colors.textSecondary}
                value={listName}
                onChangeText={setListName}
                autoCapitalize="words"
              />
              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={handleCreateList}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>Create List</Text>
                )}
              </TouchableOpacity>
            </Section>

            {/* Join a list */}
            <Section title="Join an Existing List" colors={colors}>
              <TextInput
                style={[styles.input, { backgroundColor: colors.input, color: colors.inputText, borderColor: colors.border }]}
                placeholder="6-character join code"
                placeholderTextColor={colors.textSecondary}
                value={joinCodeInput}
                onChangeText={(t) => setJoinCodeInput(t.toUpperCase())}
                autoCapitalize="characters"
                maxLength={6}
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.btnDisabled]}
                onPress={handleJoinList}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>Join List</Text>
                )}
              </TouchableOpacity>
            </Section>
          </>
        )}

        <Text style={[styles.version, { color: colors.textSecondary }]}>
          ShelfMatch v1.0.0
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({
  title,
  children,
  colors,
}: {
  title: string;
  children: React.ReactNode;
  colors: ReturnType<typeof import('../hooks/useTheme').useTheme>;
}) {
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{title.toUpperCase()}</Text>
      <View style={styles.sectionContent}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 20, gap: 4 },
  screenTitle: {
    fontSize: 28,
    fontWeight: '700',
    marginBottom: 20,
  },
  section: {
    marginBottom: 24,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  sectionContent: {
    gap: 10,
  },
  input: {
    height: 48,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowContent: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 12 },
  joinCode: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 4,
    fontVariant: ['tabular-nums'],
  },
  thresholdValue: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stepper: {
    flexDirection: 'row',
    gap: 8,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBtnText: {
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 24,
  },
  copyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  copyBtnText: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 13, lineHeight: 18 },
  primaryBtn: {
    backgroundColor: palette.purple,
    borderRadius: 14,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  primaryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  dangerBtn: {
    borderRadius: 14,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  dangerBtnText: {
    fontSize: 15,
    fontWeight: '600',
  },
  version: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 20,
  },
});
