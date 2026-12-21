import { addGroupMember, loadGroupMembers, loadOrCreateMyMemberId, removeGroupMembers } from '@/db/group';
import { getSetting, setSetting } from '@/db/history';
import { encodeMember } from '@/group/member';

import { openMigratedDb } from '../helpers/testDb';

const code = (name: string, sing: string[] = []) => encodeMember({ name, sing: new Set(sing), know: new Set(), artists: new Set() });
/** ID 入り（v2）のリンク */
const codeWithId = (id: string, name: string, sing: string[] = []) =>
  encodeMember({ id, name, sing: new Set(sing), know: new Set(), artists: new Set() });
const ID_A = 'aaaaaaaaaaaaaaaa';
const ID_B = 'bbbbbbbbbbbbbbbb';
const NOW = new Date('2026-12-11T00:00:00Z');

test('足す・同じ名前は置き換え・外す・全員外す', async () => {
  const { db } = await openMigratedDb();
  expect((await addGroupMember(db, code('たろう'), NOW)).replaced).toBe(false);
  await addGroupMember(db, code('はなこ'), NOW);
  expect((await addGroupMember(db, code('たろう', ['00000001']), NOW)).replaced).toBe(true);
  const members = await loadGroupMembers(db);
  expect(members.map((m) => m.name)).toEqual(['はなこ', 'たろう']);
  expect([...members[1].sing]).toEqual(['00000001']);
  await removeGroupMembers(db, 'はなこ');
  expect((await loadGroupMembers(db)).map((m) => m.name)).toEqual(['たろう']);
  await removeGroupMembers(db);
  expect(await loadGroupMembers(db)).toEqual([]);
});

test('壊れたリンクは足さない。保存が壊れていても空として読む', async () => {
  const { db } = await openMigratedDb();
  await expect(addGroupMember(db, 'xx', NOW)).rejects.toThrow('リンクが壊れている');
  await expect(addGroupMember(db, code('あなた'), NOW)).rejects.toThrow('名前は使えません'); // 画面の「あなた」（自分）と区別できなくなる
  await setSetting(db, 'group_members', '{oops');
  expect(await loadGroupMembers(db)).toEqual([]);
});

test('ID 入りのリンク：同じ名前でも ID が違えば別の人、同じ ID なら名前が変わっても置き換え', async () => {
  const { db } = await openMigratedDb();
  await addGroupMember(db, codeWithId(ID_A, 'たろう'), NOW);
  expect((await addGroupMember(db, codeWithId(ID_B, 'たろう'), NOW)).replaced).toBe(false); // 同じ名前の別の人
  expect((await addGroupMember(db, codeWithId(ID_A, 'タロウ', ['00000001']), NOW)).replaced).toBe(true); // 名前を変えて送り直した
  const members = await loadGroupMembers(db);
  expect(members.map((m) => [m.id, m.name])).toEqual([[ID_B, 'たろう'], [ID_A, 'タロウ']]);

  await removeGroupMembers(db, members[0]); // ID_B の「たろう」だけ外す
  expect((await loadGroupMembers(db)).map((m) => m.id)).toEqual([ID_A]);
});

test('旧形式（ID なし）のリンクは名前で同じ人とみなす。ID 入りで送り直されたら置き換わる', async () => {
  const { db } = await openMigratedDb();
  await addGroupMember(db, code('たろう'), NOW);
  expect((await addGroupMember(db, codeWithId(ID_A, 'たろう'), NOW)).replaced).toBe(true);
  expect((await loadGroupMembers(db)).map((m) => m.id)).toEqual([ID_A]);
});

test('自分の ID：初めてのときに作って保存し、次からは同じものを返す', async () => {
  const { db } = await openMigratedDb();
  const random = jest.fn((n: number) => new Uint8Array(n).fill(0xab));
  expect(await loadOrCreateMyMemberId(db, random)).toBe('abababababababab');
  expect(await loadOrCreateMyMemberId(db, () => new Uint8Array(8))).toBe('abababababababab');
  expect(random).toHaveBeenCalledTimes(1);
  expect(await getSetting(db, 'group_member_id')).toBe('abababababababab');
});
