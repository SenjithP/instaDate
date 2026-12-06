import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInUp,
  FadeOutUp,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../theme/tokens';
import { SparkleIcon } from './SparkleIcon';

export interface ToastPayload {
  title: string;
  message?: string;
  variant?: 'info' | 'error' | 'success';
}

interface LavenderToastProps {
  toast: ToastPayload | null;
  onDismiss: () => void;
}

export function LavenderToast({ toast, onDismiss }: LavenderToastProps) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDismiss, 3200);
    return () => clearTimeout(timer);
  }, [onDismiss, toast]);

  if (!toast) return null;

  const isError = toast.variant === 'error';

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeInUp.duration(220)}
      exiting={reducedMotion ? undefined : FadeOutUp.duration(180)}
      style={[styles.wrapper, { top: insets.top + 12 }]}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={onDismiss}
        accessibilityRole="alert"
        style={[
          styles.card,
          isError ? styles.cardError : styles.cardInfo,
        ]}
      >
        <View style={styles.iconWrap}>
          <SparkleIcon
            size={18}
            color={isError ? colors.error : colors.textSubtlePurple}
          />
        </View>
        <View style={styles.textCol}>
          <Text style={[styles.title, isError && styles.titleError]}>
            {toast.title}
          </Text>
          {toast.message ? (
            <Text style={styles.message}>{toast.message}</Text>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 50,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1.2,
    ...Platform.select({
      ios: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.16,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      },
      android: {
        elevation: 6,
      },
      default: {
        shadowColor: colors.brandPrimary,
        shadowOpacity: 0.16,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
      },
    }),
  },
  cardInfo: {
    backgroundColor: colors.toastInfoBg,
    borderColor: colors.borderInput,
  },
  cardError: {
    backgroundColor: colors.toastErrorBg,
    borderColor: colors.error,
  },
  iconWrap: {
    marginRight: 10,
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
  titleError: {
    color: colors.error,
  },
  message: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.textSecondary,
  },
});
