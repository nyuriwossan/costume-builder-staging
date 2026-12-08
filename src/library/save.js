/* 保存品を作る（Phase 3a-2）。すべて純粋関数で、衣装セットは変更しない。
 *
 * 連動版（payload）：保存したときの写し。連動（inherit）はそのまま持つ。
 * 固定版（resolved）：保存した時点の衣装セットの中で連動を解き、{ mode:'custom', colorId?, hex? } / { mode:'custom', materialId } に置き換えたもの。
 *   - 解決した結果が空なら、キーごと消す（「指定なし」のまま。値を作らない）。
 *   - HEX は、連動先に明示した HEX があるときだけ引き継ぐ（色名から合成しない）。
 *   - 連動版と同じ形・同じインスタンスIDを保つ。
 * 保存品の中身には、由来の印（ext.fromLibrary）を持ち込まない（保存品は保存した時点の新しい中身として扱う）。 */
import { clone, PALETTE_ROLES } from '../model/schema.js';
import { partValues, accessoryValues } from '../model/resolve.js';
import { getGarment, getPartType, getAccessoryType, getColor, getMaterial, getPattern, getDecoration, getLocation,
  getArrangement, getFit, getLength, getAxisDef, normalizeQuery } from '../catalog/index.js';
import { createEntry, validateEntry, LIMITS } from './entry.js';
import { OpError } from '../model/ops.js';

const COLOR_KEYS = ['color', 'subColor', 'color2'];

/* ---------- 固定版の生成 ----------
 * resolveColor / resolveMaterial と同じ規則で連動をたどり、行き着いた「明示の値」をそのまま写す。
 * 語彙にない色ID・素材IDも、黙って落とさずに保つ（出力されないことは確認事項で示される）。 */
const pickColor = (v) => {
  if (!v) return undefined;
  const out = { mode: 'custom' };
  if (v.colorId) out.colorId = v.colorId;
  if (v.hex) out.hex = v.hex;
  return out.colorId || out.hex ? out : undefined;
};
export function fixedColorRef(outfit, garment, ref, host = null, depth = 0) {
  if (!ref || depth > 6) return undefined;
  if (ref.mode === 'custom') return pickColor(ref);
  if (ref.mode !== 'inherit') return undefined;
  if (ref.scope === 'set') return pickColor(outfit.palette && outfit.palette[ref.role]);
  if (ref.scope === 'garment' && garment) return fixedColorRef(outfit, garment, ref.role === 'sub' ? garment.subColor : garment.color, null, depth + 1);
  if (ref.scope === 'host' && host && host.inst) return fixedColorRef(outfit, host.garment || null, ref.role === 'color2' ? host.inst.color2 : host.inst.color, null, depth + 1);
  return undefined;
}
export function fixedMaterialRef(garment, ref, host = null, depth = 0) {
  if (!ref || depth > 6) return undefined;
  if (ref.mode === 'custom') return ref.materialId ? { mode: 'custom', materialId: ref.materialId } : undefined;
  if (ref.mode === 'inherit' && ref.scope === 'host') return host && host.inst ? fixedMaterialRef(host.garment || null, host.inst.material, null, depth + 1) : undefined;
  if (ref.mode === 'inherit' && garment) return fixedMaterialRef(null, garment.material, null, depth + 1);
  return undefined;
}
function setOrDelete(obj, key, value) { if (value === undefined) delete obj[key]; else obj[key] = value; }

/** 元の衣装セットの中で解決し、写し（dst）へ書き込む。解決は必ず元のデータ（連動を残したもの）から行う */
function fixInstance(outfit, garment, src, dst, host) {
  for (const k of COLOR_KEYS) if (k in src) setOrDelete(dst, k, fixedColorRef(outfit, garment, src[k], host));
  if ('material' in src) setOrDelete(dst, 'material', fixedMaterialRef(garment, src.material, host));
}
function fixDecorations(outfit, garment, srcList, dstList, host) {
  (srcList || []).forEach((d, i) => fixInstance(outfit, garment, d, dstList[i], host));
}
function fixPart(outfit, garment, src, dst) {
  fixInstance(outfit, garment, src, dst, null);
  fixDecorations(outfit, garment, src.decorations, dst.decorations, { inst: src, garment });
}
function fixGarment(outfit, src, dst) {
  fixInstance(outfit, src, src, dst, null);
  fixDecorations(outfit, src, src.decorations, dst.decorations, null);
  src.parts.forEach((p, i) => fixPart(outfit, src, p, dst.parts[i]));
  src.dormant.forEach((p, i) => fixPart(outfit, src, p, dst.dormant[i]));
}
function fixAccessory(outfit, src, dst) {
  const garment = src.attachedTo ? outfit.garments.find((g) => g.iid === src.attachedTo) || null : null;
  fixInstance(outfit, garment, src, dst, null);
  fixDecorations(outfit, garment, src.decorations, dst.decorations, { inst: src, garment });
}

