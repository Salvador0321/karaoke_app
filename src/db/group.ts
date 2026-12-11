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

/** リンクの中身を足す。同じ名前の人がいたら新しいほうに置き換える。足した人を返す（読めなければエラー） */
export async function addGroupMember(db: Db, code: string, now: Date): Promise<Member> {
  const member = decodeMember(code);
  const others = (await loadSaved(db)).filter((s) => {
    try {
      return decodeMember(s.code).name !== member.name;
    } catch {
      return false;
    }
  });
  await setSetting(db, 'group_members', JSON.stringify([...others, { code, addedAt: now.toISOString() }]));
  return member;
}

/** name の人を外す。name を省くと全員外す */
export async function removeGroupMembers(db: Db, name?: string): Promise<void> {
  if (name === undefined) return setSetting(db, 'group_members', null);
  const kept = (await loadSaved(db)).filter((s) => {
    try {
      return decodeMember(s.code).name !== name;
    } catch {
      return false;
    }
  });
  await setSetting(db, 'group_members', JSON.stringify(kept));
}
