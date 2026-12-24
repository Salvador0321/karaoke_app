import { parseStoredPkce, storedPkceText } from '@/adapters/spotifyPkce';

test('預けた合言葉と戻り先を、そのまま読み戻せる', () => {
  const pkce = { verifier: 'v', state: 's', next: 'onboarding' } as const;
  expect(parseStoredPkce(storedPkceText(pkce))).toEqual({ kind: 'ok', pkce });
  expect(parseStoredPkce(storedPkceText({ ...pkce, next: 'history' }))).toEqual({ kind: 'ok', pkce: { ...pkce, next: 'history' } });
});

test('next がない前の形式は、履歴画面から始めたものとして扱う', () => {
  expect(parseStoredPkce(JSON.stringify({ verifier: 'v', state: 's' }))).toEqual({
    kind: 'ok',
    pkce: { verifier: 'v', state: 's', next: 'history' },
  });
  expect(parseStoredPkce(JSON.stringify({ verifier: 'v', state: 's', next: 'somewhere' }))).toMatchObject({ pkce: { next: 'history' } });
});

test('預けたものがない・壊れているときは見分けられる', () => {
  expect(parseStoredPkce(null)).toEqual({ kind: 'missing' });
  expect(parseStoredPkce('{')).toEqual({ kind: 'broken' });
  expect(parseStoredPkce('null')).toEqual({ kind: 'broken' });
  expect(parseStoredPkce(JSON.stringify({ verifier: 1, state: 's' }))).toEqual({ kind: 'broken' });
});
