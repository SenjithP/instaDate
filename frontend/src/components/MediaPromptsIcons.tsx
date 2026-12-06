import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme/tokens';

interface IconProps {
  size?: number;
  color?: string;
}

export function CameraOutlineIcon({ size = 26, color = colors.brandPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.5 7.5H7.2L8.7 5.2C9 4.75 9.5 4.5 10.05 4.5H13.95C14.5 4.5 15 4.75 15.3 5.2L16.8 7.5H19.5C20.6 7.5 21.5 8.4 21.5 9.5V17.5C21.5 18.6 20.6 19.5 19.5 19.5H4.5C3.4 19.5 2.5 18.6 2.5 17.5V9.5C2.5 8.4 3.4 7.5 4.5 7.5Z"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="12" cy="13.25" r="3.25" stroke={color} strokeWidth={1.75} />
    </Svg>
  );
}

export function VideoOutlineIcon({ size = 26, color = colors.brandPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="2.75"
        y="6.25"
        width="13.5"
        height="11.5"
        rx="2.4"
        stroke={color}
        strokeWidth={1.75}
      />
      <Path
        d="M16.25 10.2L20.5 7.75C21 7.46 21.5 7.82 21.5 8.4V15.6C21.5 16.18 21 16.54 20.5 16.25L16.25 13.8V10.2Z"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
      <Path
        d="M8.5 9.9L11.75 12L8.5 14.1V9.9Z"
        fill={color}
      />
    </Svg>
  );
}

export function HeartOutlineIcon({ size = 22, color = colors.brandPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 20.25C12 20.25 4 15.1 4 9.2C4 6.6 6.05 4.5 8.6 4.5C10.1 4.5 11.4 5.25 12 6.4C12.6 5.25 13.9 4.5 15.4 4.5C17.95 4.5 20 6.6 20 9.2C20 15.1 12 20.25 12 20.25Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChatBubbleOutlineIcon({ size = 22, color = colors.brandPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 6.5C5 5.4 5.9 4.5 7 4.5H17C18.1 4.5 19 5.4 19 6.5V14C19 15.1 18.1 16 17 16H9.2L5.6 19.2C5.3 19.45 5 19.25 5 18.85V6.5Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="9" cy="10.25" r="1" fill={color} />
      <Circle cx="12" cy="10.25" r="1" fill={color} />
      <Circle cx="15" cy="10.25" r="1" fill={color} />
    </Svg>
  );
}

export function ChevronRightIcon({ size = 20, color = colors.brandPrimary }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.5 6.5L15 12L9.5 17.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CheckBadgeIcon({ size = 18, color = colors.white }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5.5 12.5L9.8 16.8L18.5 7.5"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CloseSmallIcon({ size = 12, color = colors.white }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 6L18 18M18 6L6 18"
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
      />
    </Svg>
  );
}