/* ---------- 中身の写し ---------- */
function stripOrigin(inst) {
  if (inst && inst.ext && inst.ext.fromLibrary) { inst.ext = { ...inst.ext }; delete inst.ext.fromLibrary; }
  return inst;
}
function stripAllOrigins(body) {
  const walk = (x) => {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== 'object') return;
    stripOrigin(x);
    for (const v of Object.values(x)) walk(v);
  };
  walk(body);
  return body;
}
const findGarment = (outfit, gIid) => {
  const g = outfit.garments.find((x) => x.iid === gIid);
  if (!g) throw new OpError('対象の衣装が見つかりません');
  return g;
};

/* ---------- 色見本・検索用の文字列・既定の名前 ---------- */
function collectSwatches(kind, body) {
  const out = [];
  const seen = new Set();
  const push = (c) => {
    if (!c || (!c.colorId && !c.hex) || out.length >= LIMITS.swatches) return;
    const key = (c.colorId || '') + '|' + (c.hex || '');
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ ...(c.colorId ? { colorId: c.colorId } : {}), ...(c.hex ? { hex: c.hex } : {}) });
  };
  const inst = (x) => { for (const k of COLOR_KEYS) if (x[k] && x[k].mode === 'custom') push(x[k]); };
  const decos = (list) => (list || []).forEach(inst);
  const part = (p) => { inst(p); decos(p.decorations); };
  const garment = (g) => { inst(g); g.parts.forEach(part); decos(g.decorations); };
  const acc = (a) => { inst(a); decos(a.decorations); };
  if (kind === 'palette') PALETTE_ROLES.forEach((r) => push(body.palette[r]));
  if (kind === 'outfit') { body.garments.forEach(garment); (body.accessories || []).forEach(acc); }
  if (kind === 'garment') { garment(body.garment); body.accessories.forEach(acc); }
  if (kind === 'part') body.parts.forEach(part);
  if (kind === 'accessory') acc(body.accessory);
  return out;
}

/** 中身に含まれる語彙の日本語・英語を集める（名前・タグは検索時に別に照合するので含めない） */
function vocabTerms(kind, body) {
  const terms = [];
  const add = (...xs) => { for (const x of xs) if (x) terms.push(String(x)); };
  const color = (c) => { if (!c) return; if (c.colorId) { const v = getColor(c.colorId); if (v) add(v.labelJa, v.promptEn); } if (c.hex) add(c.hex); };
  const inst = (x) => {
    for (const k of COLOR_KEYS) if (x[k] && x[k].mode === 'custom') color(x[k]);
    if (x.material && x.material.mode === 'custom') { const m = getMaterial(x.material.materialId); if (m) add(m.labelJa, m.shortPrompt); }
    for (const id of x.patterns || []) { const p = getPattern(id); if (p) add(p.labelJa, p.shortPrompt); }
  };
  const deco = (d) => {
    const def = getDecoration(d.catalogId); if (def) add(def.labelJa, def.shortPrompt);
    const loc = d.location && getLocation(d.location); if (loc) add(loc.labelJa, loc.promptEn);
    const arr = d.arrangement && getArrangement(d.arrangement); if (arr) add(arr.labelJa);
    inst(d);
  };
  const axisValues = (defId, values) => {
    const def = getAxisDef(defId);
    if (!def) return;
    for (const axis of def.axes) {
      const raw = (values || {})[axis.key];
      for (const id of Array.isArray(raw) ? raw : raw ? [raw] : []) { const o = axis.options.find((x) => x.id === id); if (o) add(o.labelJa, o.en); }
    }
  };
  const part = (p) => { const pt = getPartType(p.type); if (pt) add(pt.labelJa, pt.head); axisValues(p.type, p.values); inst(p); (p.decorations || []).forEach(deco); };
  const garment = (g) => {
    const e = getGarment(g.catalogId); if (e) add(e.labelJa, e.en, ...(e.aliases || []));
    if (g.fit) add(getFit(g.fit)?.labelJa); if (g.length) add(getLength(g.length)?.labelJa);
    inst(g); g.parts.forEach(part); (g.decorations || []).forEach(deco);
  };
  const acc = (a) => { const t = getAccessoryType(a.category); if (t) add(t.labelJa, t.head); axisValues(a.category, a.values); inst(a); (a.decorations || []).forEach(deco); };
  if (kind === 'palette') PALETTE_ROLES.forEach((r) => color(body.palette[r]));
  if (kind === 'outfit') { add(body.name); body.garments.forEach(garment); (body.accessories || []).forEach(acc); }
  if (kind === 'garment') { garment(body.garment); body.accessories.forEach(acc); }
  if (kind === 'part') body.parts.forEach(part);
  if (kind === 'accessory') acc(body.accessory);
  return terms;
}
/** 検索用の文字列。normalizeQuery で正規化して持つ（検索語も同じ正規化で照合する） */
export function buildSearchText(kind, payload, resolved) {
  const terms = [...vocabTerms(kind, payload), ...(resolved ? vocabTerms(kind, resolved) : [])];
  const uniq = [...new Set(terms.map(normalizeQuery).filter(Boolean))];
  let s = '';
  for (const t of uniq) { if (s.length + t.length + 1 > LIMITS.searchText) break; s += (s ? ' ' : '') + t; }
  return s;
}

