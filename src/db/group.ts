import { decodeMember, type Member, MEMBER_ID_BYTES, memberIdFromBytes, sameMember } from '@/group/member';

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

/** 保存したリンクの中身から、同じ人かを比べるための ID と名前。読めなければ null */
function whoOf(code: string): Pick<Member, 'id' | 'name'> | null {
  try {
    const { id, name } = decodeMember(code);
    return { id, name };
  } catch {
    return null;
  }
}

/**
 * 自分のリンクに入れる ID。初めて使うときに randomBytes で作って保存し、あとはずっと同じものを使う。
 * randomBytes は画面から expo-crypto の getRandomBytes を渡す（テストでは決まった値を渡す）
 */
export async function loadOrCreateMyMemberId(db: Db, randomBytes: (count: number) => Uint8Array): Promise<string> {
  const saved = await getSetting(db, 'group_member_id');
  if (saved) return saved;
  const id = memberIdFromBytes(randomBytes(MEMBER_ID_BYTES));
  await setSetting(db, 'group_member_id', id);
  return id;
}

/** 画面で自分を表す名前。メンバーには使えない */
export const ME = 'あなた';

/**
 * リンクの中身を足す。同じ人がいたら新しいほうに置き換える（replaced: true）。読めなければエラー。
 * 同じ人かは ID で決め、旧形式（ID なし）のリンクが混じるときだけ名前で決める（sameMember）
 */
export async function addGroupMember(db: Db, code: string, now: Date): Promise<{ member: Member; replaced: boolean }> {
  const member = decodeMember(code);
  if (member.name === ME) throw new Error(`「${ME}」という名前は使えません。名前を変えて送り直してもらってください`);
  const saved = (await loadSaved(db)).map((s) => ({
    ...s,
    who: whoOf(s.code),
  }));
  const replaced = saved.some((s) => s.who !== null && sameMember(s.who, member));
  const others = saved.filter((s) => s.who !== null && !sameMember(s.who, member)).map(({ code: c, addedAt }) => ({ code: c, addedAt }));
  await setSetting(db, 'group_members', JSON.stringify([...others, { code, addedAt: now.toISOString() }]));
  return { member, replaced };
}

/** その人を外す（画面からはメンバーそのものを渡す。名前だけを渡すとその名前の人を全員外す）。省くと全員外す */
export async function removeGroupMembers(db: Db, member?: Pick<Member, 'id' | 'name'> | string): Promise<void> {
  if (member === undefined) return setSetting(db, 'group_members', null);
  const target = typeof member === 'string' ? { name: member } : member;
  const kept = (await loadSaved(db)).filter((s) => {
    const who = whoOf(s.code);
    return who !== null && !sameMember(who, target);
  });
  await setSetting(db, 'group_members', JSON.stringify(kept));
}
