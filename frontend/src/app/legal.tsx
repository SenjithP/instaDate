import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const resources = [
  ['Terms of Service', process.env.EXPO_PUBLIC_TERMS_URL],
  ['Privacy Policy', process.env.EXPO_PUBLIC_PRIVACY_URL],
  ['Request account deletion', process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL],
  ['Child safety standards', process.env.EXPO_PUBLIC_CHILD_SAFETY_URL],
] as const;

export default function Legal() {
  const [error, setError] = useState('');
  async function open(label: string, value?: string) {
    setError('');
    try {
      const url = new URL(value?.trim() ?? '');
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      await Linking.openURL(url.href);
    } catch {
      setError('Could not open ' + label + '. Tap the link to retry or visit Help Center.');
    }
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <ScrollView contentContainerStyle={{ padding: 24 }}>
        <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/')}>
          <Text style={styles.link}>Back</Text>
        </Pressable>
        <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: '700' }}>Terms &amp; Privacy Policy</Text>
        {resources.map(([label, value]) => (
          <Pressable key={label} accessibilityRole="link" onPress={() => void open(label, value)}>
            <Text style={styles.link}>{label}</Text>
          </Pressable>
        ))}
        {!!error && <Text accessibilityRole="alert" style={{ color: '#991b1b' }}>{error}</Text>}
        <Pressable accessibilityRole="button" onPress={() => router.push('/help-center')}>
          <Text style={styles.link}>Help Center</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 18, color: '#522587', textDecorationLine: 'underline', paddingVertical: 16 },
});
