import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import type { VerificationGesture } from '../../services/authApi';

interface IconProps {
  size?: number;
  color?: string;
}

export function GestureBadgeIcon({
  gesture,
  size = 24,
  color = '#55109B',
}: {
  gesture: VerificationGesture;
  size?: number;
  color?: string;
}) {
  switch (gesture) {
    case 'VICTORY':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M9.5 13V4.8C9.5 4.08 10.08 3.5 10.8 3.5C11.52 3.5 12.1 4.08 12.1 4.8V11.5M12.1 11.5L13.8 4.9C13.99 4.21 14.7 3.8 15.39 3.99C16.08 4.18 16.49 4.89 16.3 5.58L14.5 12.2M9.5 13C7.9 13 7 14.1 7 15.6C7 18.6 9.3 20.5 12.3 20.5C15.5 20.5 17.5 18.3 17.5 14.9V12.5C17.5 11.7 16.85 11.05 16.05 11.05C15.4 11.05 14.85 11.48 14.68 12.1"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'THUMB_UP':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M7 10.5V20M7 10.5L10.3 4.6C10.7 3.9 11.5 3.6 12.25 3.85C13.1 4.15 13.6 5.05 13.4 5.95L12.6 9.5H17.8C19.1 9.5 20.05 10.75 19.75 12.02L18.45 17.52C18.2 18.55 17.28 19.28 16.22 19.28H7M7 10.5H4.8C4.08 10.5 3.5 11.08 3.5 11.8V18.7C3.5 19.42 4.08 20 4.8 20H7"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'OPEN_PALM':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path
            d="M7.5 12.5V6.5C7.5 5.8 8.05 5.25 8.75 5.25C9.45 5.25 10 5.8 10 6.5V11M10 11V4.75C10 4.05 10.55 3.5 11.25 3.5C11.95 3.5 12.5 4.05 12.5 4.75V11M12.5 11V5.5C12.5 4.8 13.05 4.25 13.75 4.25C14.45 4.25 15 4.8 15 5.5V11.5M15 11.5V7.75C15 7.05 15.55 6.5 16.25 6.5C16.95 6.5 17.5 7.05 17.5 7.75V14.2C17.5 17.75 15.2 20.25 11.8 20.25C9 20.25 6.8 18.3 6.2 15.6L5.35 12.2C5.18 11.52 5.6 10.82 6.28 10.65C6.9 10.5 7.5 10.9 7.5 11.5"
            stroke={color}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
  }
}

export function VerifiedShieldCheckIcon({
  size = 44,
  color = '#FFFFFF',
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2.75L19 5.75V11.2C19 15.9 16.05 19.95 12 21.25C7.95 19.95 5 15.9 5 11.2V5.75L12 2.75Z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinejoin="round"
      />
      <Path
        d="M8.8 12.2L11 14.4L15.6 9.6"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CameraPermissionIcon({
  size = 34,
  color = '#55109B',
}: IconProps) {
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