const colorLabel = (c) => (c && c.colorId ? getColor(c.colorId)?.labelJa : null) || (c && c.hex) || null;
const firstDecoLabel = (list) => { for (const d of list || []) { const def = getDecoration(d.catalogId); if (def) return def.labelJa; } return null; };
const withDetail = (head, bits) => { const b = bits.filter(Boolean); return b.length ? `${head}（${b.join('・')}）` : head; };
/** 既定の名前（例「パフスリーブ（ネイビー・レース縁取り）」）。色は固定版（保存時の見た目）から取る */
function defaultName(kind, resolved, payload) {
  if (kind === 'palette') return withDetail('配色', PALETTE_ROLES.map((r) => colorLabel(payload.palette[r])).filter(Boolean).slice(0, 3));
  if (kind === 'outfit') {
    if (payload.name && payload.name.trim()) return payload.name;
    const labels = payload.garments.map((g) => getGarment(g.catalogId)?.labelJa || '衣装');
    return labels.length ? labels.slice(0, 2).join('＋') + (labels.length > 2 ? 'ほか' : '') : '衣装セット';
  }
  if (kind === 'garment') {
    const g = resolved.garment;
    return withDetail(getGarment(g.catalogId)?.labelJa || '衣装', [colorLabel(g.color), firstDecoLabel(g.decorations)]);
  }
  if (kind === 'part') {
    const p = resolved.parts[0];
    const v = partValues(p);
    const head = (v.active.find((e) => e.axis.role === 'noun') || v.active[0])?.opt.labelJa || getPartType(p.type)?.labelJa || '部位';
    return withDetail(head + (resolved.parts.length === 2 ? '（左右別）' : ''), [colorLabel(p.color), firstDecoLabel(p.decorations)]);
  }
  const a = resolved.accessory;
  const v = accessoryValues(a);
  const head = (v.active.find((e) => e.axis.role === 'noun') || v.active[0])?.opt.labelJa || getAccessoryType(a.category)?.labelJa || '小物';
  return withDetail(head, [colorLabel(a.color), firstDecoLabel(a.decorations)]);
}

/* ---------- 保存品の組み立て ---------- */
function finish(kind, payload, resolved, meta, opts, now) {
  const entry = createEntry({
    kind, meta, payload, resolved,
    name: opts.name && String(opts.name).trim() ? opts.name : defaultName(kind, resolved, payload),
    tags: opts.tags, note: opts.note,
    reuseForm: opts.reuseForm || 'payload',
    swatches: collectSwatches(kind, resolved || payload),
    searchText: buildSearchText(kind, payload, resolved)
  }, now);
  const v = validateEntry(entry);
  if (!v.ok) throw new OpError('保存品を作れませんでした：' + v.errors.slice(0, 3).join(' / '));
  return entry;
}
const nowIso = () => new Date().toISOString();

