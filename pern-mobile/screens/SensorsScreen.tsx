import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList } from 'react-native';
import Card from '../components/Card';
import { api, SensorReading } from '../lib/api';

export default function SensorsScreen() {
  const [sensors, setSensors] = useState<SensorReading[]>([]);

  useEffect(() => {
    api.getSensors().then(setSensors).catch(() => {});
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sensors</Text>
      <FlatList
        data={sensors}
        keyExtractor={(item, index) => `${item.device || 'sensor'}-${index}`}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>No sensor data available</Text>
        }
        renderItem={({ item }) => (
          <Card
            title={item.device || 'Unknown Device'}
            value={item.pm25 !== undefined ? `${item.pm25}` : '--'}
            unit={item.pm25 !== undefined ? 'µg/m³' : ''}
            accent="#06b6d4"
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
