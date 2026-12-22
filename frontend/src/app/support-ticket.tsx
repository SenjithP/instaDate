import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { useAuth } from '../context/AuthContext';
import { useAccessibility } from '../providers/AccessibilityProvider';
import { supportApi, type SupportCategory, type SupportTicketItem } from '../services/supportApi';
import { colors, fonts, getAccessibleColors, scaleFont } from '../theme/tokens';
import {
  readUserLocalJson,
  removeUserLocalItem,
  writeUserLocalJson,
} from '../utils/localCache';

const SUPPORT_DRAFT_BASE_KEY = 'support_ticket_draft';

const CATEGORIES: { value: SupportCategory; label: string }[] = [
  { value: 'ACCOUNT_ACCESS', label: 'Account Access' },
  { value: 'SAFETY', label: 'Safety' },
  { value: 'AGE_RESTRICTION', label: 'Eligibility' },
  { value: 'OTHER', label: 'Other' },
];

function isValidSupportCategory(value: unknown): value is SupportCategory {
  return (
    value === 'ACCOUNT_ACCESS' ||
    value === 'SAFETY' ||
    value === 'AGE_RESTRICTION' ||
    value === 'OTHER'
  );
}

interface SupportDraft {
  category: SupportCategory;
  contactEmail: string;
  message: string;
  clientSubmissionId: string;
}

