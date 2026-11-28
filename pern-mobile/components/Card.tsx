import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

interface Props {
  title: string;
  value?: string;
  unit?: string;
  accent?: string;
  fullWidth?: boolean;
  children?: React.ReactNode;
}

export default function Card({ title, value, unit, accent = '#10b981', fullWidth, children }: Props) {
  return (
    <View style={[styles.card, fullWidth && styles.fullWidth, { borderLeftColor: accent }]}>
      <Text style={styles.title}>{title}</Text>
      {value !== undefined && (
        <View style={styles.valueRow}>
          <Text style={[styles.value, { color: accent }]}>{value}</Text>
          {unit && <Text style={styles.unit}>{unit}</Text>}
        </View>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 12,
    padding: 16,
    borderLeftWidth: 3,
    minWidth: '48%',
  },
  fullWidth: {
    width: '100%',
  },
  title: {
    fontSize: 12,
    color: '#94a3b8',
    fontWeight: '500',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  value: {
    fontSize: 28,
    fontWeight: '700',
  },
  unit: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '500',
  },
});
