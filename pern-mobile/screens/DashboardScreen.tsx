import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import Card from '../components/Card';

export default function DashboardScreen() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Dashboard</Text>

      <View style={styles.grid}>
        <Card title="EHI Score" value="75" unit="/100" accent="#10b981" />
        <Card title="Active Devices" value="12" accent="#06b6d4" />
        <Card title="Alerts" value="3" accent="#f59e0b" />
        <Card title="Sensors Online" value="48" accent="#8b5cf6" />
      </View>

      <Card title="Environmental Health Index" value="75" unit="/100" accent="#10b981" fullWidth />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  content: {
    padding: 20,
    paddingTop: 60,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: 24,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
});
