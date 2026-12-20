import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '../theme/tokens';

interface IconProps {
  size?: number;
}

export function WhatsAppIcon({ size = 24 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12.2" cy="11.8" r="10.2" fill={colors.whatsappGreen} />
      <Path
        d="M3.6 20.4L5.2 15.1L8.9 18.6L3.6 20.4Z"
        fill={colors.whatsappGreen}
      />
      <Path
        d="M9.15 7.7C8.92 7.2 8.69 7.19 8.47 7.18C8.29 7.17 8.08 7.17 7.88 7.17C7.67 7.17 7.34 7.25 7.06 7.55C6.78 7.85 5.99 8.59 5.99 10.09C5.99 11.59 7.09 13.04 7.24 13.24C7.39 13.44 9.36 16.62 12.48 17.85C15.07 18.87 15.6 18.67 16.16 18.62C16.72 18.57 17.98 17.88 18.23 17.17C18.49 16.46 18.49 15.85 18.41 15.72C18.33 15.59 18.13 15.52 17.82 15.36C17.52 15.21 16.01 14.47 15.73 14.37C15.45 14.27 15.25 14.22 15.05 14.52C14.85 14.82 14.26 15.51 14.08 15.71C13.9 15.92 13.72 15.94 13.42 15.79C13.11 15.64 12.13 15.32 10.96 14.28C10.05 13.47 9.44 12.47 9.26 12.17C9.08 11.86 9.24 11.7 9.39 11.55C9.53 11.41 9.7 11.19 9.85 11.01C10 10.83 10.05 10.71 10.16 10.5C10.26 10.3 10.21 10.12 10.13 9.97C10.05 9.82 9.46 8.31 9.15 7.7Z"
        fill={colors.white}
      />
    </Svg>
  );
}

export function GoogleIcon({ size = 22 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M22.56 12.25C22.56 11.47 22.49 10.72 22.36 10H12V14.26H17.92C17.66 15.63 16.88 16.79 15.71 17.57V20.34H19.28C21.36 18.42 22.56 15.6 22.56 12.25Z"
        fill={colors.googleBlue}
      />
      <Path
        d="M12 23C14.97 23 17.46 22.02 19.28 20.34L15.71 17.57C14.73 18.23 13.48 18.63 12 18.63C9.14 18.63 6.71 16.7 5.84 14.1H2.18V16.94C3.99 20.53 7.7 23 12 23Z"
        fill={colors.googleGreen}
      />
      <Path
        d="M5.84 14.09C5.62 13.43 5.49 12.73 5.49 12C5.49 11.27 5.62 10.57 5.84 9.91V7.07H2.18C1.43 8.55 1 10.22 1 12C1 13.78 1.43 15.45 2.18 16.93L5.84 14.09Z"
        fill={colors.googleYellow}
      />
      <Path
        d="M12 5.38C13.62 5.38 15.06 5.94 16.21 7.02L19.36 3.87C17.45 2.09 14.97 1 12 1C7.7 1 3.99 3.47 2.18 7.07L5.84 9.91C6.71 7.31 9.14 5.38 12 5.38Z"
        fill={colors.googleRed}
      />
    </Svg>
  );
}

export function GmailIcon({ size = 23 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3.2 19.5H6.4V11.8L2 8.5V18.3C2 18.96 2.54 19.5 3.2 19.5Z"
        fill={colors.googleBlue}
      />
      <Path
        d="M17.6 19.5H20.8C21.46 19.5 22 18.96 22 18.3V8.5L17.6 11.8V19.5Z"
        fill={colors.googleGreen}
      />
      <Path
        d="M17.6 6.2V11.8L22 8.5V6.9C22 5.42 20.31 4.57 19.12 5.46L17.6 6.2Z"
        fill={colors.googleYellow}
      />
      <Path
        d="M6.4 11.8V6.2L12 10.4L17.6 6.2V11.8L12 16L6.4 11.8Z"
        fill={colors.googleRed}
      />
      <Path
        d="M2 6.9V8.5L6.4 11.8V6.2L4.88 5.46C3.69 4.57 2 5.42 2 6.9Z"
        fill={colors.gmailRed}
      />
    </Svg>
  );
}

export function PhoneIcon({ size = 24 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M22 16.92V19H2V16.92C2 14.98 3.34 13.17 5.32 12.19C7.1 11.31 9.12 10.68 11.25 10.36C11.63 10.31 12 10.48 12 10.86V9.5C12 8.12 13.12 7 14.5 7S17 8.12 17 9.5V10.86C17 10.48 17.37 10.31 17.75 10.36C19.88 10.68 21.9 11.31 23.68 12.19C25.66 13.17 27 14.98 27 16.92V19H22Z"
        fill={colors.textBrandDeep}
      />
      <Path
        d="M14.5 10.5C14.5 9.95 14.95 9.5 15.5 9.5S16.5 9.95 16.5 10.5V13.5C16.5 14.05 16.05 14.5 15.5 14.5S14.5 14.05 14.5 13.5V10.5Z"
        fill={colors.white}
      />
    </Svg>
  );
}
