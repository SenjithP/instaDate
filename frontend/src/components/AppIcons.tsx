import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
  filled?: boolean;
}

export function DiscoverFlameIcon({ size = 22, color = '#44167F', filled = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12.4 3.2C12.4 3.2 16.5 6.8 16.5 11.2C16.5 12.6 15.9 13.7 15.9 13.7C16.8 13.1 17.6 11.9 17.8 10.6C19.2 12.1 20 14 20 15.8C20 19.4 16.5 21.5 12.2 21.5C7.9 21.5 5 18.9 5 15C5 10.8 8.3 7.6 12.4 3.2Z"
        stroke={color}
        strokeWidth={1.8}
        fill={filled ? color : 'none'}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function LikesHeartIcon({ size = 22, color = '#44167F', filled = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 20.25C12 20.25 4 15.1 4 9.2C4 6.6 6.05 4.5 8.6 4.5C10.1 4.5 11.4 5.25 12 6.4C12.6 5.25 13.9 4.5 15.4 4.5C17.95 4.5 20 6.6 20 9.2C20 15.1 12 20.25 12 20.25Z"
        stroke={color}
        strokeWidth={1.8}
        fill={filled ? color : 'none'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChatsBubbleIcon({ size = 22, color = '#44167F', filled = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 6.5C5 5.4 5.9 4.5 7 4.5H17C18.1 4.5 19 5.4 19 6.5V14C19 15.1 18.1 16 17 16H9.2L5.6 19.2C5.3 19.45 5 19.25 5 18.85V6.5Z"
        stroke={color}
        strokeWidth={1.8}
        fill={filled ? color : 'none'}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ProfileUserIcon({ size = 22, color = '#44167F', filled = false }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="8.2"
        r="3.7"
        stroke={color}
        strokeWidth={1.8}
        fill={filled ? color : 'none'}
      />
      <Path
        d="M5 19.5C5.7 15.9 8.5 14 12 14C15.5 14 18.3 15.9 19 19.5"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function SlidersFilterIcon({ size = 20, color = '#44167F' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 7H14M18 7H20M4 12H8M12 12H20M4 17H13M17 17H20"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Circle cx="16" cy="7" r="2" stroke={color} strokeWidth={1.8} />
      <Circle cx="10" cy="12" r="2" stroke={color} strokeWidth={1.8} />
      <Circle cx="15" cy="17" r="2" stroke={color} strokeWidth={1.8} />
    </Svg>
  );
}

export function CloseXIcon({ size = 24, color = '#44167F' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5"
        stroke={color}
        strokeWidth={2.3}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ShieldIcon({ size = 20, color = '#44167F' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L19 6V11.4C19 15.9 16.05 19.8 12 21C7.95 19.8 5 15.9 5 11.4V6L12 3Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function SendArrowIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 12L20 4.5L16.2 19.5L11.5 13.5L4.5 12Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CrownIcon({ size = 22, color = '#55109B' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 17.5L5.5 7.5L10 11.5L12 5.5L14 11.5L18.5 7.5L20 17.5H4Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Rect x="5" y="19" width="14" height="1.8" rx="0.9" fill={color} />
    </Svg>
  );
}
