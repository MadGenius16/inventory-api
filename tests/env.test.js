import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const validSource = {
  PORT: '3000',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/inventory',
  INVITE_CODE: 'warehouse-code-1',
};

describe('loadEnv', () => {
  it('returns the port as a number and applies the defaults', () => {
    expect(loadEnv(validSource)).toEqual({
      PORT: 3000,
      MONGODB_URI: 'mongodb://127.0.0.1:27017/inventory',
      LOG_LEVEL: 'info',
      INVITE_CODE: 'warehouse-code-1',
      COOKIE_SECURE: true,
      TRUST_PROXY: 0,
    });
  });

  it('accepts Atlas connection strings', () => {
    const uri = 'mongodb+srv://user:pass@cluster0.example.mongodb.net/inventory';

    expect(loadEnv({ ...validSource, MONGODB_URI: uri }).MONGODB_URI).toBe(uri);
  });

  it('names every missing required variable in one error', () => {
    expect(() => loadEnv({})).toThrow(/PORT.*MONGODB_URI.*INVITE_CODE/);
  });

  it('rejects an unknown log level', () => {
    expect(() => loadEnv({ ...validSource, LOG_LEVEL: 'loud' })).toThrow(/LOG_LEVEL/);
  });

  it('does not reveal the connection string when it is malformed', () => {
    const load = () => loadEnv({ ...validSource, MONGODB_URI: 'postgres://user:s3cret@host/db' });

    expect(load).toThrow(/MONGODB_URI/);
    expect(load).not.toThrow(/s3cret/);
  });

  it('rejects an Invite Code shorter than 16 characters without revealing it', () => {
    const load = () => loadEnv({ ...validSource, INVITE_CODE: 'fifteen-chars-x' });

    expect(load).toThrow(/INVITE_CODE/);
    expect(load).not.toThrow(/fifteen-chars-x/);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['', true],
  ])('reads COOKIE_SECURE="%s" as %s', (text, expected) => {
    expect(loadEnv({ ...validSource, COOKIE_SECURE: text }).COOKIE_SECURE).toBe(expected);
  });

  it('rejects a COOKIE_SECURE that is not a boolean', () => {
    expect(() => loadEnv({ ...validSource, COOKIE_SECURE: 'no' })).toThrow(/COOKIE_SECURE/);
  });

  it.each([
    ['2', 2],
    ['0', 0],
    ['', 0],
  ])('reads TRUST_PROXY="%s" as %i', (text, expected) => {
    expect(loadEnv({ ...validSource, TRUST_PROXY: text }).TRUST_PROXY).toBe(expected);
  });

  it.each(['true', '-1', '1.5', '10.0.0.1'])('rejects TRUST_PROXY="%s"', (text) => {
    expect(() => loadEnv({ ...validSource, TRUST_PROXY: text })).toThrow(/TRUST_PROXY/);
  });
});
