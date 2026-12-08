/* 衣装セットのデータ構造（costume-builder.outfit v1）。
 *
 * Outfit
 *   palette      … セット共通配色 { primary, secondary, accent, metal, gem }。各値は { colorId?, hex? } または null
 *   garments[]   … 配列の順序＝一覧の表示順。重ね着の関係はここから推測しない
 *   layering[]   … ユーザーが確定した重ね着関係 { iid, over, under }（衣装インスタンスID）。
 *                  同じ層どうしの重ね着も表せるよう、層ではなく関係として持つ
 *   accessories[] … 小物（Phase 2）
 *   output       … 出力形式・HEX表示の記憶
 *   ext          … 将来の拡張（着こなし・状態加工・特殊パーツ等）の置き場
 * Garment
 *   catalogId, layer（ユーザーが確定した層。null＝未確定。カタログ由来の初期値は保存せず参照時に引く）,
 *   color, subColor（ColorRef）, material（MaterialRef）, patterns[], fit, length,
 *   parts[], decorations[], dormant[]（ベース変更で適用外になり休止中のパーツ）, ext
 * Part
 *   type（部位タイプID）, side（both / left / right）, pairId（左右別の相方と共有）,
 *   values { 軸キー: 値ID | 値ID[] }, color, material, patterns[], decorations[], ext
 * Decoration
 *   catalogId, location, arrangement, quantity, size, color, material
 * Accessory
 *   category（小物の種類）, side, attachedTo?, location?, values, color, color2, material, patterns[], decorations[], ext
 * ColorRef     … undefined（指定なし） | { mode:'inherit', scope:'set'|'garment'|'host', role } | { mode:'custom', colorId?, hex? }
 *                host＝装飾の取り付け先（パーツ・小物）。role は 'color' か 'color2'
 * MaterialRef  … undefined（指定なし） | { mode:'inherit' }（所属衣装の素材） | { mode:'inherit', scope:'host' }（取り付け先の素材）
 *                | { mode:'custom', materialId }
 * ext.keptWarnings … 「このまま維持」を選んだ警告。発生条件の指紋（fp）ごとに保存する
 *
 * 未設定は「キーが無い／null」で表し、既定値で埋めない。 */
import { newId } from '../core/ids.js';

export const FORMAT = 'costume-builder.outfit';
export const SCHEMA_VERSION = 1;
export const PALETTE_ROLES = ['primary', 'secondary', 'accent', 'metal', 'gem'];
export const GARMENT_COLOR_ROLES = ['main', 'sub'];
export const SIDES = ['both', 'left', 'right'];

export function createOutfit(now = new Date().toISOString()) {
  return {
    format: FORMAT, schemaVersion: SCHEMA_VERSION, id: newId('o'), name: '', createdAt: now, updatedAt: now,
    palette: { primary: null, secondary: null, accent: null, metal: null, gem: null },
    garments: [], layering: [], accessories: [], output: { format: 'detailed', colorDisplay: 'name' }, ext: {}
  };
}
export function createGarment(catalogId) {
  return { iid: newId('g'), catalogId, layer: null, patterns: [], parts: [], decorations: [], dormant: [], ext: {} };
}
export function createPart(type, side = 'both') {
  return { iid: newId('p'), type, side, values: {}, patterns: [], decorations: [], ext: {} };
}
/** 小物。category は小物の種類（cb_acc_*）。values は種類ごとの軸。
 *  side：pair の小物は 'both'|'left'|'right'、single の小物は null|'left'|'right'。
 *  attachedTo：取り付け先の衣装インスタンスID（任意）。location：取り付け先での位置（任意） */
export function createAccessory(category, side = null) {
  return { iid: newId('a'), category, side, values: {}, patterns: [], decorations: [], ext: {} };
}
export function createDecoration(catalogId = null) {
  return { iid: newId('d'), catalogId };
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const HEX = /^#[0-9A-F]{6}$/;

/** 形の検査の部品。衣装セット全体の検査と、ライブラリの保存品（衣装1着・部位・小物だけの中身）の検査で共有する。
 *  errors に日本語の理由を積み、同じ検査器の中でインスタンスIDの重複を見張る。 */
export function createShapeChecker() {
  const errors = [];
  const ids = new Set();
  const seen = (id, label) => { if (typeof id !== 'string' || !id) errors.push(label + 'のIDがありません'); else if (ids.has(id)) errors.push('IDが重複しています: ' + id); else ids.add(id); };
  const part = (p) => {
    if (!isObj(p) || !isObj(p.values)) { errors.push('パーツの形式が不正です'); return; }
    seen(p.iid, 'パーツ');
    if (!SIDES.includes(p.side)) errors.push('左右の値が不正です: ' + p.side);
    for (const d of p.decorations || []) seen(d && d.iid, '装飾');
  };
  const garment = (g) => {
    if (!isObj(g)) { errors.push('衣装の形式が不正です'); return; }
    seen(g.iid, '衣装');
    for (const key of ['parts', 'decorations', 'dormant']) if (!Array.isArray(g[key])) errors.push('衣装の ' + key + ' が配列ではありません');
    for (const p of [...(g.parts || []), ...(g.dormant || [])]) part(p);
    for (const d of g.decorations || []) seen(d && d.iid, '装飾');
  };
  const accessory = (a) => {
    if (!isObj(a) || !isObj(a.values) || typeof a.category !== 'string') { errors.push('小物の形式が不正です'); return; }
    seen(a.iid, '小物');
    if (![null, undefined, 'both', 'left', 'right'].includes(a.side)) errors.push('小物の左右の値が不正です: ' + a.side);
    for (const d of a.decorations || []) seen(d && d.iid, '装飾');
  };
  const paletteColor = (c) => { if (c && c.hex !== undefined && !HEX.test(c.hex)) errors.push('HEXの形式が不正です: ' + c.hex); };
  return { errors, ids, part, garment, accessory, paletteColor };
}

/** 読み込んだデータの形を検査する。壊れた入力で現在の設計を置き換えないための関門。 */
export function validateOutfit(raw) {
  if (!isObj(raw)) return { ok: false, errors: ['衣装セットのデータではありません'] };
  const c = createShapeChecker();
  const { errors } = c;
  if (raw.format !== FORMAT) errors.push('形式が衣装設計工房のものではありません');
  if (raw.schemaVersion !== SCHEMA_VERSION) errors.push('対応していない版です: ' + raw.schemaVersion);
  if (typeof raw.id !== 'string') errors.push('IDがありません');
  if (!Array.isArray(raw.garments)) errors.push('衣装の一覧がありません');
  if (!isObj(raw.palette)) errors.push('配色がありません');
  for (const g of Array.isArray(raw.garments) ? raw.garments : []) c.garment(g);
  for (const r of Array.isArray(raw.layering) ? raw.layering : []) if (!isObj(r) || !r.over || !r.under) errors.push('重ね着の関係が不正です');
  if (raw.accessories !== undefined && !Array.isArray(raw.accessories)) errors.push('小物の一覧が配列ではありません');
  for (const a of Array.isArray(raw.accessories) ? raw.accessories : []) c.accessory(a);
  for (const role of PALETTE_ROLES) c.paletteColor(raw.palette && raw.palette[role]);
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

export const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
