import * as Apple from 'expo-apple-authentication';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { signInWithNativeAppleFirebase } from '../config/firebase';

export default function AppleLogin() {
  const { signInWithApple } = useAuth();
  const busy = useRef(false);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    void Apple.isAvailableAsync().then(value => { if (active) setAvailable(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  if (!available) return null;
  return <Apple.AppleAuthenticationButton
    buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
    buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
    cornerRadius={18}
    style={{ width: '100%', height: 52 }}
    onPress={async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        await signInWithApple(await signInWithNativeAppleFirebase());
      } catch (error) {
        if ((error as { code?: string })?.code !== 'ERR_REQUEST_CANCELED') {
          Alert.alert('Apple sign-in unavailable', 'Please try again or use your original sign-in method.');
        }
      } finally {
        busy.current = false;
      }
    }}
  />;
}
