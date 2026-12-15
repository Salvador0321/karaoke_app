import { decodeMember, type Member } from '@/group/member';

import { getSetting, setSetting } from './history';
import type { Db } from './types';

// グループのメンバー（リンクで届いた人）は app_settings に [{ code, addedAt }] の JSON で持つ。code はリンクの中身そのもの
interface Saved {
  code: string;
  addedAt: string;
}

async function loadSaved(db: Db): Promise<Saved[]> {
  try {
    const parsed: unknown = JSON.parse((await getSetting(db, 'group_members')) ?? '[]');
    return Array.isArray(parsed) ? (parsed as Saved[]).filter((s) => typeof s?.code === 'string') : [];
  } catch {
    return []; // 壊れていたら空にする（メンバーは送り直してもらえば戻る）
  }
}

/** 届いた人たち。読めなくなったものは飛ばす */
export async function loadGroupMembers(db: Db): Promise<Member[]> {
  const members: Member[] = [];
  for (const s of await loadSaved(db)) {
    try {
      members.push(decodeMember(s.code));
    } catch {
      // 読めないものは飛ばす
    }
  }
  return members;
}

function nameOf(code: string): string | null {
  try {
    return decodeMember(code).name;
  } catch {
    return null;
  }
}

/** 画面で自分を表す名前。メンバーには使えない */
export const ME = 'あなた';

/** リンクの中身を足す。同じ名前の人がいたら新しいほうに置き換える（replaced: true）。読めなければエラー */
export async function addGroupMember(db: Db, code: string, now: Date): Promise<{ member: Member; replaced: boolean }> {
  const member = decodeMember(code);
  if (member.name === ME) throw new Error(`「${ME}」という名前は使えません。名前を変えて送り直してもらってください`);
  const saved = (await loadSaved(db)).map((s) => ({
    ...s,
    name: nameOf(s.code),
  }));
  const replaced = saved.some((s) => s.name === member.name);
  const others = saved.filter((s) => s.name !== null && s.name !== member.name).map(({ code: c, addedAt }) => ({ code: c, addedAt }));
  await setSetting(db, 'group_members', JSON.stringify([...others, { code, addedAt: now.toISOString() }]));
  return { member, replaced };
}

/** name の人を外す。name を省くと全員外す */
export async function removeGroupMembers(db: Db, name?: string): Promise<void> {
  if (name === undefined) return setSetting(db, 'group_members', null);
  const kept = (await loadSaved(db)).filter((s) => {
    const n = nameOf(s.code);
    return n !== null && n !== name;
  });
  await setSetting(db, 'group_members', JSON.stringify(kept));
}
