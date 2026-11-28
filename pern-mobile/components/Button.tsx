import React from 'react';
import { TouchableOpacity, Text, StyleSheet, ActivityIndicator, ViewStyle } from 'react-native';

interface Props {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'danger';
  style?: ViewStyle;
}

export default function Button({ title, onPress, disabled, variant = 'primary', style }: Props) {
  const bg = variant === 'danger' ? '#ef4444' : '#10b981';

  return (
    <TouchableOpacity
      style={[styles.button, { backgroundColor: disabled ? '#334155' : bg }, style]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.7}
    >
      {disabled ? (
        <ActivityIndicator size="small" color="#fff" />
      ) : (
        <Text style={styles.text}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});
