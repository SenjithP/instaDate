export const colors = {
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
  textPrimary: '#6E12B8',
  taglineText: '#460D8B',
  legalText: '#670DA5',
  accentBlue: '#0F42E9',
  whatsappBorder: '#7D09C7',
  whatsappGreen: '#25D366',
  sparkleLavender: '#B88CFF',
  sparkleDeep: '#4B168A',
  waveFillSoft: 'rgba(216, 186, 250, 0.28)',
  waveFillLavender: '#EAD5FC',
  waveStroke: '#B589EE',
  groundShadowDark: '#9566B7',
  groundShadowLight: '#C5A2E4',
  buttonShadow: 'rgba(103, 13, 165, 0.13)',
  white: '#FFFFFF',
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
