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
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { matchAllText } from '../utils/bookIndex';
import { OverlayHighlight } from '../components/OverlayHighlight';
import { ScanMatch } from '../types';
import { palette } from '../theme';
import { useTheme } from '../hooks/useTheme';

const CAPTURE_INTERVAL_MS = 300;
const MATCH_DEBOUNCE_MS = 2000;
const MATCH_THRESHOLD = 0.75;

interface ActiveMatch extends ScanMatch {
  frame: { x: number; y: number; width: number; height: number };
}

export function ScanShelfScreen() {
  const colors = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const isProcessing = useRef(false);
  const matchMapRef = useRef<Map<string, ActiveMatch>>(new Map());
  const knownMatchIds = useRef<Set<string>>(new Set());
  const [activeMatches, setActiveMatches] = useState<ActiveMatch[]>([]);
  const [screenSize, setScreenSize] = useState(() => Dimensions.get('window'));
  const [isActive, setIsActive] = useState(true);

  const processFrame = useCallback(async () => {
    if (!isActive || isProcessing.current || !cameraRef.current) return;

    isProcessing.current = true;
    const start = Date.now();

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.3,
        skipProcessing: true,
      });

      const result = await TextRecognition.recognize(photo.uri);

      const elapsed = Date.now() - start;
      if (elapsed > 280) {
        // If we're close to the budget, skip frame-level overlay update
        // to avoid chewing into the next frame's time
      }

      const scaleX = screenSize.width / photo.width;
      const scaleY = screenSize.height / photo.height;

      const blocks = result.blocks.map((block: {
        text: string;
        frame: { x: number; y: number; width: number; height: number };
      }) => ({
        text: block.text,
        frame: block.frame,
      }));

      const matchResults = matchAllText(blocks, MATCH_THRESHOLD);
      const now = Date.now();
      const newMatchIds = new Set(matchResults.keys());

      // Haptic for newly-detected books
      for (const id of newMatchIds) {
        if (!knownMatchIds.current.has(id)) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        }
      }
      knownMatchIds.current = newMatchIds;

      // Build updated match map (merge with existing for 2s debounce)
      const updated = new Map<string, ActiveMatch>(matchMapRef.current);

      for (const [id, match] of matchResults) {
        // Find the corresponding block frame
        const blockIdx = blocks.findIndex((b: { text: string }) =>
          b.text.includes(match.title) ||
          b.text.toLowerCase().includes(match.author.toLowerCase()),
        );
        const rawFrame = blockIdx >= 0 ? blocks[blockIdx].frame : { x: 0, y: 0, width: 100, height: 40 };

        updated.set(id, {
          bookId: id,
          title: match.title,
          author: match.author,
          confidence: match.confidence,
          lastSeen: now,
          frame: {
            x: rawFrame.x * scaleX,
            y: rawFrame.y * scaleY,
            width: rawFrame.width * scaleX,
            height: rawFrame.height * scaleY,
          },
        });
      }

      // Expire stale matches after debounce window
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
      isProcessing.current = false;
    }
  }, [isActive, screenSize]);

  useEffect(() => {
    if (!permission?.granted || !isActive) return;

    const interval = setInterval(processFrame, CAPTURE_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [permission?.granted, isActive, processFrame]);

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
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
      />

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
              if (isActive) {
                matchMapRef.current.clear();
                knownMatchIds.current.clear();
                setActiveMatches([]);
              }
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
