import { isDbLocked, MAX_DB_RETRIES, retryDelayMs } from '@/db/openRetry';

const named = (name: string, message: string) => Object.assign(new Error(message), { name });

describe('isDbLocked：ほかのページが DB をつかんでいるせいのエラーか', () => {
  test('Chrome / Firefox の NoModificationAllowedError と、Access Handle 系の文', () => {
    expect(isDbLocked(named('NoModificationAllowedError', 'Failed to execute createSyncAccessHandle'), true)).toBe(true);
    expect(isDbLocked(new Error('NoModificationAllowedError: Access Handles cannot be created'), true)).toBe(true);
  });

  test('Safari の InvalidStateError（名前だけ・文だけのどちらでも）', () => {
    expect(isDbLocked(named('InvalidStateError', 'The object is in an invalid state.'), true)).toBe(true);
    expect(isDbLocked(new Error('The object is in an invalid state.'), true)).toBe(true);
  });

  test('ほかのエラーと、Web 以外では待たない', () => {
    expect(isDbLocked(new Error('no such table: profile'), true)).toBe(false);
    expect(isDbLocked(named('InvalidStateError', 'The object is in an invalid state.'), false)).toBe(false);
  });
});

test('開き直すまでの待ち時間は 250ms から伸びていき、合計 30 秒ほどであきらめる', () => {
  const delays = Array.from({ length: MAX_DB_RETRIES }, (_, i) => retryDelayMs(i));
  expect(delays[0]).toBe(250);
  delays.slice(1).forEach((d, i) => expect(d).toBeGreaterThanOrEqual(delays[i]));
  const total = delays.reduce((a, b) => a + b, 0);
  expect(total).toBeGreaterThan(25_000);
  expect(total).toBeLessThan(35_000);
});
