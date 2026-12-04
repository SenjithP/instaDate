import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import { AuthSheetModal, type AuthModalMethod } from '../components/AuthSheetModal';
import { useAuth } from '../context/AuthContext';
import { HomeScreen } from '../screens/HomeScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { colors } from '../theme/tokens';

export default function IndexRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const [activeMethod, setActiveMethod] = useState<AuthModalMethod>(null);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (isAuthenticated) {
    return <HomeScreen />;
  }

  return (
    <>
      <WelcomeScreen
        onContinueWithWhatsApp={() => setActiveMethod('whatsapp')}
        onContinueWithGoogle={() => setActiveMethod('google')}
        onContinueWithEmail={() => setActiveMethod('email')}
        onPressTermsAndPrivacy={() =>
          Alert.alert(
            'Terms & Privacy Policy',
            'Terms of Service and Privacy Policy will open here.'
          )
        }
      />
      <AuthSheetModal
        key={activeMethod ?? 'closed'}
        method={activeMethod}
        onClose={() => setActiveMethod(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FDFBFE',
  },
});
