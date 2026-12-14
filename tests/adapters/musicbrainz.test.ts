import { lookupArtistById } from '@/adapters/musicbrainz';

const MBID = '0383dadf-2a4e-4d10-a46a-e9e041da8eb3';
const fetchFn = (() => Promise.resolve(new Response(JSON.stringify({ id: MBID, name: 'x', genres: [] })))) as unknown as typeof fetch;

test('同時に呼んでも、それぞれ前の人の1秒あとまで待つ（同じ時刻に送らない）', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(1_000_000); // 時計を止めて、待つ長さだけを見る
  const waits: number[] = [];
  const sleep = async (ms: number) => {
    waits.push(ms);
  };
  await Promise.all([1, 2, 3].map(() => lookupArtistById(MBID, 'k', { fetchFn, sleep })));
  expect(waits).toEqual([1100, 2200]); // 1つ目はすぐ、2つ目は 1.1 秒、3つ目は 2.2 秒待つ
  jest.restoreAllMocks();
});

test('URL を壊す ID は送らない', async () => {
  const spy = jest.fn() as unknown as typeof fetch;
  await expect(lookupArtistById('../../evil?x=1', 'k', { fetchFn: spy })).rejects.toThrow('ID の形');
  expect(spy).not.toHaveBeenCalled();
});
