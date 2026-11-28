import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList } from 'react-native';
import Card from '../components/Card';
import { api, AlertItem } from '../lib/api';

export default function AlertsScreen() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  useEffect(() => {
    api.getAlerts().then(setAlerts).catch(() => {});
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Alerts</Text>
      <FlatList
        data={alerts}
        keyExtractor={(item, index) => item.id || `${index}`}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>No active alerts</Text>
        }
        renderItem={({ item }) => (
          <Card
            title={item.severity || 'Alert'}
            value={item.message || item.type || 'Unknown'}
            accent={
              item.severity === 'critical'
                ? '#ef4444'
                : item.severity === 'warning'
                ? '#f59e0b'
                : '#06b6d4'
            }
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#f1f5f9',
    padding: 20,
    paddingTop: 60,
  },
  list: {
    padding: 20,
    gap: 12,
  },
  empty: {
    color: '#64748b',
    textAlign: 'center',
    marginTop: 40,
  },
});
