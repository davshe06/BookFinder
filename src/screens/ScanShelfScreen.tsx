import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { useIsFocused } from '@react-navigation/native';
import { matchAllText } from '../utils/bookIndex';
import { DEFAULT_MATCH_THRESHOLD, getMatchThreshold } from '../services/prefs';
import { OverlayHighlight } from '../components/OverlayHighlight';
import { ScanMatch } from '../types';
import { palette } from '../theme';
import { useTheme } from '../hooks/useTheme';

const CAPTURE_INTERVAL_MS = 300;
const MATCH_DEBOUNCE_MS = 2000;

export function ScanShelfScreen() {
  const colors = useTheme();
  const isFocused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const isProcessing = useRef(false);
  const matchMapRef = useRef<Map<string, ScanMatch>>(new Map());
  const knownMatchIds = useRef<Set<string>>(new Set());
  const thresholdRef = useRef(DEFAULT_MATCH_THRESHOLD);
  const [activeMatches, setActiveMatches] = useState<ScanMatch[]>([]);
  const [screenSize, setScreenSize] = useState(() => {
    const { width, height } = Dimensions.get('window');
    return { width, height };
  });
  const [isActive, setIsActive] = useState(true);

  const clearMatches = useCallback(() => {
    matchMapRef.current.clear();
    knownMatchIds.current.clear();
    setActiveMatches([]);
  }, []);

  // Reload the user-configurable threshold whenever the tab gains focus,
  // and stop tracking matches when it loses focus.
  useEffect(() => {
    if (isFocused) {
      getMatchThreshold().then((t) => {
        thresholdRef.current = t;
      });
    } else {
      clearMatches();
    }
  }, [isFocused, clearMatches]);

  const processFrame = useCallback(async () => {
    if (isProcessing.current || !cameraRef.current) return;

    isProcessing.current = true;
    let photoUri: string | null = null;

    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.3 });
      if (!photo) return;
      photoUri = photo.uri;
      if (!photo.width || !photo.height) return;

      const result = await TextRecognition.recognize(photo.uri);

      const blocks = (result.blocks ?? []).map((block) => ({
        text: block.text,
        frame: block.frame as Record<string, number> | undefined,
        lines: (block.lines ?? []).map((line) => ({
          text: line.text,
          frame: line.frame as Record<string, number> | undefined,
        })),
      }));

      const matches = matchAllText(blocks, thresholdRef.current);
      const now = Date.now();
      const newMatchIds = new Set(matches.map((m) => m.bookId));

      // Haptic pulse for books entering the frame for the first time
      for (const id of newMatchIds) {
        if (!knownMatchIds.current.has(id)) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
      }
      knownMatchIds.current = newMatchIds;

      // Camera preview uses aspect-fill: the photo is scaled uniformly to
      // cover the screen and the overflow is cropped equally on both sides.
      const scale = Math.max(
        screenSize.width / photo.width,
        screenSize.height / photo.height,
      );
      const offsetX = (photo.width * scale - screenSize.width) / 2;
      const offsetY = (photo.height * scale - screenSize.height) / 2;

      const updated = new Map<string, ScanMatch>(matchMapRef.current);

      for (const match of matches) {
        if (!match.frame) continue; // no geometry from OCR — skip overlay
        updated.set(match.bookId, {
          bookId: match.bookId,
          title: match.title,
          author: match.author,
          confidence: match.confidence,
          lastSeen: now,
          frame: {
            x: match.frame.x * scale - offsetX,
            y: match.frame.y * scale - offsetY,
            width: match.frame.width * scale,
            height: match.frame.height * scale,
          },
        });
      }

      // Keep highlights stable for the debounce window even if the frame shifts
      for (const [id, m] of updated) {
        if (!newMatchIds.has(id) && now - m.lastSeen > MATCH_DEBOUNCE_MS) {
          updated.delete(id);
        }
      }

      matchMapRef.current = updated;
      setActiveMatches(Array.from(updated.values()));
    } catch {
      // Swallow errors to keep the capture loop running
    } finally {
      // Each capture writes a JPEG to the cache; delete it or scanning
      // for a few minutes fills the disk.
      if (photoUri) {
        FileSystem.deleteAsync(photoUri, { idempotent: true }).catch(() => {});
      }
      isProcessing.current = false;
    }
  }, [screenSize]);

  useEffect(() => {
    if (!permission?.granted || !isActive || !isFocused) return;

    const interval = setInterval(processFrame, CAPTURE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [permission?.granted, isActive, isFocused, processFrame]);

  if (!permission) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={palette.purple} />
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Text style={[styles.permTitle, { color: colors.text }]}>Camera needed</Text>
          <Text style={[styles.permBody, { color: colors.textSecondary }]}>
            ShelfMatch needs camera access to scan your bookshelf and recognize titles.
          </Text>
          <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
            <Text style={styles.permBtnText}>Grant Access</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View
      style={styles.fullScreen}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setScreenSize({ width, height });
      }}
    >
      {/* Unmounting on blur releases the camera when the tab isn't visible */}
      {isFocused && (
        <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
      )}

      {/* Overlay: match highlights — pointerEvents none so touches pass through */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {activeMatches.map((match) => (
          <OverlayHighlight key={match.bookId} match={match} />
        ))}
      </View>

      {/* UI controls */}
      <SafeAreaView style={styles.uiLayer} pointerEvents="box-none">
        {/* Top bar */}
        <View style={styles.topBar}>
          <View style={styles.topPill}>
            <Text style={styles.topPillText}>
              {activeMatches.length > 0
                ? `${activeMatches.length} book${activeMatches.length > 1 ? 's' : ''} found`
                : 'Point at your bookshelf'}
            </Text>
          </View>
        </View>

        {/* Bottom controls */}
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.toggleBtn, !isActive && styles.toggleBtnOff]}
            onPress={() => {
              setIsActive((prev) => !prev);
              if (isActive) clearMatches();
            }}
          >
            <Text style={styles.toggleBtnText}>
              {isActive ? '⏸ Pause' : '▶ Resume'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  fullScreen: { flex: 1, backgroundColor: '#000' },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 16,
  },
  uiLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  topBar: {
    alignItems: 'center',
    paddingTop: 8,
  },
  topPill: {
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
  },
  topPillText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  bottomBar: {
    paddingBottom: 16,
    alignItems: 'center',
  },
  toggleBtn: {
    backgroundColor: palette.purple,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 24,
  },
  toggleBtnOff: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  toggleBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  permTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  permBody: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
  permBtn: {
    backgroundColor: palette.purple,
    paddingHorizontal: 28,
    paddingVertical: 13,
    borderRadius: 14,
  },
  permBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
});
