import createClient from 'openapi-fetch';
import type { paths } from './generated/schema';

const CSRF_COOKIE = 'ax_csrf';
const CSRF_HEADER = 'x-csrf-token';

const readCookie = (name: string): string | undefined =>
  typeof document === 'undefined'
    ? undefined
    : document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

/** Browser client: httpOnly session cookies + double-submit CSRF header on mutations. */
export function createApiClient(baseUrl = '/api') {
  const client = createClient<paths>({ baseUrl, credentials: 'include' });
  client.use({
    onRequest({ request }) {
      const csrf = readCookie(CSRF_COOKIE);
      if (csrf && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) request.headers.set(CSRF_HEADER, csrf);
      return request;
    },
  });
  return client;
}
