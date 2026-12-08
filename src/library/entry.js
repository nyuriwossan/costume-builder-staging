/* ライブラリの保存品（costume-builder.library-entry v1）の形・作成・検査・版の移行。
 *
 * LibraryEntry
 *   format, schemaVersion  保存品ごとに持つ（JSONで1件ずつ書き出しても版が分かるように）
 *   id            'lib_…'（保存品のID。中身のインスタンスID g_/p_/d_/a_/l_/pair_ とは別系統）
 *   kind          'outfit' | 'garment' | 'part' | 'accessory' | 'palette'
 *   name          利用者が付けた名前（空にしない）
 *   tags[]        分類（自由なタグ。正規化済み・重複なし）
 *   note?         メモ
 *   createdAt, updatedAt, usedAt?, useCount
 *   trashedAt     ゴミ箱へ移した日時。null＝通常（ゴミ箱の中身も同じストアに置き、バックアップの対象に含める）
 *   vocab         { cbVocab, legacySha }  保存時の語彙の版
 *   meta          検索・絞り込み・適合判定のための写し（種類ごと。下の META_RULES）
 *   payload       連動を維持した形（保存時の写し）
 *   resolved      保存時に解決した色・素材で固定した形。payload と同じ形・同じインスタンスIDで、連動（inherit）を含まない。
 *                 配色セットは継承がないので null
 *   reuseForm     再利用するときの既定 'payload'（連動版）| 'resolved'（固定版）
 *   swatches[]    一覧に出す色見本（最大5。表示専用）
 *   searchText    検索用の文字列（保存時に作る）
 *   ext           将来の拡張
 *
 * payload の形（resolved も同じ）
 *   outfit     衣装セット全体（costume-builder.outfit）
 *   garment    { garment, accessories[] }  accessories は保存時に同梱を選んだ付属小物（attachedTo＝その衣装）
 *   part       { parts[] }  1つ、または左右別の組（同じ pairId・同じ部位・left と right）の2つ
 *   accessory  { accessory }  取り付け先（attachedTo）と位置（location）は持たない（前の位置は meta.prevLocation）
 *   palette    { palette: { primary, secondary, accent, metal, gem } }
 *
 * この検査は、保存の窓口が書き込む前と、JSONを取り込む前の両方で通す関門。
 * 自由入力の文字列は値として持つだけで、画面では textContent でしか使わない。 */
import { FORMAT as OUTFIT_FORMAT, PALETTE_ROLES, validateOutfit, createShapeChecker, clone } from '../model/schema.js';
import { newId } from '../core/ids.js';
import { VOCAB_STAMP } from '../catalog/index.js';

export const ENTRY_FORMAT = 'costume-builder.library-entry';
export const ENTRY_SCHEMA_VERSION = 1;
export const KINDS = Object.freeze(['outfit', 'garment', 'part', 'accessory', 'palette']);
export const KIND_LABELS = Object.freeze({ outfit: '衣装セット', garment: '単品衣装', part: '部位', accessory: '小物', palette: '配色セット' });
export const REUSE_FORMS = Object.freeze(['payload', 'resolved']);
export const LIMITS = Object.freeze({
  name: 80, note: 2000, tag: 30, tags: 20, swatches: 5,
  searchText: 20000, string: 20000, depth: 40, entryBytes: 1000000
});

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const HEX = /^#[0-9A-F]{6}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/;
const ENTRY_ID = /^lib_[0-9a-z]{4,40}$/;
const INSTANCE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const COLOR_KEYS = ['color', 'subColor', 'color2'];

export const newLibraryId = () => newId('lib');

