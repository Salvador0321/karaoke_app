import { addGroupMember, loadGroupMembers, removeGroupMembers } from '@/db/group';
import { setSetting } from '@/db/history';
import { encodeMember } from '@/group/member';

import { openMigratedDb } from '../helpers/testDb';

const code = (name: string, sing: string[] = []) => encodeMember({ name, sing: new Set(sing), know: new Set(), artists: new Set() });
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