/** 衣装セット全体 */
export function makeOutfitEntry(outfit, opts = {}, now = nowIso()) {
  const payload = stripAllOrigins(clone(outfit));
  const resolved = clone(payload);
  outfit.garments.forEach((g, i) => fixGarment(outfit, g, resolved.garments[i]));
  (outfit.accessories || []).forEach((a, i) => fixAccessory(outfit, a, resolved.accessories[i]));
  return finish('outfit', payload, resolved, { garmentCount: outfit.garments.length, accessoryCount: (outfit.accessories || []).length }, opts, now);
}

/** その衣装に明示的に取り付けた小物（attachedTo がその衣装） */
export const attachedAccessories = (outfit, gIid) => (outfit.accessories || []).filter((a) => a.attachedTo === gIid);

/** 単品衣装。includeAccessories で、取り付けた小物を同梱するかを選ぶ（重ね着の関係は含めない） */
export function makeGarmentEntry(outfit, gIid, opts = {}, now = nowIso()) {
  const g = findGarment(outfit, gIid);
  const accs = opts.includeAccessories ? attachedAccessories(outfit, gIid) : [];
  const payload = stripAllOrigins({ garment: clone(g), accessories: clone(accs) });
  const resolved = clone(payload);
  fixGarment(outfit, g, resolved.garment);
  accs.forEach((a, i) => fixAccessory(outfit, a, resolved.accessories[i]));
  const e = getGarment(g.catalogId);
  return finish('garment', payload, resolved, { catalogId: g.catalogId, kind: e ? e.kind : null, group: e ? e.group : null, accessoryCount: accs.length }, opts, now);
}

/** 部位。左右別の組なら相方もまとめて1件にする。相方のいない片側は、その側のまま1件にする */
export function makePartEntry(outfit, gIid, pIid, opts = {}, now = nowIso()) {
  const g = findGarment(outfit, gIid);
  const p = g.parts.find((x) => x.iid === pIid);
  if (!p) throw new OpError('対象のパーツが見つかりません');
  let parts = [p];
  if (p.pairId) {
    const mate = g.parts.find((x) => x.iid !== p.iid && x.pairId === p.pairId);
    if (mate) parts = [p, mate].sort((a, b) => (a.side === 'left' ? -1 : b.side === 'left' ? 1 : 0));
  }
  const payload = stripAllOrigins({ parts: clone(parts) });
  if (parts.length === 1) delete payload.parts[0].pairId;
  const resolved = clone(payload);
  parts.forEach((x, i) => fixPart(outfit, g, x, resolved.parts[i]));
  const sideMode = parts.length === 2 ? 'pair' : p.side === 'both' ? 'both' : 'single';
  const e = getGarment(g.catalogId);
  return finish('part', payload, resolved, { partType: p.type, sideMode, sourceKind: e ? e.kind : null, sourceCatalogId: g.catalogId }, opts, now);
}

/** 小物。取り付け先と位置は中身に持たず、前の位置だけ meta に残す（使うときに選び直す） */
export function makeAccessoryEntry(outfit, aIid, opts = {}, now = nowIso()) {
  const a = (outfit.accessories || []).find((x) => x.iid === aIid);
  if (!a) throw new OpError('対象の小物が見つかりません');
  const payload = stripAllOrigins({ accessory: clone(a) });
  delete payload.accessory.attachedTo; delete payload.accessory.location;
  const resolved = clone(payload);
  fixAccessory(outfit, a, resolved.accessory);
  const t = getAccessoryType(a.category);
  const meta = { category: a.category, group: t ? t.group : null };
  if (a.location) meta.prevLocation = a.location;
  return finish('accessory', payload, resolved, meta, opts, now);
}

/** 配色セット（色名とHEXは独立のまま写す） */
export function makePaletteEntry(outfit, opts = {}, now = nowIso()) {
  const palette = {};
  for (const r of PALETTE_ROLES) palette[r] = outfit.palette[r] ? clone(outfit.palette[r]) : null;
  if (!PALETTE_ROLES.some((r) => palette[r])) throw new OpError('配色が設定されていないため保存できません');
  return finish('palette', { palette }, null, { roleCount: PALETTE_ROLES.filter((r) => palette[r]).length }, { ...opts, reuseForm: 'payload' }, now);
}