/* ---------- 正規化（自由入力） ---------- */
const squash = (s) => String(s).normalize('NFC').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
/** 名前：制御文字を空白にし、前後の空白を除く。長すぎる分は切る（空なら空のまま返し、検査で拒否する） */
export const normalizeName = (s) => squash(s ?? '').slice(0, LIMITS.name);
/** メモ：改行は残し、ほかの制御文字だけ除く */
export const normalizeNote = (s) => String(s ?? '').normalize('NFC').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, LIMITS.note);
/** タグ：空白をまとめ、先頭の # を外し、空と重複を除く。順序は最初に現れた順 */
export function normalizeTags(tags) {
  const out = [];
  for (const t of Array.isArray(tags) ? tags : []) {
    const v = squash(t ?? '').replace(/^#+/, '').trim().slice(0, LIMITS.tag);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= LIMITS.tags) break;
  }
  return out;
}

/** 保存品1件の容量（UTF-8 のバイト数）。衣装設計工房自身のデータ量の計算に使う */
export function entryBytes(entry) {
  const s = JSON.stringify(entry);
  return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : unescape(encodeURIComponent(s)).length;
}

/** 保存品の殻を作る。中身（payload/resolved/meta/swatches/searchText）の生成は保存処理（3a-2）の役目。
 *  ここでは名前・タグ・メモの正規化と、版・日時・語彙の版の記録だけを行う。 */
export function createEntry(fields, now = new Date().toISOString()) {
  const kind = fields.kind;
  const note = normalizeNote(fields.note);
  return {
    format: ENTRY_FORMAT, schemaVersion: ENTRY_SCHEMA_VERSION,
    id: fields.id || newLibraryId(), kind,
    name: normalizeName(fields.name),
    tags: normalizeTags(fields.tags),
    ...(note ? { note } : {}),
    createdAt: now, updatedAt: now, useCount: 0, trashedAt: null,
    vocab: { ...VOCAB_STAMP },
    meta: clone(fields.meta || {}),
    payload: clone(fields.payload),
    resolved: kind === 'palette' ? null : clone(fields.resolved),
    reuseForm: kind === 'palette' ? 'payload' : (fields.reuseForm || 'payload'),
    swatches: clone(fields.swatches || []),
    searchText: String(fields.searchText || ''),
    ext: clone(fields.ext || {})
  };
}

/* ---------- 版の移行 ---------- */
/** 版ごとの移行関数。MIGRATIONS[n] は版 n のデータを版 n+1 へ上げる。v1 が最初の版なので、今は空 */
export const MIGRATIONS = Object.freeze({});
/** 読み込んだ保存品を今の版へ上げる。新しい版・形式違いは拒否する（推測で読まない）。
 *  @returns {{ok:true, entry, migrated:boolean} | {ok:false, errors:string[]}} */
export function migrateEntry(raw) {
  if (!isObj(raw)) return { ok: false, errors: ['保存品のデータではありません'] };
  if (raw.format !== ENTRY_FORMAT) return { ok: false, errors: ['形式が衣装設計工房の保存品ではありません'] };
  const v = raw.schemaVersion;
  if (!Number.isInteger(v) || v < 1) return { ok: false, errors: ['版が不正です: ' + v] };
  if (v > ENTRY_SCHEMA_VERSION) return { ok: false, errors: [`この工房より新しい版（${v}）の保存品です。工房を更新してから読み込んでください`] };
  let e = clone(raw);
  for (let n = v; n < ENTRY_SCHEMA_VERSION; n++) {
    const step = MIGRATIONS[n];
    if (!step) return { ok: false, errors: [`版 ${n} からの移行手順がありません`] };
    e = step(e);
    e.schemaVersion = n + 1;
  }
  return { ok: true, entry: e, migrated: v !== ENTRY_SCHEMA_VERSION };
}

/* ---------- 検査 ---------- */
/** JSONとして安全な値か（危険なキー・深すぎる入れ子・長すぎる文字列・非有限数・JSONにない型を拒否） */
function scanValue(v, path, depth, errors) {
  if (errors.length > 50) return;
  if (depth > LIMITS.depth) { errors.push('入れ子が深すぎます: ' + path); return; }
  if (v === null || typeof v === 'boolean') return;
  if (typeof v === 'string') { if (v.length > LIMITS.string) errors.push('文字列が長すぎます: ' + path); return; }
  if (typeof v === 'number') { if (!Number.isFinite(v)) errors.push('数値が不正です: ' + path); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => scanValue(x, `${path}[${i}]`, depth + 1, errors)); return; }
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) { errors.push('JSONで表せない値です: ' + path); return; }
    for (const k of Object.keys(v)) {
      if (FORBIDDEN_KEYS.has(k)) { errors.push('使えないキーです: ' + path + '.' + k); continue; }
      scanValue(v[k], path + '.' + k, depth + 1, errors);
    }
    return;
  }
  errors.push('JSONで表せない値です: ' + path);
}

