import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNetworkStatus } from '../hooks/useNetworkStatus';

export function OnlineIndicator() {
  const isOnline = useNetworkStatus();

  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: isOnline ? '#4CAF50' : '#F44336' }]} />
      <Text style={[styles.label, { color: isOnline ? '#4CAF50' : '#F44336' }]}>
        {isOnline ? 'Synced' : 'Offline'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
  },
});
