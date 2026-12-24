import type { Cookie, Page } from '@playwright/test';
import { testConfig } from '../config/test.config';

const { origin } = testConfig.app;
/** The fake tokens last an hour. Sign in again well before that. */
const MAX_AGE_MS = 30 * 60 * 1000;

export type Session = { savedAt: number; cookies: Cookie[]; tokens: { name: string; value: string }[] };

/** Copies the signed-in user's cookies and Cognito tokens, leaving out anything else the app has stored. */
export async function saveSession(page: Page): Promise<Session> {
  const { cookies, origins } = await page.context().storageState();
  const stored = origins.find((candidate) => candidate.origin === origin)?.localStorage ?? [];
  const tokens = stored.filter(({ name }) => name.startsWith('CognitoIdentityServiceProvider.'));
  return { savedAt: Date.now(), cookies, tokens };
}

export const isFresh = (session?: Session): session is Session => !!session && Date.now() - session.savedAt < MAX_AGE_MS;

/** Signs a new page in without the login form. */
export async function restoreSession(page: Page, { cookies, tokens }: Session): Promise<void> {
  await page.context().addCookies(cookies);
  // Local storage can only be written from a page of the app's origin, and an empty one is the quickest.
  const blank = `${origin}/__restore-session`;
  await page.route(blank, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto(blank);
  await page.evaluate((items) => items.forEach(({ name, value }) => localStorage.setItem(name, value)), tokens);
  await page.unroute(blank);
}
