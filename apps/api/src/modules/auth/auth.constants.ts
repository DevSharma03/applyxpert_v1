export const ACCESS_COOKIE = 'ax_at';
export const REFRESH_COOKIE = 'ax_rt';
export const CSRF_COOKIE = 'ax_csrf';
export const CSRF_HEADER = 'x-csrf-token';
export const ACCESS_TTL_S = 15 * 60;
export const REFRESH_TTL_S = 30 * 24 * 3600;
/** A token rotated away less than this long ago is a benign race (double tab/retry), not theft. */
export const REFRESH_GRACE_MS = 10_000;
export const JWT_ISSUER = 'applyxpert-api';
export const JWT_AUDIENCE = 'applyxpert-web';
export const REFRESH_PATH = '/api/v1/auth'; // refresh cookie is only sent to auth routes
