export const colors = {
  // Core Brand & Canvas
  canvasBase: '#FDFBFE',
  canvasGradient: ['#FDFBFE', '#F9EFFD', '#FBF1FC'] as const,
  brandPrimary: '#44167F',
  brandSecondary: '#55109B',
  brandStops: [
    '#8119C7',
    '#6E14B5',
    '#5A11A0',
    '#4C138D',
    '#44167F',
    '#441681',
    '#3D1472',
  ] as const,

  // Gradients & Shimmer
  primaryCtaGradient: ['#6B12B3', '#491188', '#330D63'] as const,
  primaryCtaDisabledGradient: ['#B992E0', '#A87ED2', '#976CC4'] as const,
  chipSelectedGradient: ['#7419BD', '#521596', '#44167F'] as const,
  modalPrimaryGradient: ['#6E14B5', '#4E148E', '#3D1472'] as const,
  badgeGradient: ['#7E36E8', '#5E1CA8'] as const,
  surfaceSheetGradient: ['#FFFFFF', '#FAF4FF', '#F3E8FF'] as const,
  shimmerColors: [
    'rgba(255,255,255,0)',
    'rgba(214,185,255,0.28)',
    'rgba(255,255,255,0)',
  ] as const,
  ctaShimmerColors: [
    'rgba(255,255,255,0)',
    'rgba(220,192,255,0.28)',
    'rgba(255,255,255,0)',
  ] as const,

  // Surfaces & Backdrops
  white: '#FFFFFF',
  surfaceWhiteTranslucent: 'rgba(255, 255, 255, 0.92)',
  surfaceTranslucentPill: 'rgba(255, 255, 255, 0.88)',
  surfaceTranslucentChip: 'rgba(255, 255, 255, 0.84)',
  slotBackground: 'rgba(255, 255, 255, 0.85)',
  slotOverlay: 'rgba(42, 12, 82, 0.54)',
  slotProgressTrack: 'rgba(255, 255, 255, 0.28)',
  cardCompletedBg: '#FCF8FF',
  cardIconBadgeBg: '#F3E7FE',
  toastInfoBg: '#FFFFFF',
  toastErrorBg: '#FFF5F8',
  surfaceSoftLavender: 'rgba(234, 213, 252, 0.56)',
  surfaceSelectedBand: '#F5EBFF',
  surfaceOtpFilled: '#FCF9FF',
  surfaceInfoBox: 'rgba(126, 54, 232, 0.1)',
  surfaceCodePill: 'rgba(126, 54, 232, 0.08)',
  backdropModal: 'rgba(34, 10, 66, 0.4)',
  backdropAuthSheet: 'rgba(42, 16, 77, 0.16)',

  // Text
  textPrimary: '#6E12B8',
  textSubtlePurple: '#6E14B5',
  textBrandDeep: '#5E1CA8',
  textBrandMedium: '#6D1B9E',
  textTaglineWelcome: '#6A1B9A',
  textHelperPurple: '#6E22AE',
  textCardSubtitle: '#732BB5',
  textSubtitleDark: '#5C1B99',
  textSecondary: '#5A348A',
  textMuted: '#8E60C6',
  textPlaceholder: '#9A71C4',
  textPlaceholderAuth: '#9A7BB8',
  textLinkAccent: '#7E3AF2',
  textHandwrittenNote: '#1D4ED8',
  taglineText: '#460D8B',
  legalText: '#670DA5',
  accentBlue: '#0F42E9',

  // Borders & Dividers
  borderInput: '#E2C9F9',
  borderInputFocused: '#7D09C7',
  borderChipSoft: '#DFC5FA',
  borderChipWhite: '#E1C7FA',
  borderChipSelected: '#521596',
  cardCompletedBorder: '#9C5CE8',
  slotBorderDashed: '#D4B4F8',
  progressInactive: '#E3C9F9',
  borderSheet: '#EAD5FC',
  borderDivider: '#F3E9FE',
  borderOtp: '#C9B2E6',
  borderOtpActive: '#6D1B9E',
  borderOtpFilled: '#8B4AE2',
  borderAuthOutlined: '#8B1FA9',
  borderAuthSheet: 'rgba(181, 137, 238, 0.35)',
  borderCodePill: 'rgba(181, 137, 238, 0.35)',
  borderInfoBox: 'rgba(181, 137, 238, 0.45)',
  sheetHandle: '#C9A8F6',
  whatsappBorder: '#7D09C7',

  // Icons
  iconPrimary: '#5B1F99',
  sparkleLavender: '#B88CFF',
  sparkleDeep: '#4B168A',
  sparkleRoyalBlue: '#2846C8',

  // Status & Feedback
  error: '#D92D69',
  errorAuth: '#DC2626',
  success: '#15803D',
  warning: '#F59E0B',
  whatsappGreen: '#25D366',

  // Background Decorations & SVG Stops
  waveFillSoft: 'rgba(216, 186, 250, 0.28)',
  waveFillLavender: '#EAD5FC',
  waveStroke: '#B589EE',
  groundShadowDark: '#9566B7',
  groundShadowLight: '#C5A2E4',
  buttonShadow: 'rgba(103, 13, 165, 0.13)',
  glowWhite: '#FFFFFF',
  glowFade: '#FAF2FD',
  glowTopRight: '#ECD8FD',
  glowTopRightAlt: '#EAD4FC',
  glowCenterHero: '#F0E2FB',
  glowNote: '#EAD6FC',
  glowNoteMid: '#F3E5FD',
  blobRightStart: '#EAD6FF',
  blobRightEnd: '#DCC0FF',
  blobLeftEnd: '#DFC4FF',
  blobRightSoftStart: '#ECD8FF',
  blobBottomStart: '#E1C7FF',
  blobBottomEnd: '#CCA8FF',
  cloudBackStart: '#DFC6FF',
  cloudBackEnd: '#C8A2FF',
  cloudFrontStart: '#E4CEFF',
  cloudFrontEnd: '#C59DFF',
  cloudCornerStart: '#DABFFF',
  cloudCornerEnd: '#C398FF',
  sheetBlobStart: '#E6D2FF',
  sheetBlobEnd: '#D3B4FF',
  mediaWaveStart: '#E9D6FF',
  mediaWaveEnd: '#D3B2FF',
  hillStart: '#8E60C6',
  hillMid: '#A277DA',
  hillEnd: '#B690EA',
  hillShadowDark: '#7246B0',
  hillShadowMid: '#9B6FD8',
  hillShadowLight: '#C8A8F8',

  // Third-Party Provider Logos
  googleBlue: '#4285F4',
  googleGreen: '#34A853',
  googleYellow: '#FBBC05',
  googleRed: '#EA4335',
  gmailRed: '#C5221F',
} as const;

