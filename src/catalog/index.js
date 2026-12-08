/* 語彙の参照口。旧語彙スナップショット（src/data/legacy）と新規語彙（src/data/builder）を
 * 1か所で解決し、凍結して返す。UI・モデル・生成はここだけを見る。 */
import * as LC from '../data/legacy/colors.js';
import * as LM from '../data/legacy/materials.js';
import * as LD from '../data/legacy/decorations.js';
import * as LP from '../data/legacy/parts.js';
import * as LG from '../data/legacy/garments.js';
import { SOURCE } from '../data/legacy/source.js';
import * as S from '../data/builder/structure.js';
import * as PT from '../data/builder/part-types.js';
import * as GA from '../data/builder/garments.js';
import * as DE from '../data/builder/decor.js';
import * as MO from '../data/builder/modifiers.js';
import * as AC from '../data/builder/accessories.js';

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

/* '辞書/ID' を旧レコードへ。辞書名は参照元 CPW.data のキー（parts.<slot>、silhouette.<axis> は入れ子） */
const legacyDicts = {
  garments: LG.garments, layers: LG.layers, colors: LC.colors, materials: LM.materials,
  patterns: LM.patterns, decorations: LD.decorations, decorationPlacements: LD.decorationPlacements
};
export function legacyList(dict) {
  if (legacyDicts[dict]) return legacyDicts[dict];
  const [head, sub, axis] = dict.split('.');
  if (head === 'parts') {
    const slot = LP.partSlots.find((s) => s.id === sub);
    if (slot && axis) { const a = (slot.axes || []).find((x) => x.key === axis); return a ? a.options : null; }
    return slot && slot.options ? slot.options : null;
  }
  if (head === 'silhouette') return LP.silhouette[sub] || null;
  return null;
}
export function resolveRef(refStr) {
  const i = refStr.lastIndexOf('/');
  const dict = refStr.slice(0, i), id = refStr.slice(i + 1);
  const list = legacyList(dict);
  const rec = list && list.find((x) => x.id === id);
  if (!rec) throw new Error('旧語彙の参照切れ: ' + refStr);
  return { dict, id, rec };
}
const legacyEn = (rec) => rec.shortPrompt || rec.promptEn || '';

/* ---------- 層 ---------- */
const layers = S.layers.map((l) => {
  if (l.ref) { const { id, rec } = resolveRef(l.ref); return { id, labelJa: rec.labelJa, rank: l.rank, source: 'legacy' }; }
  return { ...l, source: 'cb' };
});

/* ---------- 部位タイプ ---------- */
function resolveOption(o) {
  if (o.ref) {
    const { dict, id, rec } = resolveRef(o.ref);
    return { id, labelJa: rec.labelJa, en: o.en || legacyEn(rec), mod: o.mod, suffix: o.suffix, noun: o.noun, at: o.at,
      exclusive: !!o.exclusive, groupJa: rec.groupJa, tags: rec.tags || [], source: 'legacy', ref: dict + '/' + id };
  }
  return { id: o.id, labelJa: o.labelJa, en: o.en || '', mod: o.mod, suffix: o.suffix, noun: o.noun, at: o.at, exclusive: !!o.exclusive, tags: o.tags || [], source: 'cb' };
}
const partTypes = PT.partTypes.map((p) => ({
  ...p,
  axes: p.axes.map((a) => ({ ...a, multi: !!a.multi, options: a.options.map(resolveOption) }))
}));
const partTypeById = new Map(partTypes.map((p) => [p.id, p]));
const accessoryTypes = AC.accessoryTypes.map((t) => ({
  ...t, plural: !!t.plural,
  axes: t.axes.map((a) => ({ ...a, multi: !!a.multi, options: a.options.map(resolveOption) }))
}));
const accessoryTypeById = new Map(accessoryTypes.map((t) => [t.id, t]));

