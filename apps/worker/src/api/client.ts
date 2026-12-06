import createClient from 'openapi-fetch';
import type { paths } from './generated/schema';

/** Worker client for api /internal/*: service token header, no cookies. */
export function createApiClient(baseUrl: string, internalToken: string) {
  return createClient<paths>({ baseUrl, headers: { 'X-Service-Token': internalToken } });
}
