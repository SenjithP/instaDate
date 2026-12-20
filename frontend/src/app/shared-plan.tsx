import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SecondaryButton } from '../components/SecondaryButton';
import { datingApi } from '../services/datingApi';
import { useAuth } from '../context/AuthContext';

export default function SharedPlan() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { isAuthenticated } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ id: string; message: string }>();
  const summary = result?.id === id ? result?.message : undefined;
  useEffect(() => {
    let active = true;
    if (!isAuthenticated || !id || typeof id !== 'string') return;
    const setSummary = (message: string) => setResult({ id, message });
    const refresh = () => datingApi.readSharedPlan(id).then(plan => {
      if (active) setSummary(plan.spotName + ' · ' + new Date(plan.scheduledTime).toLocaleString()
        + '\nLink expires ' + new Date(plan.expiresAt).toLocaleString());
    }).catch(() => {
      if (active) setSummary('Link expired, revoked or temporarily unavailable.');
    });
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => { active = false; clearInterval(timer); };
  }, [attempt, id, isAuthenticated]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
      <Text>{!isAuthenticated ? 'Sign in and reopen this link.' : !id ? 'Invalid link.' : summary || 'Loading shared plan...'}</Text>
      <SecondaryButton label="Retry" onPress={() => { setResult(undefined); setAttempt(n => n + 1); }} />
      <SecondaryButton label="Back" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
    </View>
  );
}