/* ---------- 衣服 ---------- */
const kinds = S.garmentKinds;
const kindById = new Map(kinds.map((k) => [k.id, k]));
const singleGarments = GA.singleGarments.map((g) => {
  if (g.ref) {
    const { dict, id, rec } = resolveRef(g.ref);
    return { ...g, id, labelJa: rec.labelJa, en: legacyEn(rec), plural: !!(g.plural || rec.plural), source: 'legacy', ref: dict + '/' + id, ensemble: false };
  }
  return { ...g, plural: !!g.plural, source: 'cb', ensemble: false };
});
const singleLegacyGarmentIds = new Set(singleGarments.filter((g) => g.ref && g.ref.startsWith('garments/')).map((g) => g.id));
const legacyCategoryById = new Map(LG.garmentCategories.map((c) => [c.id, c]));
const ensembles = LG.garments.filter((g) => !singleLegacyGarmentIds.has(g.id)).map((g) => {
  const cat = legacyCategoryById.get(g.category);
  const types = [];
  for (const slot of cat.slots) {
    const pt = S.legacySlotToPartType[slot];
    if (pt && !types.includes(pt)) types.push(pt);
  }
  const prefer = new Set([...(cat.requiredSlots || []), ...(cat.recommendedSlots || [])].map((s) => S.legacySlotToPartType[s]).filter(Boolean));
  return {
    id: g.id, labelJa: g.labelJa, en: g.shortPrompt, plural: !!g.plural, group: 'cb_group_ensemble', kind: 'cb_kind_ensemble',
    cover: ['cb_zone_upper', 'cb_zone_lower'], layer: g.layer || 'main', styles: [], aliases: [], source: 'legacy', ref: 'garments/' + g.id,
    ensemble: true, legacyCategory: g.category, legacyCategoryJa: cat.labelJa,
    ensembleParts: { core: types.filter((t) => prefer.has(t)), more: types.filter((t) => !prefer.has(t)) }
  };
});
const allGarments = [...singleGarments, ...ensembles];
const garmentById = new Map(allGarments.map((g) => [g.id, g]));

/* ---------- 位置・配置 ---------- */
const locations = [
  ...LD.decorationPlacements.map((p) => ({ ...p, source: 'legacy' })),
  ...DE.extraLocations.map((p) => ({ ...p, source: 'cb' }))
];
const locationById = new Map(locations.map((l) => [l.id, l]));

export const catalog = deepFreeze({
  source: SOURCE,
  layers, coverageZones: S.coverageZones, garmentGroups: S.garmentGroups, garmentStyles: S.garmentStyles,
  kinds, partTypes, partAreas: PT.partAreas, accessoryTypes, accessoryGroups: AC.accessoryGroups, accessoryNotPromoted: AC.accessoryNotPromoted, retiredLegacyOptions: PT.retiredLegacyOptions,
  singleGarments, ensembles, notPromoted: GA.notPromotedLegacyGarmentParts,
  locations, arrangements: DE.arrangements,
  colors: LC.colors, colorFamilies: LC.colorFamilies, colorRoles: LC.colorRoles,
  materials: LM.materials, patterns: LM.patterns,
  decorations: LD.decorations, decorationSizes: LD.decorationSizes, decorationQuantities: LD.decorationQuantities,
  fits: LP.silhouette.fit, lengths: LP.silhouette.length,
  modifiers: { length: MO.lengthModifiers, fit: MO.fitModifiers, material: MO.materialForms },
  lengthSets: S.lengthSets
});

/* ---------- 参照関数 ---------- */
const byId = (list, id) => list.find((x) => x.id === id) || null;
/** 語彙の版。保存品（ライブラリ）に写しておき、後で語彙が変わったときの照合に使う。
 *  cbVocab は cb_ 語彙の互換性が変わるとき（IDの廃止印を付けたときなど）に上げる。IDの名前は変えない。 */
