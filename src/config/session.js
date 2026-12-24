export const SESSION_LIFETIME_MS = 5 * 24 * 60 * 60 * 1000;

export const SESSION_COOKIE_NAME = 'session';

export const createSessionCookieOptions = ({ secure }) => ({
  httpOnly: true,
  // This is the CSRF protection, so GET endpoints must never change data.
  sameSite: 'lax',
  secure,
  path: '/',
  maxAge: SESSION_LIFETIME_MS,
});
