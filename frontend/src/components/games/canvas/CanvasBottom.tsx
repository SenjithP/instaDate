import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CanvasPoint, CanvasStroke } from '../../../hooks/usePassTheCanvas';
import { colors, fonts } from '../../../theme/tokens';
import { CanvasSurface } from './CanvasSurface';

interface CanvasBottomProps {
  neckMarks: CanvasPoint[];
  submitting: boolean;
  actionError?: string | null;
  initialStrokes?: CanvasStroke[] | null;
  onDraftChange?: (strokes: CanvasStroke[]) => void;
  onSendHalf: (strokes: CanvasStroke[]) => Promise<boolean> | boolean;
}

export function CanvasBottom({
  neckMarks,
  submitting,
  actionError,
  initialStrokes,
  onDraftChange,
  onSendHalf,
}: CanvasBottomProps) {
  const [strokes, setStrokes] = useState<CanvasStroke[]>(initialStrokes ?? []);
  useEffect(() => {
    if (initialStrokes && initialStrokes.length > 0 && strokes.length === 0) {
      setStrokes(initialStrokes);
    }
  }, [initialStrokes]);
  // Mirror the top artist's two horizontally separated neck marks onto the top edge
  const sortedMarks = [...neckMarks].sort((a, b) => a.x - b.x);
  const topEdgeMarks = sortedMarks.map((m) => ({ x: m.x, y: 0.04 }));
  const canSend = strokes.length > 0 && !submitting;

  return (
    <View style={styles.wrap} testID="canvas-bottom">
      <Text style={styles.heading}>Draw the Bottom (Body & Legs)</Text>
      <Text style={styles.sub}>
        Your partner’s head is hidden! Start your drawing from the two orange marks.
      </Text>

      <CanvasSurface
        strokes={strokes}
        neckMarks={topEdgeMarks}
        canDraw={true}
        testID="canvas-bottom-surface"
        accessibilityLabel="Bottom half drawing canvas"
        onCompleteStroke={(s) =>
          setStrokes((prev) => {
            const next = [...prev, s];
            onDraftChange?.(next);
            return next;
          })
        }
      />

      {actionError && <Text style={styles.error}>{actionError}</Text>}

      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setStrokes((prev) => {
              const next = prev.slice(0, -1);
              onDraftChange?.(next);
              return next;
            })
          }
          style={styles.secondaryBtn}
          testID="canvas-bottom-undo-btn"
        >
          <Text style={styles.secondaryText}>Undo</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setStrokes([]);
            onDraftChange?.([]);
          }}
          style={styles.secondaryBtn}
          testID="canvas-bottom-clear-btn"
        >
          <Text style={styles.secondaryText}>Clear</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={!canSend}
        onPress={() => void onSendHalf(strokes)}
        style={[styles.primaryBtn, !canSend && styles.disabled]}
        testID="canvas-send-bottom-btn"
      >
        <Text style={styles.primaryText}>
          {submitting ? 'Sending...' : 'Send Half'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', gap: 10 },
  heading: { fontFamily: fonts.extraBold, fontSize: 16, color: colors.textPrimary, textAlign: 'center' },
  sub: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  secondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  secondaryText: { fontFamily: fonts.bold, fontSize: 12, color: colors.textPrimary },
  primaryBtn: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: '#EA580C',
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.extraBold, fontSize: 14, color: '#FFFFFF' },
  disabled: { opacity: 0.45 },
  error: { fontFamily: fonts.bold, fontSize: 12, color: '#DC2626', textAlign: 'center' },
});
