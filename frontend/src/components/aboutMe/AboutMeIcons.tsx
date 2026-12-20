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

export function DeviceMobileIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x="5" y="2" width="14" height="20" rx="2" stroke={color} strokeWidth={1.8} />
      <Circle cx="12" cy="20" r="1" fill={color} />
    </Svg>
  );
}

export function CheckCircleIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="11" stroke={color} strokeWidth={1.8} />
      <Path d="M8 12L11 15L16 9" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function ClockIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="11" stroke={color} strokeWidth={1.8} />
      <Path d="M12 6V12L16 14" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function GlobeIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="11" stroke={color} strokeWidth={1.8} />
      <Path d="M12 2V22M2 12H22" stroke={color} strokeWidth={1.2} />
      <Path d="M17 7.5C17 7.5 14.5 12 12 12C9.5 12 7 7.5 7 7.5" stroke={color} strokeWidth={1.2} />
      <Path d="M17 16.5C17 16.5 14.5 12 12 12C9.5 12 7 16.5 7 16.5" stroke={color} strokeWidth={1.2} />
    </Svg>
  );
}

export function InfoIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="11" stroke={color} strokeWidth={1.8} />
      <Path d="M12 8V12M12 16H12.01" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

export function TrashIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M3 6H21M19 6V20C19 21.1 18.1 22 17 22H7C5.9 22 5 21.1 5 20V6M8 6V4C8 3.45 8.45 3 9 3H15C15.55 3 16 3.45 16 4V6" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function ShieldIcon({ size = 20, color = colors.iconPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 2L3 7V13C3 16.87 7.13 20 12 21.5C16.87 20 21 16.87 21 13V7L12 2Z" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M9 12L12 15L15 9" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
