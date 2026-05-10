import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { ScanMatch } from '../types';
import { palette } from '../theme';

interface Props {
  match: ScanMatch;
}

export function OverlayHighlight({ match }: Props) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [opacity]);

  const { x, y, width, height } = match.frame;
  const confidencePct = Math.round(match.confidence * 100);

  return (
    <Animated.View style={[styles.container, { left: x, top: y, width, height, opacity }]}>
      {/* Highlight box */}
      <View style={styles.box} />

      {/* Badge above the box */}
      <View style={[styles.badge, { bottom: height + 6 }]}>
        <Text style={styles.badgeTitle} numberOfLines={1}>
          {match.title}
        </Text>
        <Text style={styles.badgeAuthor} numberOfLines={1}>
          {match.author}
        </Text>
        <Text style={styles.badgeConf}>{confidencePct}%</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
  },
  box: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderColor: palette.owned,
    borderRadius: 4,
    backgroundColor: 'rgba(76, 175, 80, 0.15)',
  },
  badge: {
    position: 'absolute',
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.82)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: 200,
    flexDirection: 'column',
    gap: 1,
  },
  badgeTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  badgeAuthor: {
    color: '#CCCCCC',
    fontSize: 11,
  },
  badgeConf: {
    color: palette.owned,
    fontSize: 10,
    fontWeight: '600',
  },
});
