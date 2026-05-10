import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { BookStatus } from '../types';
import { palette } from '../theme';

const STATUS_CONFIG: Record<BookStatus, { label: string; color: string }> = {
  want: { label: 'Want', color: palette.want },
  owned: { label: 'Owned', color: palette.owned },
  found: { label: 'Found', color: palette.found },
};

interface StatusBadgeProps {
  status: BookStatus;
  onPress?: () => void;
  size?: 'sm' | 'md';
}

export function StatusBadge({ status, onPress, size = 'md' }: StatusBadgeProps) {
  const { label, color } = STATUS_CONFIG[status];
  const isSmall = size === 'sm';

  const badge = (
    <View
      style={[
        styles.badge,
        { backgroundColor: `${color}22`, borderColor: color },
        isSmall && styles.badgeSm,
      ]}
    >
      <Text style={[styles.label, { color }, isSmall && styles.labelSm]}>
        {label}
      </Text>
    </View>
  );

  if (onPress) {
    return <TouchableOpacity onPress={onPress}>{badge}</TouchableOpacity>;
  }
  return badge;
}

export function StatusPicker({
  current,
  onChange,
}: {
  current: BookStatus;
  onChange: (s: BookStatus) => void;
}) {
  const statuses: BookStatus[] = ['want', 'owned', 'found'];
  return (
    <View style={styles.picker}>
      {statuses.map((s) => {
        const { label, color } = STATUS_CONFIG[s];
        const active = s === current;
        return (
          <TouchableOpacity
            key={s}
            onPress={() => onChange(s)}
            style={[
              styles.pickerItem,
              { borderColor: color },
              active && { backgroundColor: color },
            ]}
          >
            <Text style={[styles.pickerLabel, { color: active ? '#fff' : color }]}>
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeSm: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  labelSm: {
    fontSize: 11,
  },
  picker: {
    flexDirection: 'row',
    gap: 8,
  },
  pickerItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  pickerLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
});
