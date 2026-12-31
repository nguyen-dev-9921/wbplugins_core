const COOKIE_NAME = 'mango_admin';
const COOKIE_ATTRIBUTES = 'Path=/v1/admin; HttpOnly; Secure; SameSite=Strict';

export function sessionCookie(token: string, maxAgeSeconds: number): string {
  return `${COOKIE_NAME}=${token}; Max-Age=${String(maxAgeSeconds)}; ${COOKIE_ATTRIBUTES}`;
}

export function readSessionToken(header: string | undefined): string | null {
  const entry = header
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));
  const token = entry?.slice(COOKIE_NAME.length + 1);
  return token === undefined || token === '' ? null : token;
}
