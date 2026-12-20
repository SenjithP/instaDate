import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { SessionExpiryScreen } from '../screens/SessionExpiryScreen';
import { draftStorage } from '../services/draftStorage';
import { colors } from '../theme/tokens';
import { StyleSheet, View, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';

export default function SessionExpiryRoute() {
  const { user, isLoading, isAuthenticated, getAllDrafts } = useAuth();
  const [draftData, setDraftData] = useState<Record<string, unknown>>({});

  // Load preserved safe drafts and recovery context even after auth tokens are cleared
  useEffect(() => {
    let active = true;
    async function loadDrafts() {
      const drafts = await getAllDrafts();
      const recovery = await draftStorage.getRecoveryContext();
      if (!active) return;
      if (recovery && (!user?.id || recovery.userId === user.id)) {
        setDraftData({
          ...drafts,
          ...(recovery.draftText ? { chatDraft: { text: recovery.draftText, route: recovery.route } } : {}),
        });
      } else {
        setDraftData(drafts);
      }
    }
    void loadDrafts();
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id, getAllDrafts]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  const handleSignInAgain = () => {
    router.replace('/?authMethod=email&emailMode=password' as never);
  };

  return <SessionExpiryScreen onSignInAgain={handleSignInAgain} draftData={draftData} />;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.canvasBase,
  },
});