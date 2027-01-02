import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CanvasStroke } from '../../../hooks/usePassTheCanvas';
import { colors, fonts } from '../../../theme/tokens';
import { CanvasSurface } from './CanvasSurface';

interface CanvasRevealProps {
  topStrokes: CanvasStroke[] | null;
  bottomStrokes: CanvasStroke[] | null;
  mySaveDecision?: boolean;
  savedToChat: boolean;
  savePending?: boolean;
  discarded: boolean;
  reported: boolean;
  submitting: boolean;
  actionError?: string | null;
  onSaveConsent: (agree: boolean) => void;
  onDiscard: () => void;
  onReport: () => void;
}

export function CanvasReveal({
  topStrokes,
  bottomStrokes,
  mySaveDecision,
  savedToChat,
  savePending = false,
  discarded,
  reported,
  submitting,
  actionError,
  onSaveConsent,
  onDiscard,
  onReport,
}: CanvasRevealProps) {
  return (
    <View style={styles.wrap} testID="canvas-reveal">
      <Text style={styles.heading}>
        {savedToChat
          ? 'Saved to Private Chat!'
          : savePending
            ? 'Save Incomplete — Retry Needed'
            : discarded
              ? 'Drawing Discarded'
              : 'Big Reveal!'}
      </Text>

      {!discarded && topStrokes && bottomStrokes && (
        <View style={styles.combinedFrame} testID="canvas-combined-frame">
          <CanvasSurface
            strokes={topStrokes}
            canDraw={false}
            aspectRatio={1.25}
            testID="canvas-reveal-top"
            accessibilityLabel="Revealed top half"
          />
          <CanvasSurface
            strokes={bottomStrokes}
            canDraw={false}
            aspectRatio={1.25}
            testID="canvas-reveal-bottom"
            accessibilityLabel="Revealed bottom half"
          />
        </View>
      )}

      {actionError && <Text style={styles.error}>{actionError}</Text>}

      {!savedToChat && !discarded && (
        <View style={styles.actions}>
          {savePending ? (
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => onSaveConsent(true)}
              style={[styles.primaryBtn, submitting && styles.disabled]}
              testID="canvas-retry-save-btn"
            >
              <Text style={styles.primaryText}>
                {submitting ? 'Retrying...' : 'Retry Save to Chat'}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              disabled={submitting || mySaveDecision === true}
              onPress={() => onSaveConsent(true)}
              style={[
                styles.primaryBtn,
                (submitting || mySaveDecision === true) && styles.disabled,
              ]}
              testID="canvas-save-agree-btn"
            >
              <Text style={styles.primaryText}>
                {mySaveDecision === true
                  ? 'Agreed — Waiting for Match'
                  : 'Save to Chat'}
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={submitting || savePending}
            onPress={onDiscard}
            style={[styles.secondaryBtn, (submitting || savePending) && styles.disabled]}
            testID="canvas-discard-btn"
          >
            <Text style={styles.secondaryText}>Discard</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={submitting || reported}
            onPress={onReport}
            style={styles.dangerBtn}
            testID="canvas-report-btn"
          >
            <Text style={styles.dangerText}>
              {reported ? 'Reported Privately' : 'Report Drawing'}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 10 },
  heading: { fontFamily: fonts.extraBold, fontSize: 18, color: colors.textPrimary, textAlign: 'center' },
  combinedFrame: {
    width: '100%',
    maxWidth: 320,
    alignSelf: 'center',
    gap: 0,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#EA580C',
    backgroundColor: '#FFFFFF',
  },
  actions: { width: '100%', gap: 8 },
  primaryBtn: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#EA580C',
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.extraBold, fontSize: 14, color: '#FFFFFF' },
  secondaryBtn: {
    width: '100%',
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  dangerBtn: {
    width: '100%',
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
  },
  dangerText: { fontFamily: fonts.bold, fontSize: 13, color: '#B91C1C' },
  disabled: { opacity: 0.55 },
  error: { fontFamily: fonts.bold, fontSize: 12, color: '#DC2626', textAlign: 'center' },
});
