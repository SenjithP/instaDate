export interface HelpFaqItem {
  id: string;
  category: 'Safety' | 'Account & Sign-In' | 'Verification' | 'Radar & GPS' | 'Privacy';
  question: string;
  answer: string;
}

export const OFFLINE_HELP_FAQS: HelpFaqItem[] = [
  {
    id: 'faq-safety-sos',
    category: 'Safety',
    question: 'How do I get emergency help without internet?',
    answer:
      'Press and hold the SOS button for 2.5 seconds in Date Mode or Safety Center. When offline, MeetNow prepares SMS and local emergency dialer options immediately.',
  },
  {
    id: 'faq-safety-block',
    category: 'Safety',
    question: 'What happens when I block or report someone?',
    answer:
      'Blocking immediately ends the match, stops location sharing, and hides you from each other. Reporting sends a moderation case independently without forcing a block.',
  },
  {
    id: 'faq-signin-otp',
    category: 'Account & Sign-In',
    question: 'Why did my sign-in verification code expire?',
    answer:
      'OTP codes expire after 5 minutes for your security. Tap Resend Code on the verification screen or sign in with Google or WhatsApp.',
  },
  {
    id: 'faq-verification-18',
    category: 'Verification',
    question: 'Why is 18+ age verification required?',
    answer:
      'MeetNow is strictly for adults aged 18 and older. If your age check was flagged in error, submit an AGE_RESTRICTION support ticket from this screen.',
  },
  {
    id: 'faq-radar-gps',
    category: 'Radar & GPS',
    question: 'Why did Radar clear nearby profiles when my connection dropped?',
    answer:
      'To protect privacy and prevent stale locations, MeetNow clears nearby profiles whenever you go offline and requires fresh GPS on reconnect.',
  },
  {
    id: 'faq-privacy-free',
    category: 'Privacy',
    question: 'Are safety, discovery, or messaging features behind a paywall?',
    answer:
      'No. All Release 1 discovery, messaging, and safety tools are 100% free with no subscriptions or Boost paywalls.',
  },
];

export const OFFLINE_SAFETY_GUIDANCE = [
  'Call local emergency services directly (e.g., 112 / 911 / 999) if you are in immediate danger.',
  'Use the SMS fallback in Date Mode or Safety Center to alert confirmed trusted contacts without internet.',
  'Move to a populated, well-lit public space and notify venue staff if you feel uncomfortable.',
];
