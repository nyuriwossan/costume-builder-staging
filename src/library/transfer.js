/* JSON の書き出しと読み込み（純粋関数）。
 *
 * 形式
 *   costume-builder.library v1  保存品の束 { format, schemaVersion, app, exportedAt, scope, vocab, entries[] }
 *                               全件のバックアップ（ゴミ箱を含む）・選んだ分・1件のどれにも使う
 *   costume-builder.outfit v1   作業中の衣装セット1つ（裁断台の設計）
 *
 * 読み込みの約束
 *   - 形式・版・保存品ごとの形と参照関係を検査する。新しい版は取り込まない。
 *   - 不正な保存品は取り込まず、理由を示す（ほかの正しい保存品は選んで取り込める）。
 *   - 既存の保存品と同じIDは、利用者が「別の保存品として追加（既定）／置き換え／取り込まない」を選ぶ。無断で上書きしない。
 *   - 実際の書き込みは repo.writeBatch で一括確定する（途中で失敗しても何も残らない）。
 *   - 衣装プロンプト工房（旧工房）のデータは、変換せず「この版では取り込めない」と示す（Phase 3b は保留）。
 *   - 自由入力の文字列は値として扱うだけで、画面では textContent でしか使わない。 */
import { migrateEntry, validateEntry, newLibraryId, normalizeName, ENTRY_FORMAT } from './entry.js';
import { vocabularyIssues } from './reuse.js';
import { validateOutfit, FORMAT as OUTFIT_FORMAT, SCHEMA_VERSION as OUTFIT_VERSION, clone } from '../model/schema.js';
import { VOCAB_STAMP } from '../catalog/index.js';
import { APP_VERSION } from '../core/version.js';

export const LIBRARY_FORMAT = 'costume-builder.library';
export const LIBRARY_SCHEMA_VERSION = 1;
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
export const APP_NAME = '衣装設計工房';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const pad = (n) => String(n).padStart(2, '0');

/** 保存品の束を作る。scope: 'all'（全件のバックアップ）| 'selection' | 'one' */
export function buildLibraryExport(entries, { scope = 'all', now = new Date().toISOString() } = {}) {
  return { format: LIBRARY_FORMAT, schemaVersion: LIBRARY_SCHEMA_VERSION, app: APP_NAME, appVersion: APP_VERSION, exportedAt: now, scope, vocab: { ...VOCAB_STAMP }, entries: clone(entries) };
}
/** 衣装セット1つの書き出し（そのままの形） */
export const buildOutfitExport = (outfit) => clone(outfit);
/** ファイル名（記号は使わない） */
export function exportFileName(kind, date = new Date()) {
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `costume-builder-${kind}-${stamp}.json`;
}

/** 旧工房（衣装プロンプト工房）の書き出しか。変換はしない */
export function looksLikeLegacy(obj) {
  if (!isObj(obj)) return false;
  if (obj.type === 'cpw-outfit' || obj.type === 'cpw-library') return true;
  if (obj.format !== undefined) return false;
  const v = obj.version ?? obj.schemaVersion;
  const legacyVersion = typeof v === 'string' && /^0\.\d+$/.test(v);
  // 包みのない旧衣装：version '0.x'、または旧工房に特有の項目（garment がオブジェクト＋concept/silhouette/materials）
  return (legacyVersion && ('garment' in obj || 'outfit' in obj || 'outfits' in obj || 'parts' in obj))
    || (isObj(obj.garment) && ('concept' in obj || 'silhouette' in obj || 'materials' in obj));
}

/**
 * 読み込んだ文字列を判定する。
 * @returns {{type:'library', exportedAt, scope, items:{entry, warnings}[], invalid:{index, id, name, errors}[]}
 *   | {type:'outfit', outfit} | {type:'legacy'|'newer'|'invalid', messageJa, errors?}}
 */
