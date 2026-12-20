import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

export default function MeetNowRedirectRoute() {
  const router = useRouter();
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();

  useEffect(() => {
    if (!matchId) {
      router.replace('/(tabs)/chats');
      return;
    }
    router.replace(
      `/plan-date?matchId=${encodeURIComponent(matchId)}&mode=NOW` as never
    );
  }, [matchId, router]);

  return (
    <View style={styles.root}>
      <ActivityIndicator size="large" color="#C81E68" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF9FB',
  },
});
