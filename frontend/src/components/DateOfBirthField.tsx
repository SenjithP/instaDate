import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  MIN_AGE_YEARS,
  MIN_BIRTH_YEAR,
  calculateAge,
  formatBirthDate,
  getDefaultPickerDate,
  getMaxSelectableDate,
} from '../schemas/profileSetupSchema';
import { colors, fonts, layout } from '../theme/tokens';
import { CalendarOutlineIcon } from './ProfileFieldIcons';

interface DateOfBirthFieldProps {
  label?: string;
  placeholder?: string;
  value: Date | undefined;
  onChange: (date: Date) => void;
  onBlur?: () => void;
  errorMessage?: string;
}

const ITEM_HEIGHT = 44;
const VISIBLE_ITEMS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS;

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

interface WheelColumnProps<T extends string | number> {
  items: readonly T[];
  selectedValue: T;
  onSelect: (value: T) => void;
  formatItem?: (item: T) => string;
  accessibilityLabel: string;
}

function WheelColumn<T extends string | number>({
  items,
  selectedValue,
  onSelect,
  formatItem,
  accessibilityLabel,
}: WheelColumnProps<T>) {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const selectedIndex = Math.max(0, items.indexOf(selectedValue));

  useEffect(() => {
    const offset = selectedIndex * ITEM_HEIGHT;
    scrollRef.current?.scrollTo({ y: offset, animated: false });
  }, [selectedIndex]);

  const handleScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const rawIndex = Math.round(e.nativeEvent.contentOffset.y / ITEM_HEIGHT);
    const clampedIndex = Math.max(0, Math.min(items.length - 1, rawIndex));
    const nextValue = items[clampedIndex];
    if (nextValue !== undefined && nextValue !== selectedValue) {
      onSelect(nextValue);
    }
  };

  return (
    <View style={styles.wheelColumn} accessibilityLabel={accessibilityLabel}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        nestedScrollEnabled
        onMomentumScrollEnd={handleScrollEnd}
        onScrollEndDrag={(e) => {
          if (e.nativeEvent.velocity?.y === 0) {
            handleScrollEnd(e);
          }
        }}
        contentContainerStyle={{
          paddingVertical: ITEM_HEIGHT * 2,
        }}
      >
        {items.map((item, idx) => {
          const isSelected = item === selectedValue;
          const label = formatItem ? formatItem(item) : String(item);
          return (
            <Pressable
              key={`${label}-${idx}`}
              onPress={() => {
                onSelect(item);
                scrollRef.current?.scrollTo({
                  y: idx * ITEM_HEIGHT,
                  animated: true,
                });
              }}
              style={styles.wheelItem}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
            >
              <Text
                style={[
                  styles.wheelItemText,
                  isSelected && styles.wheelItemTextSelected,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function DateOfBirthField({
  label = 'Date of Birth',
  placeholder = 'Select date of birth',
  value,
  onChange,
  onBlur,
  errorMessage,
}: DateOfBirthFieldProps) {
  const insets = useSafeAreaInsets();
  const [isOpen, setIsOpen] = useState(false);

  const today = useMemo(() => getMaxSelectableDate(), []);
  const initialDate = value ?? getDefaultPickerDate(today);

  const [draftYear, setDraftYear] = useState<number>(initialDate.getUTCFullYear());
  const [draftMonth, setDraftMonth] = useState<number>(initialDate.getUTCMonth());
  const [draftDay, setDraftDay] = useState<number>(initialDate.getUTCDate());

  const hasError = Boolean(errorMessage);

  const years = useMemo(() => {
    const currentYear = today.getUTCFullYear();
    const list: number[] = [];
    for (let y = currentYear; y >= MIN_BIRTH_YEAR; y -= 1) {
      list.push(y);
    }
    return list;
  }, [today]);

  const months = useMemo(() => {
    const maxMonth =
      draftYear === today.getUTCFullYear() ? today.getUTCMonth() : 11;
    const list: number[] = [];
    for (let m = 0; m <= maxMonth; m += 1) {
      list.push(m);
    }
    return list;
  }, [draftYear, today]);

  const days = useMemo(() => {
    const totalDays = getDaysInMonth(draftYear, draftMonth);
    const maxDay =
      draftYear === today.getUTCFullYear() && draftMonth === today.getUTCMonth()
        ? today.getUTCDate()
        : totalDays;
    const list: number[] = [];
    for (let d = 1; d <= maxDay; d += 1) {
      list.push(d);
    }
    return list;
  }, [draftYear, draftMonth, today]);

  const safeMonth = Math.min(draftMonth, months[months.length - 1] ?? 11);
  const safeDay = Math.min(draftDay, days[days.length - 1] ?? 28);
  const previewDate = useMemo(
    () => new Date(Date.UTC(draftYear, safeMonth, safeDay)),
    [draftYear, safeMonth, safeDay]
  );
  const previewAge = useMemo(
    () => calculateAge(previewDate, today),
    [previewDate, today]
  );
  const isUnderagePreview = previewAge < MIN_AGE_YEARS;

  const openPicker = () => {
    Keyboard.dismiss();
    const base = value ?? getDefaultPickerDate(today);
    setDraftYear(base.getUTCFullYear());
    setDraftMonth(base.getUTCMonth());
    setDraftDay(base.getUTCDate());
    setIsOpen(true);
  };

  const closeWithoutSaving = () => {
    setIsOpen(false);
    onBlur?.();
  };

  const handleConfirm = () => {
    const selected = new Date(Date.UTC(draftYear, safeMonth, safeDay));
    onChange(selected);
    setIsOpen(false);
    onBlur?.();
  };

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label} maxFontSizeMultiplier={1.2}>
        {label}
      </Text>

      <Pressable
        onPress={openPicker}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint="Opens date picker to select your date of birth"
        style={[
          styles.pillContainer,
          isOpen && styles.pillFocused,
          hasError && styles.pillError,
        ]}
      >
        <View style={styles.iconWrapper}>
          <CalendarOutlineIcon size={20} color={colors.iconPrimary} />
        </View>
        <Text
          style={[styles.valueText, !value && styles.placeholderText]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          {value ? formatBirthDate(value) : placeholder}
        </Text>
      </Pressable>

      {hasError && (
        <Text style={styles.errorText} accessibilityRole="alert">
          {errorMessage}
        </Text>
      )}

      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={closeWithoutSaving}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeWithoutSaving}>
          <Pressable
            style={[
              styles.pickerSheet,
              { paddingBottom: Math.max(insets.bottom, 20) + 18 },
            ]}
            onPress={() => undefined}
          >
            <View style={styles.sheetHeader}>
              <Pressable
                onPress={closeWithoutSaving}
                accessibilityRole="button"
                accessibilityLabel="Cancel date selection"
                hitSlop={10}
              >
                <Text style={styles.sheetCancelText}>Cancel</Text>
              </Pressable>
              <Text style={styles.sheetTitle}>Date of Birth</Text>
              <Pressable
                onPress={handleConfirm}
                accessibilityRole="button"
                accessibilityLabel="Confirm date of birth"
                hitSlop={10}
              >
                <Text style={styles.sheetDoneText}>Done</Text>
              </Pressable>
            </View>

            <View style={styles.wheelContainer}>
              <View pointerEvents="none" style={styles.selectionBand} />
              <WheelColumn
                items={months}
                selectedValue={safeMonth}
                onSelect={(m) => setDraftMonth(m)}
                formatItem={(m) => MONTH_NAMES[m] ?? ''}
                accessibilityLabel="Select birth month"
              />
              <WheelColumn
                items={days}
                selectedValue={safeDay}
                onSelect={(d) => setDraftDay(d)}
                formatItem={(d) => String(d).padStart(2, '0')}
                accessibilityLabel="Select birth day"
              />
              <WheelColumn
                items={years}
                selectedValue={draftYear}
                onSelect={(y) => setDraftYear(y)}
                accessibilityLabel="Select birth year"
              />
            </View>

            <View style={styles.agePreviewRow}>
              <Text
                style={[
                  styles.agePreviewText,
                  isUnderagePreview && styles.agePreviewError,
                ]}
                accessibilityLiveRegion="polite"
              >
                {isUnderagePreview
                  ? `Age: ${Math.max(0, previewAge)} — You must be at least ${MIN_AGE_YEARS} years old`
                  : `Age: ${previewAge} years`}
              </Text>
            </View>

            <Pressable
              onPress={handleConfirm}
              style={styles.confirmBtnWrapper}
              accessibilityRole="button"
              accessibilityLabel="Confirm Date of Birth"
            >
              <LinearGradient
                colors={colors.modalPrimaryGradient}
                start={{ x: 0, y: 0.2 }}
                end={{ x: 1, y: 0.8 }}
                style={styles.confirmBtnGradient}
              >
                <Text style={styles.confirmBtnText}>Confirm Date</Text>
              </LinearGradient>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fieldGroup: {
    width: '100%',
  },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.brandPrimary,
    marginBottom: 8,
  },
  pillContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    borderRadius: layout.pillRadius,
    backgroundColor: colors.white,
    borderWidth: 1.2,
    borderColor: colors.borderInput,
    paddingHorizontal: 18,
    ...Platform.select({
      ios: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: {
        elevation: 2,
        shadowColor: colors.legalText,
      },
      default: {
        shadowColor: colors.legalText,
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  pillFocused: {
    borderColor: colors.borderInputFocused,
    borderWidth: 1.5,
  },
  pillError: {
    borderColor: colors.error,
    borderWidth: 1.4,
  },
  iconWrapper: {
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15.5,
    color: colors.brandPrimary,
  },
  placeholderText: {
    color: colors.textPlaceholder,
  },
  errorText: {
    marginTop: 5,
    marginLeft: 12,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 16,
    color: colors.error,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.backdropModal,
    justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: 28,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: colors.borderSheet,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderDivider,
  },
  sheetTitle: {
    fontFamily: fonts.bold,
    fontSize: 16.5,
    color: colors.brandPrimary,
  },
  sheetCancelText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textMuted,
  },
  sheetDoneText: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    color: colors.textPrimary,
  },
  wheelContainer: {
    height: WHEEL_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 12,
    position: 'relative',
  },
  selectionBand: {
    position: 'absolute',
    left: 4,
    right: 4,
    top: ITEM_HEIGHT * 2,
    height: ITEM_HEIGHT,
    borderRadius: 14,
    backgroundColor: colors.surfaceSelectedBand,
    borderWidth: 1,
    borderColor: colors.borderChipSoft,
  },
  wheelColumn: {
    flex: 1,
    height: WHEEL_HEIGHT,
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  wheelItemText: {
    fontFamily: fonts.medium,
    fontSize: 16,
    color: colors.textPlaceholder,
  },
  wheelItemTextSelected: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.brandPrimary,
  },
  confirmBtnWrapper: {
    height: 48,
    borderRadius: layout.pillRadius,
    overflow: 'hidden',
    marginTop: 6,
  },
  agePreviewRow: {
    alignItems: 'center',
    marginBottom: 8,
  },
  agePreviewText: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.textPrimary,
  },
  agePreviewError: {
    color: colors.error,
  },
  confirmBtnGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBtnText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.white,
  },
});
