/* ライブラリの一覧の絞り込み・検索・並べ替えと、表示用の要約（純粋関数）。
 * - 検索は「名前・タグ・メモ」と、保存時に作った searchText（中身の語彙）を、正規化した語ですべて含むかで判定する。
 * - ゴミ箱の中身は trash:'only' のときだけ出す（通常の一覧・検索・追加候補には出さない）。 */
import { normalizeQuery, getGarment, getPartType, getAccessoryType, catalog } from '../catalog/index.js';
import { createOutfit, clone } from '../model/schema.js';
import { KIND_LABELS } from './entry.js';
import { materialize } from './reuse.js';

export const SORTS = Object.freeze([
  { id: 'updated', labelJa: '更新日' },
  { id: 'name', labelJa: '名前' },
  { id: 'used', labelJa: 'よく使う' }
]);
export const PAGE_SIZE = 30;

/** 検索用の照合文字列（名前・タグ・メモは変更できるので、保存時の searchText とは別にその場で作る） */
const hay = (e) => normalizeQuery([e.name, ...(e.tags || []), e.note || ''].join(' ')) + ' ' + (e.searchText || '');

/** @param {object[]} entries @param {{kind?, q?, tags?, partType?, accGroup?, trash?:'exclude'|'only'}} f */
export function filterEntries(entries, { kind = null, q = '', tags = [], partType = null, accGroup = null, trash = 'exclude' } = {}) {
  const words = normalizeQuery(q).split(' ').filter(Boolean);
  return entries.filter((e) => {
    if (trash === 'only' ? e.trashedAt === null : e.trashedAt !== null) return false;
    if (kind && e.kind !== kind) return false;
    if (tags.length && !tags.every((t) => (e.tags || []).includes(t))) return false;
    if (partType && !(e.kind === 'part' && e.meta.partType === partType)) return false;
    if (accGroup && !(e.kind === 'accessory' && e.meta.group === accGroup)) return false;
    if (words.length) { const s = hay(e); if (!words.every((w) => s.includes(w))) return false; }
    return true;
  });
}
const collator = typeof Intl !== 'undefined' ? new Intl.Collator('ja') : null;
export function sortEntries(entries, sort = 'updated') {
  const list = [...entries];
  const byUpdated = (a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? -1 : 1);
  if (sort === 'name') return list.sort((a, b) => (collator ? collator.compare(a.name, b.name) : a.name < b.name ? -1 : 1) || byUpdated(a, b));
  if (sort === 'used') return list.sort((a, b) => (b.useCount - a.useCount) || ((b.usedAt || '') < (a.usedAt || '') ? -1 : (b.usedAt || '') > (a.usedAt || '') ? 1 : 0) || byUpdated(a, b));
  return list.sort(byUpdated);
}
/** 種類ごとの件数（ゴミ箱を除く）と、ゴミ箱の件数 */
export function countByKind(entries) {
  const out = { all: 0, outfit: 0, garment: 0, part: 0, accessory: 0, palette: 0, trash: 0 };
  for (const e of entries) { if (e.trashedAt !== null) { out.trash++; continue; } out.all++; out[e.kind]++; }
  return out;
}
/** タグの一覧（使われている数の多い順。同数は名前順） */
export function tagCounts(entries) {
  const m = new Map();
  for (const e of entries) if (e.trashedAt === null) for (const t of e.tags || []) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || (collator ? collator.compare(a.tag, b.tag) : 0));
}
/** 一覧の札に出す、中身の要約（日本語） */
export function entrySummary(e) {
  const m = e.meta || {};
  if (e.kind === 'outfit') return `衣装 ${m.garmentCount}・小物 ${m.accessoryCount}`;
  if (e.kind === 'garment') return (getGarment(m.catalogId)?.labelJa || m.catalogId) + (m.accessoryCount ? `（付属の小物 ${m.accessoryCount}）` : '');
  if (e.kind === 'part') return (getPartType(m.partType)?.labelJa || m.partType) + ({ pair: '・左右別', single: '・片側', both: '' }[m.sideMode] || '');
  if (e.kind === 'accessory') return getAccessoryType(m.category)?.labelJa || m.category;
  if (e.kind === 'palette') return `配色 ${m.roleCount ?? ''}色`;
  return '';
}
export const kindLabel = (kind) => KIND_LABELS[kind] || kind;
export const accessoryGroupLabel = (id) => (catalog.accessoryGroups.find((g) => g.id === id) || {}).labelJa || id;

/** 保存品を、表示（英文・日本語構造）用の衣装セットに包む。固定版を既定にする（その保存品だけで見た目が決まるため）。
 *  部位は保存元と同じ種類の衣装に付けた形で、小物は取り付け先なしで表す */
export function entryAsOutfit(entry, form = 'resolved') {
  const f = entry.kind === 'palette' ? 'payload' : form;
  const o = createOutfit();
  if (entry.kind === 'palette') { o.palette = clone(entry.payload.palette); return o; }
  const { body } = materialize(entry, f);
  if (entry.kind === 'outfit') return { ...body };
  if (entry.kind === 'garment') { o.garments = [body.garment]; o.accessories = body.accessories; return o; }
  if (entry.kind === 'part') {
    const g = { iid: 'g_preview', catalogId: entry.meta.sourceCatalogId || 'cb_dress', layer: null, patterns: [], parts: body.parts, decorations: [], dormant: [], ext: {} };
    o.garments = [g];
    return o;
  }
  o.accessories = [body.accessory];
  return o;
}
