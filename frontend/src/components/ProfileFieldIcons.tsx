import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme/tokens';

interface IconProps {
  size?: number;
  color?: string;
}

export function UserOutlineIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="8"
        r="3.75"
        stroke={color}
        strokeWidth={1.8}
      />
      <Path
        d="M5 19.25C5 16.35 8.13 14 12 14C15.87 14 19 16.35 19 19.25"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CalendarOutlineIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3.5"
        y="5"
        width="17"
        height="15.5"
        rx="2.5"
        stroke={color}
        strokeWidth={1.8}
      />
      <Path
        d="M8 3.25V6.5M16 3.25V6.5M3.5 9.75H20.5"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}