function makeSubmissionId(): string {
  return `sub_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function SupportTicketRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ category?: string; returnTo?: string }>();
  const initialCategory: SupportCategory = isValidSupportCategory(params.category)
    ? params.category
    : 'ACCOUNT_ACCESS';
  const draftBaseKey =
    initialCategory === 'AGE_RESTRICTION'
      ? `${SUPPORT_DRAFT_BASE_KEY}_eligibility`
      : SUPPORT_DRAFT_BASE_KEY;
  const { user, isAuthenticated } = useAuth();
  const { textScale, highContrast } = useAccessibility();
  const a11y = getAccessibleColors(highContrast);

  const userId = user?.id ?? null;
  const [category, setCategory] = useState<SupportCategory>(initialCategory);
  const [contactEmail, setContactEmail] = useState(user?.email ?? '');
  const [message, setMessage] = useState('');
  const [clientSubmissionId, setClientSubmissionId] = useState<string>(makeSubmissionId);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [draftSaveWarning, setDraftSaveWarning] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SupportTicketItem | null>(null);
  const inMemoryDraftRef = useRef<SupportDraft | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) setDraftLoaded(false);
    });
    if (!userId) {
      void Promise.resolve().then(() => {
        if (!active) return;
        setCategory(initialCategory);
        setMessage('');
        setContactEmail('');
        setSubmitted(null);
        setDraftSaveWarning(null);
        setDraftLoaded(true);
      });
      return () => {
        active = false;
      };
    }
    void readUserLocalJson<SupportDraft>(userId, draftBaseKey)
      .then((saved) => {
        if (!active) return;
        if (saved && (saved.message.trim().length > 0 || saved.contactEmail.trim().length > 0)) {
          setCategory(
            initialCategory === 'AGE_RESTRICTION'
              ? 'AGE_RESTRICTION'
              : isValidSupportCategory(saved.category)
                ? saved.category
                : initialCategory
          );
          setContactEmail(saved.contactEmail || user?.email || '');
          setMessage(saved.message);
          setClientSubmissionId(saved.clientSubmissionId || makeSubmissionId());
        } else {
          setCategory(initialCategory);
          setContactEmail(user?.email ?? '');
          setMessage('');
        }
      })
      .catch(() => {
        // Proceed cleanly with current form state if cache read fails
      })
      .finally(() => {
        if (active) setDraftLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [userId, user?.email, initialCategory, draftBaseKey]);

  useEffect(() => {
    if (!draftLoaded || !userId || submitted) return;
    if (!message.trim() && !contactEmail.trim()) return;
    const nextDraft: SupportDraft = {
      category,
      contactEmail,
      message,
      clientSubmissionId,
    };
    inMemoryDraftRef.current = nextDraft;
    let active = true;
    void writeUserLocalJson(userId, draftBaseKey, nextDraft).then((ok) => {
      if (!active) return;
      setDraftSaveWarning(
        ok
          ? null
          : 'Unable to save draft to device storage right now; your text remains preserved in memory.'
      );
    });
    return () => {
      active = false;
    };
  }, [draftLoaded, userId, draftBaseKey, category, contactEmail, message, clientSubmissionId, submitted]);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const handleBack = () => {
    const returnTo = typeof params.returnTo === 'string' ? params.returnTo : '';
    if (returnTo.startsWith('/') && !returnTo.startsWith('//')) {
      router.replace(returnTo as never);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/help-center' as never);
    }
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setErrorMsg(null);
    if (!contactEmail.trim() || !contactEmail.includes('@')) {
      setErrorMsg('Please enter a valid contact email address.');
      return;
    }
    if (message.trim().length < 10) {
      setErrorMsg('Please describe your issue in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await supportApi.createTicket({
        category,
        contactEmail: contactEmail.trim(),
        message: message.trim(),
        clientSubmissionId,
      });
      setSubmitted(res.ticket);
      setDraftSaveWarning(null);
      inMemoryDraftRef.current = null;
      if (userId) {
        await removeUserLocalItem(userId, draftBaseKey);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to submit support ticket. Your draft is saved.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />
      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={handleBack}
          style={styles.backBtn}
          hitSlop={10}
          testID="support-ticket-back-btn"
        >
          <BackArrowIcon size={22} color={a11y.textPrimary} />
        </Pressable>
        <Text
          style={[styles.headerTitle, { fontSize: scaleFont(19, textScale), color: a11y.textPrimary }]}
          testID="support-ticket-title"
        >
          Contact Support
        </Text>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 28,
          },
        ]}
      >
        {!isAuthenticated ? (
          <View
            style={[styles.card, { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder }]}
            testID="support-ticket-signed-out"
          >
            <Text style={[styles.cardTitle, { fontSize: scaleFont(15, textScale), color: a11y.textPrimary }]}>
              Sign in required to submit a ticket
            </Text>
            <Text style={[styles.cardSub, { fontSize: scaleFont(13, textScale), color: a11y.textSecondary }]}>
              Sign in to link your request to your account, or use our offline Help Center guidance.
            </Text>
          </View>
        ) : submitted ? (
          <View
            style={[styles.card, { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder }]}
            testID="support-ticket-confirmation"
          >
            <Text style={[styles.cardTitle, { fontSize: scaleFont(16, textScale), color: a11y.textPrimary }]}>
              Support Ticket Submitted
            </Text>
            <Text style={[styles.cardSub, { fontSize: scaleFont(13, textScale), color: a11y.textSecondary }]}>
              Ticket ID: {submitted.id} · Status: {submitted.status}
            </Text>
            <PrimaryGradientButton
              label="View My Tickets"
              onPress={() => router.replace('/support-tickets' as never)}
              testID="support-view-tickets-btn"
            />
          </View>
        ) : (
          <View
            style={[styles.card, { backgroundColor: a11y.cardBackground, borderColor: a11y.cardBorder }]}
          >
            <Text style={[styles.fieldLabel, { fontSize: scaleFont(13, textScale), color: a11y.textPrimary }]}>
              Category
            </Text>
            <View style={styles.chipsRow}>
              {CATEGORIES.map((c) => (
                <SelectablePillChip
                  key={c.value}
                  label={c.label}
                  selected={category === c.value}
                  onPress={() => setCategory(c.value)}
                />
              ))}
            </View>

            <Text style={[styles.fieldLabel, { fontSize: scaleFont(13, textScale), color: a11y.textPrimary }]}>
              Contact Email
            </Text>
            <TextInput
              value={contactEmail}
              onChangeText={setContactEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              style={[styles.input, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary, borderColor: a11y.cardBorder }]}
              testID="support-ticket-email-input"
            />

            <Text style={[styles.fieldLabel, { fontSize: scaleFont(13, textScale), color: a11y.textPrimary }]}>
              Description
            </Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="Describe how we can help (minimum 10 characters)"
              multiline
              style={[styles.input, styles.textArea, { fontSize: scaleFont(14, textScale), color: a11y.textPrimary, borderColor: a11y.cardBorder }]}
              testID="support-ticket-message-input"
            />

            {draftSaveWarning ? (
              <Text style={[styles.cardSub, { fontSize: scaleFont(12, textScale), color: a11y.textSecondary }]} testID="support-draft-warning">
                {draftSaveWarning}
              </Text>
            ) : null}

            {errorMsg ? (
              <Text style={[styles.errorText, { fontSize: scaleFont(13, textScale) }]} testID="support-ticket-error">
                {errorMsg}
              </Text>
            ) : null}

            <PrimaryGradientButton
              label={submitting ? 'Submitting...' : 'Submit Ticket'}
              onPress={() => void handleSubmit()}
              isLoading={submitting}
              testID="support-ticket-submit-btn"
            />
          </View>
        )}
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontFamily: fonts.bold },
  placeholder: { width: 36 },
  content: { paddingTop: 8, gap: 12 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  cardTitle: { fontFamily: fonts.bold },
  cardSub: { fontFamily: fonts.medium, lineHeight: 19 },
  fieldLabel: { fontFamily: fonts.bold },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    fontFamily: fonts.medium,
  },
  textArea: { minHeight: 100, textAlignVertical: 'top' },
  errorText: { fontFamily: fonts.semiBold, color: '#991B1B' },
});
