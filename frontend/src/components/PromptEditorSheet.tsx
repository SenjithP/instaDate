import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PROMPT_MAX_LENGTH,
  PROMPT_MIN_LENGTH,
  type PromptConfig,
} from '../schemas/mediaPromptsSchema';
import { colors, fonts } from '../theme/tokens';
import { PrimaryGradientButton } from './PrimaryGradientButton';

interface PromptEditorSheetProps {
  prompt: PromptConfig | null;
  icon: React.ReactNode;
  initialValue: string;
  onSave: (value: string) => void;
  onClose: () => void;
}

export function PromptEditorSheet({
  prompt,
  icon,
  initialValue,
  onSave,
  onClose,
}: PromptEditorSheetProps) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(initialValue);

  if (!prompt) {
    return null;
  }

  const trimmedLength = text.trim().length;
  const isTooShort = trimmedLength < PROMPT_MIN_LENGTH;
  const isValid =
    trimmedLength >= PROMPT_MIN_LENGTH && trimmedLength <= PROMPT_MAX_LENGTH;

  return (
    <Modal
      visible={Boolean(prompt)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom, 20) + 16 },
            ]}
            onPress={() => undefined}
          >
            <View style={styles.handle} />

            <View style={styles.headerRow}>
              <View style={styles.iconBadge}>{icon}</View>
              <View style={styles.headerText}>
                <Text style={styles.title}>{prompt.title}</Text>
                <Text style={styles.subtitle}>{prompt.subtitle}</Text>
              </View>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close prompt editor"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            </View>

            <View style={styles.inputBox}>
              <TextInput
                value={text}
                onChangeText={(next) => setText(next.slice(0, PROMPT_MAX_LENGTH))}
                placeholder={prompt.placeholder}
                placeholderTextColor={colors.textPlaceholder}
                multiline
                maxLength={PROMPT_MAX_LENGTH}
                autoFocus
                textAlignVertical="top"
                style={styles.textInput}
                accessibilityLabel={prompt.title}
              />
            </View>

            <View style={styles.counterRow}>
              <Text style={styles.hintText}>
                {isTooShort
                  ? `Write at least ${PROMPT_MIN_LENGTH} characters`
                  : 'Looking good!'}
              </Text>
              <Text
                style={[
                  styles.counterText,
                  isTooShort && styles.counterMuted,
                ]}
              >
                {trimmedLength}/{PROMPT_MAX_LENGTH}
              </Text>
            </View>

            <PrimaryGradientButton
              label="Save Prompt"
              onPress={() => onSave(text.trim())}
              isDisabledStyle={!isValid}
              disabled={!isValid}
            />
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: colors.backdropModal,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: colors.borderSheet,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderChipSoft,
    alignSelf: 'center',
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.cardIconBadgeBg,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textCardSubtitle,
    marginTop: 2,
  },
  cancelText: {
    fontFamily: fonts.semiBold,
    fontSize: 14.5,
    color: colors.textMuted,
  },
  inputBox: {
    minHeight: 120,
    maxHeight: 160,
    borderRadius: 18,
    borderWidth: 1.3,
    borderColor: colors.borderChipSoft,
    backgroundColor: colors.cardCompletedBg,
    padding: 14,
  },
  textInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.brandPrimary,
    minHeight: 92,
  },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 16,
  },
  hintText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textMuted,
  },
  counterText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
  counterMuted: {
    color: colors.textPlaceholder,
  },
});
