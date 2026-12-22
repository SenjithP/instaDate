import { expect, type APIRequestContext, type Page } from '@playwright/test';

export function getApiUrl(): string {
  const url = process.env.E2E_API_URL;
  if (!url) {
    throw new Error('E2E_API_URL is not set. Run via `npm run test:e2e:phase2`.');
  }
  return url;
}

export function getMongoUri(): string {
  const uri = process.env.E2E_MONGO_URI;
  if (!uri) {
    throw new Error('E2E_MONGO_URI is not set. Run via `npm run test:e2e:phase2`.');
  }
  return uri;
}

export function makeUniqueEmail(prefix = 'e2e'): string {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  return `${prefix}-${stamp}@test.meetnow`;
}

export function makeUniqueIndianPhone(seed?: number): string {
  const suffix = String(seed ?? Math.floor(100000000 + Math.random() * 899999999)).slice(-9);
  return `9${suffix}`;
}

let syntheticClientCounter = 1;

export function nextSyntheticClientIp(): string {
  const octet3 = Math.floor(syntheticClientCounter / 250) % 250;
  const octet4 = (syntheticClientCounter % 250) + 1;
  syntheticClientCounter += 1;
  return `198.51.${octet3}.${octet4}`;
}

export async function apiRegisterSyntheticUser(
  request: APIRequestContext,
  input: { email: string; password: string; displayName?: string }
): Promise<{
  userId: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}> {
  const apiUrl = getApiUrl();
  const res = await request.post(`${apiUrl}/api/v1/auth/email/register`, {
    headers: { 'x-forwarded-for': nextSyntheticClientIp() },
    data: {
      email: input.email,
      password: input.password,
      ...(input.displayName ? { displayName: input.displayName } : {}),
    },
  });
  expect(res.status()).toBe(201);
  const body = (await res.json()) as {
    success: boolean;
    data: {
      user: { id: string; email: string };
      tokens: { accessToken: string; refreshToken: string };
    };
  };
  expect(body.success).toBe(true);
  return {
    userId: body.data.user.id,
    email: body.data.user.email,
    accessToken: body.data.tokens.accessToken,
    refreshToken: body.data.tokens.refreshToken,
  };
}

export async function seedBrowserTokens(
  page: Page,
  tokens: { accessToken: string; refreshToken: string }
): Promise<void> {
  await page.addInitScript(
    ({ accessToken, refreshToken }) => {
      window.sessionStorage.setItem('meetnow_access_token', accessToken);
      window.sessionStorage.setItem('meetnow_refresh_token', refreshToken);
    },
    tokens
  );
}

export async function readStoredTokens(page: Page): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
}> {
  return page.evaluate(() => ({
    accessToken: window.sessionStorage.getItem('meetnow_access_token'),
    refreshToken: window.sessionStorage.getItem('meetnow_refresh_token'),
  }));
}

export async function openEmailPasswordSheet(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByText('Continue with Email').click();
  await page.getByRole('button', { name: 'Choose sign-in' }).click();
  await expect(page.getByText('Email Sign In')).toBeVisible();
}

export async function openPhoneSheet(
  page: Page,
  channel: 'SMS' | 'WHATSAPP' = 'SMS'
): Promise<void> {
  await page.goto('/');
  await page.getByText(channel === 'WHATSAPP' ? 'Continue with WhatsApp' : 'Continue with Phone').click();
  await page.getByRole('button', { name: 'Choose sign-in' }).click();
  await expect(page.getByText('Send code')).toBeVisible();
}
