import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../../theme/tokens';

interface IconProps {
  size?: number;
  color?: string;
}

export function BackArrowIcon({ size = 22, color = colors.brandPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M14.5 6L8.5 12L14.5 18"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function BriefcaseOutlineIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3.5"
        y="7.5"
        width="17"
        height="12.5"
        rx="2.5"
        stroke={color}
        strokeWidth={1.8}
      />
      <Path
        d="M8.5 7.5V5.75C8.5 4.78 9.28 4 10.25 4H13.75C14.72 4 15.5 4.78 15.5 5.75V7.5"
        stroke={color}
        strokeWidth={1.8}
      />
      <Path
        d="M3.5 12.25H20.5"
        stroke={color}
        strokeWidth={1.6}
      />
    </Svg>
  );
}

export function MapPinOutlineIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 20.5C12 20.5 18 14.9 18 10C18 6.69 15.31 4 12 4C8.69 4 6 6.69 6 10C6 14.9 12 20.5 12 20.5Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Circle cx="12" cy="10" r="2.25" stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}