export function parseImportText(text) {
  if (typeof text !== 'string' || !text.trim()) return { type: 'invalid', messageJa: '内容が空です。' };
  if (text.length > MAX_IMPORT_BYTES) return { type: 'invalid', messageJa: 'ファイルが大きすぎます（20MBまで）。' };
  let obj;
  try { obj = JSON.parse(text.replace(/^﻿/, '')); } catch { return { type: 'invalid', messageJa: 'JSONとして読み取れませんでした。ファイルが壊れていないか、貼り付けた内容が途中で切れていないかを確認してください。' }; }
  if (looksLikeLegacy(obj)) return { type: 'legacy', messageJa: '衣装プロンプト工房のデータは、この版の衣装設計工房では取り込めません。既存のライブラリと設計は変わっていません。' };
  if (!isObj(obj)) return { type: 'invalid', messageJa: '衣装設計工房のデータではありません。' };

  if (obj.format === OUTFIT_FORMAT) {
    if (typeof obj.schemaVersion === 'number' && obj.schemaVersion > OUTFIT_VERSION) return { type: 'newer', messageJa: `この工房より新しい版（${obj.schemaVersion}）の衣装セットです。工房を更新してから読み込んでください。` };
    const v = validateOutfit(obj);
    if (!v.ok) return { type: 'invalid', messageJa: '衣装セットの形が正しくないため、読み込めません。', errors: v.errors.slice(0, 10) };
    return { type: 'outfit', outfit: obj };
  }
  if (obj.format === ENTRY_FORMAT) obj = buildLibraryExport([obj], { scope: 'one', now: obj.updatedAt }); // 保存品1件だけのJSONも受け付ける
  if (obj.format !== LIBRARY_FORMAT) return { type: 'invalid', messageJa: '衣装設計工房のライブラリ・衣装セットの形式ではありません。' };
  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion < 1) return { type: 'invalid', messageJa: 'ライブラリの版が不正です。' };
  if (obj.schemaVersion > LIBRARY_SCHEMA_VERSION) return { type: 'newer', messageJa: `この工房より新しい版（${obj.schemaVersion}）のライブラリです。工房を更新してから読み込んでください。` };
  if (!Array.isArray(obj.entries)) return { type: 'invalid', messageJa: '保存品の一覧がありません。' };

  const items = [], invalid = [];
  const seen = new Set();
  obj.entries.forEach((raw, index) => {
    const id = isObj(raw) && typeof raw.id === 'string' ? raw.id : null;
    const name = isObj(raw) && typeof raw.name === 'string' ? raw.name.slice(0, 80) : '';
    const m = migrateEntry(raw);
    if (!m.ok) { invalid.push({ index, id, name, errors: m.errors }); return; }
    const v = validateEntry(m.entry);
    if (!v.ok) { invalid.push({ index, id, name, errors: v.errors.slice(0, 5) }); return; }
    if (seen.has(m.entry.id)) { invalid.push({ index, id, name, errors: ['同じIDの保存品がファイルの中で重複しています'] }); return; }
    seen.add(m.entry.id);
    let warnings = [];
    try { warnings = vocabularyIssues(m.entry, 'payload'); } catch { warnings = []; }
    items.push({ entry: m.entry, warnings, migrated: m.migrated });
  });
  return { type: 'library', exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : null, scope: obj.scope || null, items, invalid };
}

/** 取り込みの計画：既存の保存品と照らし、行ごとの既定の選択を付ける */
export function planImport(parsed, existing) {
  const byId = new Map(existing.map((e) => [e.id, e]));
  const rows = parsed.items.map(({ entry, warnings }) => {
    const cur = byId.get(entry.id);
    return { id: entry.id, kind: entry.kind, name: entry.name, trashed: entry.trashedAt !== null, warnings,
      status: cur ? 'conflict' : 'new', existingName: cur ? cur.name : null, existingTrashed: cur ? cur.trashedAt !== null : false,
      choice: cur ? 'copy' : 'add' };
  });
  const byKind = {};
  for (const r of rows) byKind[r.kind] = (byKind[r.kind] || 0) + 1;
  return { rows, byKind, conflicts: rows.filter((r) => r.status === 'conflict').length, invalid: parsed.invalid.length, trashed: rows.filter((r) => r.trashed).length };
}

/** 選択に従って一括書き込みの内容を作る。choice: 'add'（新規）| 'copy'（別の保存品として追加）| 'replace' | 'skip' */
export function buildImportOps(parsed, rows, { now = new Date().toISOString() } = {}) {
  const entryById = new Map(parsed.items.map((x) => [x.entry.id, x.entry]));
  const add = [], put = [];
  let skipped = 0;
  for (const r of rows) {
    const e = entryById.get(r.id);
    if (!e || r.choice === 'skip') { skipped++; continue; }
    if (r.choice === 'add' && r.status === 'new') add.push(clone(e));
    else if (r.choice === 'replace' && r.status === 'conflict') put.push(clone(e));
    else if (r.choice === 'copy') add.push({ ...clone(e), id: newLibraryId(), name: normalizeName(e.name + '（取り込み）'), createdAt: now, updatedAt: now, useCount: 0, usedAt: undefined });
    else { skipped++; continue; }
  }
  for (const e of add) if (e.usedAt === undefined) delete e.usedAt;
  return { add, put, skipped };
}