export const CB_VOCAB_VERSION = 1;
export const VOCAB_STAMP = Object.freeze({ cbVocab: CB_VOCAB_VERSION, legacySha: SOURCE.sha });
export const getGarment = (id) => garmentById.get(id) || null;
export const getKind = (id) => kindById.get(id) || null;
export const getPartType = (id) => partTypeById.get(id) || null;
export const getAccessoryType = (id) => accessoryTypeById.get(id) || null;
/** 部位タイプまたは小物の種類（軸を持つ定義）を返す */
export const getAxisDef = (id) => partTypeById.get(id) || accessoryTypeById.get(id) || null;
export const getLocation = (id) => locationById.get(id) || null;
export const getArrangement = (id) => byId(catalog.arrangements, id);
export const getColor = (id) => byId(catalog.colors, id);
export const getMaterial = (id) => byId(catalog.materials, id);
export const getPattern = (id) => byId(catalog.patterns, id);
export const getDecoration = (id) => byId(catalog.decorations, id);
export const getLayer = (id) => byId(catalog.layers, id);
export const getFit = (id) => byId(catalog.fits, id);
export const getLength = (id) => byId(catalog.lengths, id);
export function getAxis(partTypeId, key) {
  const pt = getAxisDef(partTypeId);
  return pt ? pt.axes.find((a) => a.key === key) || null : null;
}
export function getOption(partTypeId, key, optionId) {
  const axis = getAxis(partTypeId, key);
  return axis ? axis.options.find((o) => o.id === optionId) || null : null;
}

/** その衣装に出せる部位タイプ（core＝最初から表示、more＝段階的に展開） */
export function partTypesFor(garmentId) {
  const g = getGarment(garmentId);
  if (!g) return { core: [], more: [] };
  if (g.ensemble) return { core: [...g.ensembleParts.core], more: [...g.ensembleParts.more] };
  const k = getKind(g.kind);
  const core = [...k.core, ...(g.coreExtra || []).filter((p) => !k.core.includes(p))];
  return { core, more: k.more.filter((p) => !core.includes(p)) };
}
export function isPartTypeAllowed(garmentId, partTypeId) {
  const { core, more } = partTypesFor(garmentId);
  return core.includes(partTypeId) || more.includes(partTypeId);
}
export function lengthOptionsFor(garmentId) {
  const g = getGarment(garmentId);
  const k = g && getKind(g.kind);
  const set = k && k.lengthSet ? catalog.lengthSets[k.lengthSet] : [];
  return set.map((id) => getLength(id)).filter(Boolean);
}
/** 衣装直下の装飾で選べる位置 */
export function garmentLocations(garmentId) {
  const { core, more } = partTypesFor(garmentId);
  const g = getGarment(garmentId);
  const ids = [];
  for (const pt of [...core, ...more]) for (const l of DE.locationsByPartType[pt] || []) if (!ids.includes(l)) ids.push(l);
  for (const l of (g && DE.locationsByKind[g.kind]) || []) if (!ids.includes(l)) ids.push(l);
  ids.push('overall');
  return ids.map(getLocation).filter(Boolean);
}
/** パーツ直下の装飾で選べる位置（空ならパーツ全体） */
export function partLocations(partTypeId) {
  return (DE.partDecorationLocations[partTypeId] || []).map(getLocation).filter(Boolean);
}

/* 検索用の正規化：全角半角・カタカナ/ひらがな・大文字小文字をそろえる */
export function normalizeQuery(s) {
  return String(s || '').normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/\s+/g, ' ').trim();
}
export function searchGarments(query, { group = null, style = null } = {}) {
  const q = normalizeQuery(query);
  return allGarments.filter((g) => {
    if (group && g.group !== group) return false;
    if (style && !(g.styles || []).includes(style)) return false;
    if (!q) return true;
    const hay = normalizeQuery([g.labelJa, g.en, ...(g.aliases || []), g.legacyCategoryJa || ''].join(' '));
    return q.split(' ').every((t) => hay.includes(t));
  });
}

/** 小物の検索：日本語・英語で種類（軸の値）まで引く。分類で絞り込める */
export function searchAccessories(query, { group = null } = {}) {
  const q = normalizeQuery(query);
  const out = [];
  for (const t of accessoryTypes) {
    if (group && t.group !== group) continue;
    const typeAxis = t.axes.find((a) => a.role === 'noun');
    const hayT = normalizeQuery(t.labelJa + ' ' + t.head);
    if (!q || q.split(' ').every((w) => hayT.includes(w))) out.push({ type: t, option: null });
    if (!q || !typeAxis) continue;
    for (const o of typeAxis.options) {
      const hay = normalizeQuery(o.labelJa + ' ' + o.en + ' ' + t.labelJa);
      if (q.split(' ').every((w) => hay.includes(w))) out.push({ type: t, option: o });
    }
  }
  return out;
}
