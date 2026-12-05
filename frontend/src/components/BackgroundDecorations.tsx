import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';
import { colors } from '../theme/tokens';

interface BackgroundDecorationsProps {
  topHeight: number;
  bottomHeight: number;
}

export function BackgroundDecorations({
  topHeight,
  bottomHeight,
}: BackgroundDecorationsProps) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* 1. Ambient full-canvas radial glows */}
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 390 844"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <RadialGradient id="topCenterGlow" cx="50%" cy="17%" r="46%">
            <Stop offset="0%" stopColor={colors.glowWhite} stopOpacity="0.96" />
            <Stop offset="100%" stopColor={colors.glowFade} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="topRightGlow" cx="86%" cy="5%" r="34%">
            <Stop offset="0%" stopColor={colors.glowTopRight} stopOpacity="0.6" />
            <Stop offset="100%" stopColor={colors.glowFade} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="centerHeroGlow" cx="50%" cy="44%" r="44%">
            <Stop offset="0%" stopColor={colors.glowCenterHero} stopOpacity="0.5" />
            <Stop offset="100%" stopColor={colors.glowFade} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="rightNoteGlow" cx="88%" cy="38%" r="28%">
            <Stop offset="0%" stopColor={colors.glowNote} stopOpacity="0.62" />
            <Stop offset="65%" stopColor={colors.glowNoteMid} stopOpacity="0.28" />
            <Stop offset="100%" stopColor={colors.glowFade} stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="rightSideCloud" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={colors.blobRightStart} stopOpacity="0.48" />
            <Stop offset="100%" stopColor={colors.blobRightEnd} stopOpacity="0.32" />
          </LinearGradient>
        </Defs>

        <Path d="M0 0H390V280H0Z" fill="url(#topCenterGlow)" />
        <Path d="M120 0H390V190H120Z" fill="url(#topRightGlow)" />
        <Path d="M0 170H390V580H0Z" fill="url(#centerHeroGlow)" />
        <Path d="M220 190H390V460H220Z" fill="url(#rightNoteGlow)" />

        {/* Left-middle soft translucent lavender wave behind boy */}
        <Path
          d="M-10 192C48 212 98 268 114 344C128 408 96 482 38 522C14 538 -4 544 -10 546Z"
          fill={colors.waveFillSoft}
        />

        {/* Right-middle soft circular lavender blob behind "good vibes only" */}
        <Circle cx="378" cy="316" r="66" fill="url(#rightSideCloud)" />

        {/* Mid-right subtle diagonal/curved stroke behind girl */}
        <Path
          d="M270 486C314 472 356 458 396 446"
          stroke={colors.waveStroke}
          strokeWidth={1.4}
          strokeOpacity={0.65}
          fill="none"
        />
      </Svg>

      {/* 2. Top-right curve anchored to top zone (never collides with MeetNow) */}
      <View style={[styles.topZone, { height: topHeight }]}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 390 120"
          preserveAspectRatio="none"
        >
          <Path
            d="M162 -4C204 58 282 108 396 92"
            stroke={colors.waveStroke}
            strokeWidth={1.6}
            strokeOpacity={0.78}
            fill="none"
          />
        </Svg>
      </View>

      {/* 3. Bottom cloudy footer anchored strictly to bottomHeight (never overlaps legal text) */}
      <View style={[styles.bottomZone, { height: bottomHeight }]}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 390 100"
          preserveAspectRatio="none"
        >
          <Defs>
            <LinearGradient id="cloudBack" x1="0.5" y1="0" x2="0.5" y2="1">
              <Stop offset="0%" stopColor={colors.cloudBackStart} stopOpacity="0.52" />
              <Stop offset="100%" stopColor={colors.cloudBackEnd} stopOpacity="0.7" />
            </LinearGradient>
            <LinearGradient id="cloudFront" x1="0.5" y1="0" x2="0.5" y2="1">
              <Stop offset="0%" stopColor={colors.cloudFrontStart} stopOpacity="0.6" />
              <Stop offset="100%" stopColor={colors.cloudFrontEnd} stopOpacity="0.78" />
            </LinearGradient>
            <LinearGradient id="cloudRightCorner" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0%" stopColor={colors.cloudCornerStart} stopOpacity="0.6" />
              <Stop offset="100%" stopColor={colors.cloudCornerEnd} stopOpacity="0.78" />
            </LinearGradient>
          </Defs>

          <Circle cx="68" cy="88" r="76" fill="url(#cloudBack)" />
          <Circle cx="10" cy="90" r="58" fill="url(#cloudFront)" />
          <Circle cx="136" cy="96" r="44" fill="url(#cloudFront)" />

          <Circle cx="282" cy="96" r="44" fill="url(#cloudBack)" />
          <Path
            d="M314 100C340 48 368 18 396 4V100Z"
            fill="url(#cloudRightCorner)"
          />
          <Path
            d="M210 100C256 36 334 10 396 34"
            stroke={colors.waveStroke}
            strokeWidth={1.7}
            strokeOpacity={0.94}
            fill="none"
          />
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topZone: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  bottomZone: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
});