export const fonts = {
  regular: 'Nunito_400Regular',
  medium: 'Nunito_500Medium',
  semiBold: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  extraBold: 'Nunito_800ExtraBold',
  handwriting: 'Caveat_600SemiBold',
} as const;

export const layout = {
  pillRadius: 999,
  buttonWidthRatio: 0.837,
  buttonMaxWidth: 380,
  buttonHeight: 52,
  buttonGap: 12,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  card: 20,
  modal: 24,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const typography = {
  pageTitle: { fontSize: 26, lineHeight: 32, letterSpacing: -0.3 },
  sectionTitle: { fontSize: 18, lineHeight: 24, letterSpacing: -0.1 },
  cardTitle: { fontSize: 16, lineHeight: 22 },
  body: { fontSize: 14, lineHeight: 20 },
  caption: { fontSize: 12, lineHeight: 16 },
  micro: { fontSize: 11, lineHeight: 14, letterSpacing: 0.4 },
} as const;

export const shadows = {
  card: {
    shadowColor: '#3D1472',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  floating: {
    shadowColor: '#2A0C52',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 6,
  },
} as const;

export function scaleFont(size: number, textScale: number): number {
  return Math.round(size * Math.max(0.9, Math.min(1.35, textScale)));
}

export function getAccessibleColors(highContrast: boolean) {
  if (!highContrast) {
    return {
      textPrimary: colors.brandPrimary,
      textSecondary: colors.textSubtlePurple,
      cardBorder: 'rgba(126, 54, 232, 0.2)',
      cardBackground: 'rgba(255, 255, 255, 0.92)',
    };
  }
  return {
    textPrimary: '#1A0433',
    textSecondary: '#2C0A55',
    cardBorder: '#2C0A55',
    cardBackground: '#FFFFFF',
  };
}