/** 色の参照（ColorRef）。固定版（allowInherit=false）では連動を許さない */
function checkColorRef(c, where, errors, allowInherit) {
  if (c === undefined || c === null) return;
  if (!isObj(c)) { errors.push(where + 'の色の形式が不正です'); return; }
  if (c.mode === 'custom') {
    if (c.colorId !== undefined && typeof c.colorId !== 'string') errors.push(where + 'の色IDが不正です');
    if (c.hex !== undefined && !HEX.test(c.hex)) errors.push(where + 'のHEXの形式が不正です: ' + c.hex);
    return;
  }
  if (c.mode === 'inherit') {
    if (!allowInherit) { errors.push(where + 'の色に連動が残っています（固定版）'); return; }
    if (!['set', 'garment', 'host'].includes(c.scope)) errors.push(where + 'の色の連動先が不正です: ' + c.scope);
    if (c.scope === 'set' && !PALETTE_ROLES.includes(c.role)) errors.push(where + 'の配色の役割が不正です: ' + c.role);
    if (c.scope === 'garment' && !['main', 'sub'].includes(c.role)) errors.push(where + 'の衣装の色の役割が不正です: ' + c.role);
    if (c.scope === 'host' && ![undefined, 'color', 'color2'].includes(c.role)) errors.push(where + 'の取り付け先の色の役割が不正です: ' + c.role);
    return;
  }
  errors.push(where + 'の色の指定方法が不正です: ' + c.mode);
}
function checkMaterialRef(m, where, errors, allowInherit) {
  if (m === undefined || m === null) return;
  if (!isObj(m)) { errors.push(where + 'の素材の形式が不正です'); return; }
  if (m.mode === 'custom') { if (typeof m.materialId !== 'string' || !m.materialId) errors.push(where + 'の素材IDがありません'); return; }
  if (m.mode === 'inherit') {
    if (!allowInherit) { errors.push(where + 'の素材に連動が残っています（固定版）'); return; }
    if (![undefined, 'host'].includes(m.scope)) errors.push(where + 'の素材の連動先が不正です: ' + m.scope);
    return;
  }
  errors.push(where + 'の素材の指定方法が不正です: ' + m.mode);
}
function checkRefs(inst, where, errors, allowInherit) {
  for (const k of COLOR_KEYS) checkColorRef(inst[k], where, errors, allowInherit);
  checkMaterialRef(inst.material, where, errors, allowInherit);
}
function checkDecorations(list, where, errors, allowInherit) {
  for (const d of Array.isArray(list) ? list : []) if (isObj(d)) checkRefs(d, where + 'の装飾', errors, allowInherit);
}
function checkPartRefs(p, errors, allowInherit) {
  if (!isObj(p)) return;
  checkRefs(p, '部位', errors, allowInherit);
  checkDecorations(p.decorations, '部位', errors, allowInherit);
}
function checkGarmentRefs(g, errors, allowInherit) {
  if (!isObj(g)) return;
  checkRefs(g, '衣装', errors, allowInherit);
  checkDecorations(g.decorations, '衣装', errors, allowInherit);
  for (const p of [...(Array.isArray(g.parts) ? g.parts : []), ...(Array.isArray(g.dormant) ? g.dormant : [])]) checkPartRefs(p, errors, allowInherit);
}
function checkAccessoryRefs(a, errors, allowInherit) {
  if (!isObj(a)) return;
  checkRefs(a, '小物', errors, allowInherit);
  checkDecorations(a.decorations, '小物', errors, allowInherit);
}
/** 左右別の組：同じ pairId を持つのは、同じ衣装の中の同じ部位の left と right の2つまで */
function checkPairs(parts, errors) {
  const byPair = new Map();
  for (const p of parts) if (isObj(p) && p.pairId !== undefined) {
    if (typeof p.pairId !== 'string' || !INSTANCE_ID.test(p.pairId)) { errors.push('左右の組のIDが不正です'); continue; }
    if (!byPair.has(p.pairId)) byPair.set(p.pairId, []);
    byPair.get(p.pairId).push(p);
  }
  for (const [id, list] of byPair) {
    const sides = list.map((p) => p.side).sort().join(',');
    if (list.length > 2 || (list.length === 2 && (sides !== 'left,right' || list[0].type !== list[1].type)) || list.some((p) => p.side === 'both')) {
      errors.push('左右の組の構成が不正です: ' + id);
    }
  }
}
/** 中身のインスタンスIDを集める（形が検査済みの前提） */
function collectIds(kind, body) {
  const ids = [];
  const deco = (list) => { for (const d of list || []) ids.push('d:' + d.iid); };
  const part = (p) => { ids.push('p:' + p.iid); deco(p.decorations); };
  const garment = (g) => { ids.push('g:' + g.iid); deco(g.decorations); (g.parts || []).forEach(part); (g.dormant || []).forEach(part); };
  const acc = (a) => { ids.push('a:' + a.iid); deco(a.decorations); };
  if (kind === 'outfit') { body.garments.forEach(garment); (body.accessories || []).forEach(acc); (body.layering || []).forEach((r) => ids.push('l:' + r.iid)); }
  if (kind === 'garment') { garment(body.garment); body.accessories.forEach(acc); }
  if (kind === 'part') body.parts.forEach(part);
  if (kind === 'accessory') acc(body.accessory);
  return ids.sort();
}

