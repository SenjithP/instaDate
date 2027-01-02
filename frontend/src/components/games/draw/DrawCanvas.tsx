import React, { useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import type { DrawPoint, DrawStroke } from '../../../hooks/useSpeedDraw';

interface DrawCanvasProps {
  strokes: DrawStroke[];
  canDraw: boolean;
  onCompleteStroke: (stroke: DrawStroke) => void;
}

const DEFAULT_COLOR = '#1E293B';
const DEFAULT_WIDTH = 4;

export function DrawCanvas({
  strokes,
  canDraw,
  onCompleteStroke,
}: DrawCanvasProps) {
  const [size, setSize] = useState({ width: 300, height: 220 });
  const [activePoints, setActivePoints] = useState<DrawPoint[]>([]);
  const activePointsRef = useRef<DrawPoint[]>([]);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const toNorm = (lx: number, ly: number): DrawPoint => {
    const w = Math.max(1, sizeRef.current.width);
    const h = Math.max(1, sizeRef.current.height);
    return {
      x: Math.min(1, Math.max(0, Number((lx / w).toFixed(4)))),
      y: Math.min(1, Math.max(0, Number((ly / h).toFixed(4)))),
    };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canDraw,
        onMoveShouldSetPanResponder: () => canDraw,
        onPanResponderGrant: (evt) => {
          if (!canDraw) return;
          const pt = toNorm(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
          activePointsRef.current = [pt];
          setActivePoints([pt]);
        },
        onPanResponderMove: (evt) => {
          if (!canDraw) return;
          const pt = toNorm(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
          const prev = activePointsRef.current;
          const next = [...prev, pt];
          // Stream progressive segments so guesser sees live drawing and long strokes never drop
          if (next.length >= 12) {
            onCompleteStroke({
              id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              color: DEFAULT_COLOR,
              width: DEFAULT_WIDTH,
              points: next,
            });
            activePointsRef.current = [pt];
            setActivePoints([pt]);
          } else {
            activePointsRef.current = next;
            setActivePoints(next);
          }
        },
        onPanResponderRelease: () => {
          if (!canDraw) return;
          const pts = activePointsRef.current;
          activePointsRef.current = [];
          setActivePoints([]);
          if (pts.length > 0) {
            onCompleteStroke({
              id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              color: DEFAULT_COLOR,
              width: DEFAULT_WIDTH,
              points: pts,
            });
          }
        },
      }),
    [canDraw, onCompleteStroke]
  );

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize({ width, height });
    }
  };

  const formatPoints = (pts: DrawPoint[]) =>
    pts.map((p) => `${(p.x * size.width).toFixed(1)},${(p.y * size.height).toFixed(1)}`).join(' ');

  return (
    <View
      style={styles.canvas}
      onLayout={handleLayout}
      testID="draw-canvas"
      accessible
      accessibilityLabel={canDraw ? 'Drawing canvas active' : 'Live drawing view'}
      {...panResponder.panHandlers}
    >
      <Svg width="100%" height="100%">
        {strokes.map((s) => (
          <Polyline
            key={s.id}
            points={formatPoints(s.points)}
            fill="none"
            stroke={s.color || DEFAULT_COLOR}
            strokeWidth={s.width || DEFAULT_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {activePoints.length > 0 && (
          <Polyline
            points={formatPoints(activePoints)}
            fill="none"
            stroke={DEFAULT_COLOR}
            strokeWidth={DEFAULT_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    width: '100%',
    height: 220,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
});
