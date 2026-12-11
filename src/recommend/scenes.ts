import type { Track } from '@/types/catalog';

import type { CatalogIndex } from './score';
import { SCENE } from './weights';

/** 場面の一覧。label は画面のボタン、reason は理由文 */
export const SCENES = [
  { id: 'friends', label: '友達と', reason: '誰とでも盛り上がる定番' },
  { id: 'work', label: '職場・年上と', reason: '年上にも通じる定番' },
  { id: 'hype', label: '盛り上げたい', reason: 'ノリのいい曲' },
  { id: 'solo', label: '一人で', reason: '好きな曲をじっくり' },
] as const; // as const で中身を変えられない定数にし、id を 'friends' | 'work' | ... の型として使えるようにする

// SCENES の id だけを集めた型（'friends' | 'work' | 'hype' | 'solo'）
export type SceneId = (typeof SCENES)[number]['id'];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 発売から何年たったか → 0〜1（SCENE.oldFrom 年で 0、oldFull 年で 1）。年が分からなければ 0 */
export function oldness(releaseYear: number | null, now: Date): number {
  if (releaseYear === null) return 0;
  const age = now.getFullYear() - releaseYear;
  return clamp01((age - SCENE.oldFrom) / (SCENE.oldFull - SCENE.oldFrom));
}

/**
 * その曲がその場面にどれだけ合うか（0〜1）。カタログに場面のデータがないので、今ある値から決める
 * - 友達と：認知度
 * - 職場・年上と：認知度 × 古さ
 * - 盛り上げたい：ノリのいいジャンル（ロックなど）の度合い × 知られているほど上
 * - 一人で：好みの一致（知られているかは問わない）
 */
export function sceneFit(
  scene: SceneId,
  index: CatalogIndex,
  track: Track,
  values: { recognition: number; taste: number },
  now: Date,
): number {
  switch (scene) {
    case 'friends':
      return values.recognition;
    case 'work':
      return values.recognition * oldness(track.release_year, now);
    case 'hype': {
      const tags = index.tagsByTrack.get(track.id) ?? new Map<string, number>();
      const lively = Math.max(
        0,
        ...[...tags].map(([id, w]) => (SCENE.hypeGenres.includes(index.tagsById.get(id)?.name ?? '') ? w : 0)),
      );
      return lively * (0.5 + 0.5 * values.recognition);
    }
    case 'solo':
      return values.taste;
  }
}
