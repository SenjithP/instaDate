import QRCode from 'qrcode';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

interface QrCodeBadgeProps {
  value: string;
  size?: number;
}

export function QrCodeBadge({ value, size = 144 }: QrCodeBadgeProps) {
  const { modulesSize, darkCells } = useMemo(() => {
    const qr = QRCode.create(value || 'THQR', { errorCorrectionLevel: 'M' });
    const n = qr.modules.size;
    const cells: Array<{ x: number; y: number }> = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (qr.modules.get(y, x)) {
          cells.push({ x, y });
        }
      }
    }
    return { modulesSize: n, darkCells: cells };
  }, [value]);

  const quietZone = 2;
  const totalModules = modulesSize + quietZone * 2;
  const cell = size / totalModules;

  return (
    <View style={styles.wrap} accessibilityLabel={`QR Code ${value}`}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill="#FFFFFF" />
        {darkCells.map((c, idx) => (
          <Rect
            key={idx}
            x={(c.x + quietZone) * cell}
            y={(c.y + quietZone) * cell}
            width={cell}
            height={cell}
            fill="#1F1635"
          />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: 8,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignSelf: 'center',
  },
});
