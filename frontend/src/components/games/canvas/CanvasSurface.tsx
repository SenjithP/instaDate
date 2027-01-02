import React, { useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import type { CanvasPoint, CanvasStroke } from '../../../hooks/usePassTheCanvas';

interface CanvasSurfaceProps {
  strokes: CanvasStroke[];
  neckMarks?: CanvasPoint[];
  canDraw: boolean;
  markPlacementMode?: boolean;
  aspectRatio?: number;
  testID?: string;
  accessibilityLabel?: string;
  onCompleteStroke?: (stroke: CanvasStroke) => void;
  onPlaceMark?: (point: CanvasPoint) => void;
}

const DEFAULT_COLOR = '#1E293B';
const DEFAULT_WIDTH = 4;
const MAX_POINTS_PER_STROKE = 200;

/** Evenly downsample a stroke so it never exceeds backend MAX_POINTS_PER_STROKE while preserving endpoints. */
function simplifyStrokePoints(pts: CanvasPoint[], maxPts = MAX_POINTS_PER_STROKE): CanvasPoint[] {
  if (pts.length <= maxPts) return pts;
  const result: CanvasPoint[] = [];
  const step = (pts.length - 1) / (maxPts - 1);
  for (let i = 0; i < maxPts - 1; i++) {
    result.push(pts[Math.round(i * step)]!);
  }
  result.push(pts[pts.length - 1]!);
  return result;
}

export function CanvasSurface({
  strokes,
  neckMarks = [],
  canDraw,
  markPlacementMode = false,
  aspectRatio = 1.25,
  testID = 'canvas-surface',
  accessibilityLabel = 'Drawing canvas half',
  onCompleteStroke,
  onPlaceMark,
}: CanvasSurfaceProps) {
  const [size, setSize] = useState({ width: 280, height: 224 });
  const [activePoints, setActivePoints] = useState<CanvasPoint[]>([]);
  const activePointsRef = useRef<CanvasPoint[]>([]);
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const toNorm = (lx: number, ly: number): CanvasPoint => {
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
        onStartShouldSetPanResponder: () => canDraw || markPlacementMode,
        onMoveShouldSetPanResponder: () => canDraw && !markPlacementMode,
        onPanResponderGrant: (evt) => {
          const pt = toNorm(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
          if (markPlacementMode) {
            onPlaceMark?.(pt);
            return;
          }
          if (!canDraw) return;
          activePointsRef.current = [pt];
          setActivePoints([pt]);
        },
        onPanResponderMove: (evt) => {
          if (!canDraw || markPlacementMode) return;
          const pt = toNorm(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
          const next = [...activePointsRef.current, pt];
          activePointsRef.current = next;
          setActivePoints(next);
        },
        onPanResponderRelease: () => {
          if (!canDraw || markPlacementMode) return;
          const pts = activePointsRef.current;
          activePointsRef.current = [];
          setActivePoints([]);
          if (pts.length > 0) {
            onCompleteStroke?.({
              id: `cstk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              color: DEFAULT_COLOR,
              width: DEFAULT_WIDTH,
              points: simplifyStrokePoints(pts),
            });
          }
        },
      }),
    [canDraw, markPlacementMode, onCompleteStroke, onPlaceMark]
  );

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize({ width, height });
    }
  };

  const formatPoints = (pts: CanvasPoint[]) =>
    pts
      .map((p) => `${(p.x * size.width).toFixed(1)},${(p.y * size.height).toFixed(1)}`)
      .join(' ');

  return (
    <View
      style={[styles.surface, { aspectRatio }]}
      onLayout={handleLayout}
      testID={testID}
      accessible
      accessibilityLabel={accessibilityLabel}
      {...panResponder.panHandlers}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${size.width} ${size.height}`}
        preserveAspectRatio="xMidYMid meet"
      >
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
        {neckMarks.length === 2 && (
          <Line
            x1={neckMarks[0].x * size.width}
            y1={neckMarks[0].y * size.height}
            x2={neckMarks[1].x * size.width}
            y2={neckMarks[1].y * size.height}
            stroke="#EA580C"
            strokeWidth={1.5}
            strokeDasharray="4,4"
          />
        )}
        {neckMarks.map((m, idx) => (
          <Circle
            key={`neck-${idx}`}
            cx={m.x * size.width}
            cy={m.y * size.height}
            r={6}
            fill="#EA580C"
            stroke="#FFFFFF"
            strokeWidth={2}
          />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  surface: {
    width: '100%',
    maxWidth: 340,
    alignSelf: 'center',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
});
