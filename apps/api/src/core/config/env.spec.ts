import { loadEnv } from './env.js';

export const goodEnv = {
  APP_MASTER_KEY: 'm'.repeat(44),
  JWT_ACCESS_SECRET: 'a'.repeat(43),
  JWT_REFRESH_SECRET: 'b'.repeat(43),
  INTERNAL_API_TOKEN: 'i'.repeat(43),
  APP_PUBLIC_URL: 'http://localhost:3000',
};

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv(goodEnv);
    expect(env.PORT).toBe(4000);
    expect(env.HOST).toBe('0.0.0.0');
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('fails on missing vars, naming them', () => {
    expect(() => loadEnv({})).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('never prints secret values in the error', () => {
    const secret = 'short-secret-value';
    let msg = '';
    try {
      loadEnv({ ...goodEnv, JWT_ACCESS_SECRET: secret, PORT: 'abc' });
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/JWT_ACCESS_SECRET/);
    expect(msg).toMatch(/PORT/);
    expect(msg).not.toContain(secret);
    expect(msg).not.toContain('abc');
  });
});
