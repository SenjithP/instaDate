import React, { useEffect, useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, fonts } from '../../../theme/tokens';

const RINK_WIDTH = 260;
const RINK_HEIGHT = 220;
const PADDLE_R = 16;
const PUCK_R = 11;
const STEP = 0.08;

export function HockeyWarmup() {
  const [paddle, setPaddle] = useState({ x: 0.5, y: 0.78 });
  const [puck, setPuck] = useState({ x: 0.5, y: 0.35, vx: 0.012, vy: 0.014 });
  const [hits, setHits] = useState(0);
  const paddleRef = useRef(paddle);
  paddleRef.current = paddle;

  useEffect(() => {
    const timer = setInterval(() => {
      setPuck((prev) => {
        let nx = prev.x + prev.vx;
        let ny = prev.y + prev.vy;
        let vx = prev.vx * 0.996;
        let vy = prev.vy * 0.996;

        if (nx <= 0.06 || nx >= 0.94) {
          vx = -vx;
          nx = Math.max(0.06, Math.min(0.94, nx));
        }
        if (ny <= 0.06 || ny >= 0.94) {
          vy = -vy;
          ny = Math.max(0.06, Math.min(0.94, ny));
        }

        const p = paddleRef.current;
        const dx = nx - p.x;
        const dy = ny - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.12 && dist > 0.0001) {
          const ux = dx / dist;
          const uy = dy / dist;
          vx = ux * 0.024;
          vy = uy * 0.024;
          nx = p.x + ux * 0.125;
          ny = p.y + uy * 0.125;
          setHits((h) => h + 1);
        }

        if (Math.hypot(vx, vy) < 0.004) {
          vx = 0.012;
          vy = -0.014;
        }
        return { x: nx, y: ny, vx, vy };
      });
    }, 32);
    return () => clearInterval(timer);
  }, []);

  const movePaddleBy = (dx: number, dy: number) => {
    setPaddle((prev) => ({
      x: Math.max(0.1, Math.min(0.9, prev.x + dx)),
      y: Math.max(0.55, Math.min(0.9, prev.y + dy)),
    }));
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        setPaddle({
          x: Math.max(0.1, Math.min(0.9, locationX / RINK_WIDTH)),
          y: Math.max(0.55, Math.min(0.9, locationY / RINK_HEIGHT)),
        });
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        setPaddle({
          x: Math.max(0.1, Math.min(0.9, locationX / RINK_WIDTH)),
          y: Math.max(0.55, Math.min(0.9, locationY / RINK_HEIGHT)),
        });
      },
    })
  ).current;

  return (
    <View style={styles.container} testID="hockey-warmup">
      <View style={styles.headerRow}>
        <Text style={styles.badge}>WARM-UP PRACTICE</Text>
        <Text style={styles.note}>Does not affect match score • Hits: {hits}</Text>
      </View>

      <View
        style={styles.rink}
        accessibilityLabel="Air hockey warm-up practice rink"
        {...panResponder.panHandlers}
      >
        <View style={styles.centerLine} />
        <View
          testID="warmup-puck"
          style={[
            styles.puck,
            {
              left: puck.x * RINK_WIDTH - PUCK_R,
              top: puck.y * RINK_HEIGHT - PUCK_R,
            },
          ]}
        />
        <View
          testID="warmup-paddle"
          style={[
            styles.paddle,
            {
              left: paddle.x * RINK_WIDTH - PADDLE_R,
              top: paddle.y * RINK_HEIGHT - PADDLE_R,
            },
          ]}
        />
      </View>

      <View style={styles.controlsRow} accessibilityLabel="Accessible warm-up paddle controls">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move warm-up paddle left"
          onPress={() => movePaddleBy(-STEP, 0)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>◀ Left</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move warm-up paddle up"
          onPress={() => movePaddleBy(0, -STEP)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>▲ Up</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move warm-up paddle down"
          onPress={() => movePaddleBy(0, STEP)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>▼ Down</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Move warm-up paddle right"
          onPress={() => movePaddleBy(STEP, 0)}
          style={styles.dirBtn}
        >
          <Text style={styles.dirText}>Right ▶</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#0E0B1E',
    borderWidth: 1,
    borderColor: '#3B2D7A',
    alignItems: 'center',
    gap: 10,
  },
  headerRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    color: '#00F0FF',
    letterSpacing: 0.6,
  },
  note: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#C7B8FF',
  },
  rink: {
    width: RINK_WIDTH,
    height: RINK_HEIGHT,
    borderRadius: 14,
    backgroundColor: '#13102B',
    borderWidth: 2,
    borderColor: '#00F0FF',
    overflow: 'hidden',
    position: 'relative',
  },
  centerLine: {
    position: 'absolute',
    top: RINK_HEIGHT / 2 - 1,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: 'rgba(255, 79, 216, 0.45)',
  },
  puck: {
    position: 'absolute',
    width: PUCK_R * 2,
    height: PUCK_R * 2,
    borderRadius: PUCK_R,
    backgroundColor: '#FFE600',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  paddle: {
    position: 'absolute',
    width: PADDLE_R * 2,
    height: PADDLE_R * 2,
    borderRadius: PADDLE_R,
    backgroundColor: '#FF4FD8',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  dirBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#231B4A',
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  dirText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
});