/** 中身（payload または resolved）の検査 */
function checkBody(kind, body, label, allowInherit) {
  const errors = [];
  const err = (m) => errors.push(label + '：' + m);
  if (!isObj(body)) { err('中身がありません'); return errors; }
  const c = createShapeChecker();
  const idOk = (id) => typeof id === 'string' && INSTANCE_ID.test(id);
  if (kind === 'outfit') {
    const v = validateOutfit(body);
    if (!v.ok) { v.errors.forEach(err); return errors; }
    body.garments.forEach(c.garment); (body.accessories || []).forEach(c.accessory); // IDの文字種の検査用に集める
    const gIds = new Set(body.garments.map((g) => g.iid));
    const lIds = new Set();
    for (const r of body.layering || []) {
      if (!idOk(r.iid) || lIds.has(r.iid)) err('重ね着の関係のIDが不正です');
      lIds.add(r.iid);
      if (!gIds.has(r.over) || !gIds.has(r.under) || r.over === r.under) err('重ね着の関係が存在しない衣装を指しています');
    }
    for (const a of body.accessories || []) if (a.attachedTo !== undefined && !gIds.has(a.attachedTo)) err('小物の取り付け先が存在しない衣装を指しています');
    for (const g of body.garments) { checkPairs([...g.parts, ...g.dormant], errors); checkGarmentRefs(g, errors, allowInherit); }
    for (const a of body.accessories || []) checkAccessoryRefs(a, errors, allowInherit);
  } else if (kind === 'garment') {
    if (!isObj(body.garment)) { err('衣装がありません'); return errors; }
    if (!Array.isArray(body.accessories)) { err('付属小物の一覧が配列ではありません'); return errors; }
    c.garment(body.garment);
    if (typeof body.garment.catalogId !== 'string') err('衣装の種類がありません');
    for (const a of body.accessories) {
      c.accessory(a);
      if (isObj(a) && a.attachedTo !== body.garment.iid) err('付属小物の取り付け先が、保存した衣装ではありません');
    }
    if (isObj(body.garment) && Array.isArray(body.garment.parts) && Array.isArray(body.garment.dormant)) checkPairs([...body.garment.parts, ...body.garment.dormant], errors);
    checkGarmentRefs(body.garment, errors, allowInherit);
    for (const a of body.accessories) checkAccessoryRefs(a, errors, allowInherit);
  } else if (kind === 'part') {
    if (!Array.isArray(body.parts) || body.parts.length < 1 || body.parts.length > 2) { err('部位は1つ、または左右の組の2つです'); return errors; }
    body.parts.forEach((p) => { c.part(p); if (isObj(p) && typeof p.type !== 'string') err('部位の種類がありません'); });
    if (body.parts.length === 2) {
      const [a, b] = body.parts;
      if (!a.pairId || a.pairId !== b.pairId) err('2つの部位は左右の組でなければなりません');
      checkPairs(body.parts, errors);
    } else if (isObj(body.parts[0]) && body.parts[0].pairId !== undefined) err('片側だけの部位に左右の組のIDが残っています');
    body.parts.forEach((p) => checkPartRefs(p, errors, allowInherit));
  } else if (kind === 'accessory') {
    if (!isObj(body.accessory)) { err('小物がありません'); return errors; }
    c.accessory(body.accessory);
    if (body.accessory.attachedTo !== undefined || body.accessory.location !== undefined) err('小物の保存品は取り付け先・位置を持ちません');
    checkAccessoryRefs(body.accessory, errors, allowInherit);
  } else if (kind === 'palette') {
    if (!isObj(body.palette)) { err('配色がありません'); return errors; }
    for (const k of Object.keys(body.palette)) if (!PALETTE_ROLES.includes(k)) err('配色の役割が不正です: ' + k);
    for (const role of PALETTE_ROLES) {
      const v = body.palette[role];
      if (v === undefined || v === null) continue;
      if (!isObj(v)) { err('配色の値が不正です: ' + role); continue; }
      if (v.colorId !== undefined && typeof v.colorId !== 'string') err('配色の色IDが不正です: ' + role);
      if (v.hex !== undefined && !HEX.test(v.hex)) err('HEXの形式が不正です: ' + v.hex);
    }
  }
  c.errors.forEach(err);
  for (const id of c.ids) if (!INSTANCE_ID.test(id)) err('IDに使えない文字があります: ' + id);
  return errors;
}

