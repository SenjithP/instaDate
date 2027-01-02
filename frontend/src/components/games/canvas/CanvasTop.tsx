import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CanvasPoint, CanvasStroke } from '../../../hooks/usePassTheCanvas';
import { colors, fonts } from '../../../theme/tokens';
import { CanvasSurface } from './CanvasSurface';

interface CanvasTopProps {
  submitting: boolean;
  actionError?: string | null;
  initialStrokes?: CanvasStroke[] | null;
  initialMarks?: CanvasPoint[] | null;
  onDraftChange?: (strokes: CanvasStroke[], marks: CanvasPoint[]) => void;
  onSendHalf: (strokes: CanvasStroke[], neckMarks: CanvasPoint[]) => Promise<boolean> | boolean;
}

const DEFAULT_MARKS: CanvasPoint[] = [
  { x: 0.4, y: 0.96 },
  { x: 0.6, y: 0.96 },
];

export function CanvasTop({
  submitting,
  actionError,
  initialStrokes,
  initialMarks,
  onDraftChange,
  onSendHalf,
}: CanvasTopProps) {
  const [strokes, setStrokes] = useState<CanvasStroke[]>(initialStrokes ?? []);
  const [neckMarks, setNeckMarks] = useState<CanvasPoint[]>(
    initialMarks && initialMarks.length === 2 ? initialMarks : DEFAULT_MARKS
  );
  const [placingMarks, setPlacingMarks] = useState(false);
  const [preview, setPreview] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);

  useEffect(() => {
    if (initialStrokes && initialStrokes.length > 0 && strokes.length === 0) {
      setStrokes(initialStrokes);
    }
  }, [initialStrokes]);

  useEffect(() => {
    if (initialMarks && initialMarks.length === 2) {
      setNeckMarks(initialMarks);
    }
  }, [initialMarks]);

  const handlePlaceMark = (pt: CanvasPoint) => {
    const snapped: CanvasPoint = { x: pt.x, y: Math.max(0.9, pt.y) };
    setMarkError(null);
    setNeckMarks((prev) => {
      if (prev.length >= 2) {
        const next = [snapped];
        onDraftChange?.(strokes, next);
        return next;
      }
      if (prev.length === 1 && Math.abs(prev[0]!.x - snapped.x) < 0.05) {
        setMarkError('Place the two neck marks horizontally apart.');
        return prev;
      }
      const next = [...prev, snapped].sort((a, b) => a.x - b.x);
      onDraftChange?.(strokes, next);
      return next;
    });
  };

  const marksValid =
    neckMarks.length === 2 &&
    Math.abs(neckMarks[0]!.x - neckMarks[1]!.x) >= 0.05 &&
    neckMarks[0]!.y >= 0.85 &&
    neckMarks[1]!.y >= 0.85;
  const canSend = strokes.length > 0 && marksValid && !submitting;

  return (
    <View style={styles.wrap} testID="canvas-top">
      <Text style={styles.heading}>Draw the Top (Head & Shoulders)</Text>
      <Text style={styles.sub}>
        {preview
          ? 'Private preview — only you can see this until Big Reveal.'
          : placingMarks
            ? 'Tap two points along the bottom edge for the neck marks.'
            : 'Draw head & shoulders, then place or keep the two neck marks.'}
      </Text>

      <CanvasSurface
        strokes={strokes}
        neckMarks={neckMarks}
        canDraw={!preview && !placingMarks}
        markPlacementMode={!preview && placingMarks}
        testID="canvas-top-surface"
        accessibilityLabel="Top half drawing canvas"
        onCompleteStroke={(s) =>
          setStrokes((prev) => {
            const next = [...prev, s];
            onDraftChange?.(next, neckMarks);
            return next;
          })
        }
        onPlaceMark={handlePlaceMark}
      />

      {(markError || actionError) && (
        <Text style={styles.error}>{markError || actionError}</Text>
      )}

      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setPlacingMarks((v) => !v)}
          style={styles.secondaryBtn}
          testID="canvas-marks-toggle"
        >
          <Text style={styles.secondaryText}>
            {placingMarks ? 'Back to Draw' : 'Place Neck Marks'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setPreview((v) => !v)}
          style={styles.secondaryBtn}
          testID="canvas-top-preview-btn"
        >
          <Text style={styles.secondaryText}>{preview ? 'Edit' : 'Preview'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            setStrokes((prev) => {
              const next = prev.slice(0, -1);
              onDraftChange?.(next, neckMarks);
              return next;
            })
          }
          style={styles.secondaryBtn}
          testID="canvas-top-undo-btn"
        >
          <Text style={styles.secondaryText}>Undo</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={!canSend}
        onPress={() => void onSendHalf(strokes, neckMarks)}
        style={[styles.primaryBtn, !canSend && styles.disabled]}
        testID="canvas-send-top-btn"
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
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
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
