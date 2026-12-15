import { codeFromText, decodeMember, encodeMember, keyOf, LIMITS, memberFromUser } from '@/group/member';

const id = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

test('keyOf：MBID の先頭8文字。MBID でない ID（端末内の曲）は null', () => {
  expect(keyOf('ABCDEF12-0000-4000-8000-000000000000')).toBe('abcdef12');
  expect(keyOf('local:x:y')).toBeNull();
});

test('memberFromUser：歌える・知っている・好きなアーティストに分け、端末内の曲は入れない', () => {
  const m = memberFromUser('たろう', {
    familiarity: new Map([[id(1), 1], [id(2), 0.75], [id(3), 0.2], ['local:a:b', 1]]),
    artistWeights: new Map([[id(9), 1], [id(8), 0.1]]),
  });
  expect([...m.sing]).toEqual(['00000001']);
  expect([...m.know]).toEqual(['00000002']);
  expect([...m.artists]).toEqual(['00000009']);
});

test('encode → decode で元に戻る（日本語の名前も）', () => {
  const m = { name: 'はなこ🎤', sing: new Set(['00000001', 'abcdef12']), know: new Set(['00000002']), artists: new Set(['ffffffff']) };
  const code = encodeMember(m);
  expect(code).toMatch(/^[A-Za-z0-9_-]+$/); // URL にそのまま入れられる文字だけ
  expect(decodeMember(code)).toEqual(m);
});

test('上限いっぱいでもリンクは 3000 文字以内', () => {
  const keys = (n: number, off: number) => new Set(Array.from({ length: n }, (_, i) => String(i + off).padStart(8, '0')));
  const m = { name: 'あ'.repeat(20), sing: keys(LIMITS.sing, 0), know: keys(LIMITS.know, 1000), artists: keys(LIMITS.artists, 5000) };
  expect(encodeMember(m).length).toBeLessThan(3000);
});

test('壊れた・別物のリンクはエラー', () => {
  const good = encodeMember({ name: 'a', sing: new Set(['00000001']), know: new Set(), artists: new Set() });
  expect(() => decodeMember('!!!')).toThrow('リンクが壊れている');
  expect(() => decodeMember(good.slice(0, -3))).toThrow('リンクが壊れている'); // 途中で切れた
  expect(() => decodeMember(good + 'AAAA')).toThrow('リンクが壊れている'); // 余分なデータ
  expect(() => decodeMember(btoa('\u0002abc'))).toThrow('リンクが壊れている'); // 版が違う
});

test('codeFromText：LINE の文章ごと貼っても、中身だけでも取り出せる', () => {
  expect(codeFromText('たろうの曲リストです\nhttps://example.com/group?m=AbC_-123 ')).toBe('AbC_-123');
  expect(codeFromText('https://example.com/group#m=AbC_-123')).toBe('AbC_-123'); // Web のリンク
  expect(codeFromText('  AbC_-123 ')).toBe('AbC_-123');
  expect(codeFromText('こんにちは')).toBeNull();
});

test('長い名前は文字の途中で切らずに縮める', () => {
  // 'a'（1バイト）+ 'あ'（3バイト）×25。60バイトに切ると 'あ' の途中で切れるので、'あ' は19個まで
  const name = 'a' + 'あ'.repeat(25);
  const back = decodeMember(encodeMember({ name, sing: new Set(), know: new Set(), artists: new Set() }));
  expect(back.name).toBe('a' + 'あ'.repeat(19));
});

test('個数が上限を超えるリンクはエラー', () => {
  const bytes = [1, 1, 0x41, 0xff, 0xff]; // 名前 A のあと、歌える曲が 65535 個とある
  const code = btoa(String.fromCharCode(...bytes)).replace(/=+$/, '');
  expect(() => decodeMember(code)).toThrow();
  expect(LIMITS.sing).toBeLessThan(65535);
});

test('名前の制御文字・文字の向きを変える文字は消す', () => {
  const name = '\u0000all\u202eたろう';
  expect(decodeMember(encodeMember({ name, sing: new Set(), know: new Set(), artists: new Set() })).name).toBe('allたろう');
});
