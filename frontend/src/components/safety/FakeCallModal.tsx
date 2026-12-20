import React, { useEffect } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fonts } from '../../theme/tokens';

export interface FakeCallModalProps {
  visible: boolean;
  callerName?: string | null;
  onDismiss: () => void;
}

function stopVibrationSafely(): void {
  try {
    Vibration.cancel();
  } catch {
    // Ignore in runtimes without Vibration
  }
}

export function FakeCallModal({
  visible,
  callerName,
  onDismiss,
}: FakeCallModalProps) {
  const insets = useSafeAreaInsets();
  const displayCaller = callerName?.trim() || 'Trusted Contact';

  useEffect(() => {
    if (!visible) {
      stopVibrationSafely();
      return;
    }
    try {
      Vibration.vibrate([0, 400, 300, 400], true);
    } catch {
      // Vibration unavailable in current runtime
    }
    return () => {
      stopVibrationSafely();
    };
  }, [visible]);

  const handleDismiss = () => {
    stopVibrationSafely();
    onDismiss();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleDismiss}
    >
      <View
        style={[
          styles.root,
          {
            paddingTop: insets.top + 64,
            paddingBottom: Math.max(insets.bottom, 32) + 32,
          },
        ]}
        testID="fake-call-modal"
      >
        <View style={styles.header}>
          <Text style={styles.incomingLabel}>Incoming call...</Text>
          <Text style={styles.callerName} testID="fake-caller-name">
            {displayCaller}
          </Text>
          <Text style={styles.deviceLabel}>Mobile</Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={handleDismiss}
            style={[styles.actionBtn, styles.declineBtn]}
            testID="fake-call-decline-btn"
          >
            <Text style={styles.actionText}>Decline</Text>
          </Pressable>
          <Pressable
            onPress={handleDismiss}
            style={[styles.actionBtn, styles.acceptBtn]}
            testID="fake-call-accept-btn"
          >
            <Text style={styles.actionText}>Accept</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#111827',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  header: {
    alignItems: 'center',
    gap: 10,
  },
  incomingLabel: {
    color: '#9CA3AF',
    fontSize: 15,
    fontFamily: fonts.regular,
  },
  callerName: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '700',
    fontFamily: fonts.bold,
    textAlign: 'center',
  },
  deviceLabel: {
    color: '#D1D5DB',
    fontSize: 15,
    fontFamily: fonts.regular,
  },
  actions: {
    flexDirection: 'row',
    gap: 36,
  },
  actionBtn: {
    paddingHorizontal: 28,
    paddingVertical: 16,
    borderRadius: 999,
  },
  declineBtn: {
    backgroundColor: '#DC2626',
  },
  acceptBtn: {
    backgroundColor: '#16A34A',
  },
  actionText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
    fontFamily: fonts.bold,
  },
});