const META_RULES = {
  outfit: (m) => Number.isInteger(m.garmentCount) && Number.isInteger(m.accessoryCount),
  garment: (m) => typeof m.catalogId === 'string' && m.catalogId !== '',
  part: (m) => typeof m.partType === 'string' && ['both', 'single', 'pair'].includes(m.sideMode),
  accessory: (m) => typeof m.category === 'string' && m.category !== '',
  palette: () => true
};

/** 保存品1件を検査する（今の版であること）。
 *  @returns {{ok:boolean, errors:string[]}} */
export function validateEntry(e) {
  const errors = [];
  if (!isObj(e)) return { ok: false, errors: ['保存品のデータではありません'] };
  scanValue(e, 'entry', 0, errors);
  if (errors.length) return { ok: false, errors };
  if (e.format !== ENTRY_FORMAT) errors.push('形式が衣装設計工房の保存品ではありません');
  if (e.schemaVersion !== ENTRY_SCHEMA_VERSION) errors.push('対応していない版です: ' + e.schemaVersion);
  if (typeof e.id !== 'string' || !ENTRY_ID.test(e.id)) errors.push('保存品のIDが不正です');
  if (!KINDS.includes(e.kind)) { errors.push('保存品の種類が不正です: ' + e.kind); return { ok: false, errors }; }
  if (typeof e.name !== 'string' || !e.name || e.name !== normalizeName(e.name)) errors.push('名前が空か、使えない文字を含みます');
  if (!Array.isArray(e.tags) || JSON.stringify(e.tags) !== JSON.stringify(normalizeTags(e.tags))) errors.push('タグの形式が不正です');
  if (e.note !== undefined && (typeof e.note !== 'string' || e.note.length > LIMITS.note)) errors.push('メモの形式が不正です');
  for (const k of ['createdAt', 'updatedAt']) if (typeof e[k] !== 'string' || !ISO.test(e[k])) errors.push('日時の形式が不正です: ' + k);
  if (e.usedAt !== undefined && (typeof e.usedAt !== 'string' || !ISO.test(e.usedAt))) errors.push('日時の形式が不正です: usedAt');
  if (e.trashedAt !== null && (typeof e.trashedAt !== 'string' || !ISO.test(e.trashedAt))) errors.push('日時の形式が不正です: trashedAt');
  if (!Number.isInteger(e.useCount) || e.useCount < 0) errors.push('使用回数が不正です');
  if (!isObj(e.vocab) || !Number.isInteger(e.vocab.cbVocab) || typeof e.vocab.legacySha !== 'string') errors.push('語彙の版がありません');
  if (!isObj(e.meta) || !META_RULES[e.kind](e.meta)) errors.push('一覧用の情報（meta）が不正です');
  if (!REUSE_FORMS.includes(e.reuseForm) || (e.kind === 'palette' && e.reuseForm !== 'payload')) errors.push('再利用の既定が不正です: ' + e.reuseForm);
  if (!Array.isArray(e.swatches) || e.swatches.length > LIMITS.swatches
    || e.swatches.some((s) => !isObj(s) || (s.hex !== undefined && !HEX.test(s.hex)) || (s.colorId !== undefined && typeof s.colorId !== 'string'))) errors.push('色見本の形式が不正です');
  if (typeof e.searchText !== 'string' || e.searchText.length > LIMITS.searchText) errors.push('検索用の文字列が不正です');
  if (e.ext !== undefined && !isObj(e.ext)) errors.push('拡張領域の形式が不正です');
  if (errors.length) return { ok: false, errors };

  errors.push(...checkBody(e.kind, e.payload, '連動版', true));
  if (e.kind === 'palette') {
    if (e.resolved !== null) errors.push('配色セットに固定版は不要です');
  } else {
    errors.push(...checkBody(e.kind, e.resolved, '固定版', false));
    if (!errors.length && JSON.stringify(collectIds(e.kind, e.payload)) !== JSON.stringify(collectIds(e.kind, e.resolved))) {
      errors.push('連動版と固定版の構成（インスタンスID）が一致しません');
    }
  }
  if (e.kind === 'outfit' && isObj(e.payload) && e.payload.format !== OUTFIT_FORMAT) errors.push('衣装セットの形式が不正です');
  if (!errors.length && entryBytes(e) > LIMITS.entryBytes) errors.push('保存品が大きすぎます（1件あたり約1MBまで）');
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}
