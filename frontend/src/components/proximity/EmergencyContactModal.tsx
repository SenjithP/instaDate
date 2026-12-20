import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useDiscovery } from '../../context/DiscoveryContext';
import { proximityApi } from '../../services/proximityApi';
import { colors, fonts, radii, shadows } from '../../theme/tokens';
import { PrimaryGradientButton } from '../PrimaryGradientButton';
import { ResponsiveContainer } from '../ui/ResponsiveContainer';

interface EmergencyContactModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export function EmergencyContactModal({
  visible,
  onClose,
  onSaved,
}: EmergencyContactModalProps) {
  const { emergencyContact, refreshEmergencyContact } = useDiscovery();
  const [name, setName] = useState(emergencyContact?.name ?? '');
  const [phone, setPhone] = useState(emergencyContact?.phone ?? '+91');
  const [relation, setRelation] = useState(emergencyContact?.relation ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedName) {
      setError('Please enter your emergency contact name.');
      return;
    }
    if (!/^\+?\d{10,15}$/.test(trimmedPhone.replace(/[\s-]/g, ''))) {
      setError('Please enter a valid phone number (e.g. +919876543210).');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await proximityApi.saveEmergencyContact({
        name: trimmedName,
        phone: trimmedPhone.startsWith('+') ? trimmedPhone : `+91${trimmedPhone}`,
        ...(relation.trim() ? { relation: relation.trim() } : {}),
      });
      await refreshEmergencyContact();
      onSaved?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save emergency contact.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <ResponsiveContainer maxWidth={440}>
        <View style={[styles.card, shadows.floating]}>
          <Text style={styles.title}>Emergency &amp; Trusted Contact</Text>
          <Text style={styles.subtitle}>
            Optional safety contact synced with your Safety Center. We only alert
            confirmed contacts if you trigger SOS or share a date plan.
          </Text>

          <Text style={styles.label}>Contact Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Mom / Priya"
            placeholderTextColor={colors.textPlaceholder}
            style={styles.input}
          />

          <Text style={styles.label}>Phone Number (+91)</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="+919876543210"
            placeholderTextColor={colors.textPlaceholder}
            style={styles.input}
          />

          <Text style={styles.label}>Relation (optional)</Text>
          <TextInput
            value={relation}
            onChangeText={setRelation}
            placeholder="Sister, Friend, Parent..."
            placeholderTextColor={colors.textPlaceholder}
            style={styles.input}
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actions}>
            <PrimaryGradientButton
              label={saving ? 'Saving...' : 'Save & Continue'}
              onPress={() => void handleSave()}
              disabled={saving}
            />
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
        </ResponsiveContainer>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.backdropModal,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.modal,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.borderSheet,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
    marginBottom: 6,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
    marginBottom: 16,
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textBrandMedium,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    backgroundColor: colors.cardCompletedBg,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.brandPrimary,
    marginBottom: 12,
  },
  error: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: '#DC2626',
    marginBottom: 10,
  },
  actions: {
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  cancelText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textMuted,
  },
});
