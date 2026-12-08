/* 保存品を使う（再利用）。すべて純粋関数で、保存品と衣装セットは変更せず新しい衣装セットを返す。
 *
 * - 使うたびに保存品の中身を丸ごと複製し、衣装 g_・部位 p_・装飾 d_・小物 a_・重ね着 l_・左右の組 pair_ の
 *   IDをすべて新しく振り直す。中身どうしの参照（重ね着の相手、小物の取り付け先、左右の組、維持した確認事項の対象）も付け替える。
 * - 使った実体には由来 ext.fromLibrary = { id, savedAt, form } だけを残す。保存品とは同期しない
 *   （使った後の編集は保存品に影響せず、保存品を消しても実体は残る）。
 * - 連動版（payload）は使った先の配色・衣装・取り付け先を参照する。固定版（resolved）は保存時の値を維持する。
 *   どちらも、連動先が空なら空のまま（値を補わない）。
 * - 使えない値（今の語彙にない軸の値・位置）は、使う前に一覧で示し（plan…）、利用者が決定したときだけ外す。黙って落とさない。 */
import { clone, validateOutfit, PALETTE_ROLES, SIDES } from '../model/schema.js';
import { newId } from '../core/ids.js';
import { OpError, splitPartSides } from '../model/ops.js';
import { getGarment, getPartType, getAccessoryType, getAxis, getAxisDef, getColor, getMaterial, getPattern, getDecoration,
  getLocation, getArrangement, isPartTypeAllowed, partLocations, garmentLocations } from '../catalog/index.js';
import { REUSE_FORMS } from './entry.js';

const sidesOverlap = (a, b) => a === 'both' || b === 'both' || a === b;
const touch = (o) => { o.updatedAt = new Date().toISOString(); return o; };

/* ---------- 複製とIDの振り直し ---------- */
function createRemapper() {
  const map = new Map();
  const pairs = new Map();
  return {
    map,
    fresh(old, prefix) { const n = newId(prefix); if (old !== undefined) map.set(old, n); return n; },
    pair(old) { if (!pairs.has(old)) pairs.set(old, newId('pair')); return pairs.get(old); }
  };
}
const reissueDecos = (list, R) => (list || []).map((d) => ({ ...d, iid: R.fresh(d.iid, 'd') }));
function reissuePart(p, R) {
  p.iid = R.fresh(p.iid, 'p');
  if (p.pairId) p.pairId = R.pair(p.pairId);
  p.decorations = reissueDecos(p.decorations, R);
  return p;
}
function reissueGarment(g, R) {
  g.iid = R.fresh(g.iid, 'g');
  g.parts = g.parts.map((p) => reissuePart(p, R));
  g.dormant = g.dormant.map((p) => reissuePart(p, R));
  g.decorations = reissueDecos(g.decorations, R);
  return g;
}
/** 小物：取り付け先が同じ中身の衣装なら新しいIDへ付け替え、そうでなければ外す（位置も） */
function reissueAccessory(a, R) {
  a.iid = R.fresh(a.iid, 'a');
  a.decorations = reissueDecos(a.decorations, R);
  if (a.attachedTo !== undefined) {
    const n = R.map.get(a.attachedTo);
    if (n) a.attachedTo = n; else { delete a.attachedTo; delete a.location; }
  }
  return a;
}
/** 維持した確認事項（指紋に対象IDを含む）の付け替え。対象を付け替えられないものは外す（警告が再び出るだけで安全側） */
function remapKept(list, R) {
  const out = [];
  for (const k of list || []) {
    const i1 = k.fp.indexOf('|'), i2 = k.fp.indexOf('|', i1 + 1);
    if (i1 < 0 || i2 < 0) continue;
    const targets = (k.targets || []).map((t) => R.map.get(t));
    const fpTargets = k.fp.slice(i1 + 1, i2).split(',').filter(Boolean).map((t) => R.map.get(t));
    if (targets.some((t) => !t) || fpTargets.some((t) => !t)) continue;
    out.push({ ...k, targets, fp: k.fp.slice(0, i1 + 1) + fpTargets.sort().join(',') + k.fp.slice(i2) });
  }
  return out;
}
const mark = (inst, entry, form) => { inst.ext = { ...(inst.ext || {}), fromLibrary: { id: entry.id, savedAt: entry.updatedAt, form } }; };

/** 使う形を決める。未指定なら保存品の既定。配色セットは連動版だけ */
export function chooseForm(entry, form) {
  if (entry.kind === 'palette') return 'payload';
  const f = form || entry.reuseForm || 'payload';
  if (!REUSE_FORMS.includes(f)) throw new OpError('使う形の指定が不正です: ' + f);
  return f;
}
/** 保存品の中身を複製し、IDをすべて振り直したものを返す（保存品そのものは変えない） */
export function materialize(entry, form) {
  const f = chooseForm(entry, form);
  const body = clone(f === 'resolved' ? entry.resolved : entry.payload);
  const R = createRemapper();
  if (entry.kind === 'outfit') {
    body.garments = body.garments.map((g) => reissueGarment(g, R));
    body.accessories = (body.accessories || []).map((a) => reissueAccessory(a, R));
    body.layering = (body.layering || []).map((r) => ({ ...r, iid: R.fresh(r.iid, 'l'), over: R.map.get(r.over), under: R.map.get(r.under) })).filter((r) => r.over && r.under);
    body.ext = { ...(body.ext || {}) };
    if (body.ext.keptWarnings) body.ext.keptWarnings = remapKept(body.ext.keptWarnings, R);
  } else if (entry.kind === 'garment') {
    body.garment = reissueGarment(body.garment, R);
    body.accessories = body.accessories.map((a) => reissueAccessory(a, R));
  } else if (entry.kind === 'part') {
    body.parts = body.parts.map((p) => reissuePart(p, R));
  } else if (entry.kind === 'accessory') {
    body.accessory = reissueAccessory(body.accessory, R);
  }
  return { body, form: f, idMap: R.map };
}

/* ---------- 使えない値・語彙にない値 ---------- */
/** 軸の値のうち、今の定義で選べないもの（軸がない・選択肢にない） */
function unusableAxisValues(defId, values, owner) {
  const out = [];
  const def = getAxisDef(defId);
  for (const [key, raw] of Object.entries(values || {})) {
    const axis = def ? def.axes.find((a) => a.key === key) : null;
    for (const id of Array.isArray(raw) ? raw : raw ? [raw] : []) {
      if (!axis) out.push({ owner, field: 'values', axis: key, id, labelJa: `項目「${key}」がありません` });
      else if (!axis.options.some((o) => o.id === id)) out.push({ owner, field: 'values', axis: key, id, labelJa: `${axis.labelJa}の値「${id}」は選べません` });
    }
  }
  return out;
}
function unusableDecoLocations(list, allowed, owner) {
  if (!allowed) return [];
  const ids = new Set(allowed.map((l) => l.id));
  return (list || []).filter((d) => d.location && !ids.has(d.location))
    .map((d) => ({ owner, field: 'location', deco: d.iid, id: d.location, labelJa: `装飾の位置「${getLocation(d.location)?.labelJa || d.location}」はここでは選べません` }));
}
/** 使えない値を外す（利用者が決定したときだけ呼ぶ） */
function dropUnusable(inst, list) {
  for (const u of list) {
    if (u.owner !== inst.iid) continue;
    if (u.field === 'values') {
      const raw = inst.values[u.axis];
      if (Array.isArray(raw)) { const rest = raw.filter((x) => x !== u.id); if (rest.length) inst.values[u.axis] = rest; else delete inst.values[u.axis]; }
      else if (raw === u.id) delete inst.values[u.axis];
    } else if (u.field === 'location') {
      const d = (inst.decorations || []).find((x) => x.iid === u.deco);
      if (d && d.location === u.id) delete d.location;
    }
  }
}

/** 今の語彙にないID（警告として示す。値は保持し、出力には出ない） */
export function vocabularyIssues(entry, form) {
  const body = chooseForm(entry, form) === 'resolved' ? entry.resolved : entry.payload;
  const out = [];
  const miss = (kind, id, ok) => { if (id && !ok) out.push({ kind, id }); };
  const inst = (x) => {
    for (const k of ['color', 'subColor', 'color2']) if (x[k] && x[k].colorId) miss('color', x[k].colorId, getColor(x[k].colorId));
    if (x.material && x.material.materialId) miss('material', x.material.materialId, getMaterial(x.material.materialId));
    for (const id of x.patterns || []) miss('pattern', id, getPattern(id));
    for (const d of x.decorations || []) {
      miss('decoration', d.catalogId, getDecoration(d.catalogId));
      miss('location', d.location, getLocation(d.location));
      miss('arrangement', d.arrangement, getArrangement(d.arrangement));
      inst({ ...d, decorations: [] });
    }
  };
  const part = (p) => { miss('part', p.type, getPartType(p.type)); unusableAxisValues(p.type, p.values, p.iid).forEach((u) => out.push({ kind: 'option', id: u.id, axis: u.axis })); inst(p); };
  const garment = (g) => { miss('garment', g.catalogId, getGarment(g.catalogId)); inst(g); g.parts.forEach(part); g.dormant.forEach(part); };
  const acc = (a) => { miss('accessory', a.category, getAccessoryType(a.category)); unusableAxisValues(a.category, a.values, a.iid).forEach((u) => out.push({ kind: 'option', id: u.id, axis: u.axis })); inst(a); };
  if (entry.kind === 'palette') PALETTE_ROLES.forEach((r) => { const v = body.palette[r]; if (v && v.colorId) miss('color', v.colorId, getColor(v.colorId)); });
  if (entry.kind === 'outfit') { body.garments.forEach(garment); (body.accessories || []).forEach(acc); }
  if (entry.kind === 'garment') { garment(body.garment); body.accessories.forEach(acc); }
  if (entry.kind === 'part') body.parts.forEach(part);
  if (entry.kind === 'accessory') acc(body.accessory);
  return out;
}
/** 中身に残る「セットの配色との連動」の数（追加で使うとき、今の配色で色が決まることを知らせる） */
function countSetLinks(body) {
  let n = 0;
  const walk = (x) => {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== 'object') return;
    if (x.mode === 'inherit' && x.scope === 'set') n++;
    Object.values(x).forEach(walk);
  };
  walk(body);
  return n;
}
const expectKind = (entry, kind) => { if (!entry || entry.kind !== kind) throw new OpError('保存品の種類が違います'); };
const check = (o) => { const v = validateOutfit(o); if (!v.ok) throw new OpError('使った結果の形が不正です：' + v.errors[0]); return o; };

/* ---------- 衣装セット ---------- */
/** mode 'replace'：今の設計と入れ替える／'merge'：衣装と小物を今の設計に足す（配色は今のものを残す） */
export function useOutfitEntry(current, entry, { mode = 'replace', form } = {}) {
  expectKind(entry, 'outfit');
  const { body, form: f } = materialize(entry, form);
  const now = new Date().toISOString();
  if (mode === 'replace') {
    const o = { ...body, id: newId('o'), createdAt: now, updatedAt: now };
    mark(o, entry, f);
    return { outfit: check(o), mode, form: f, setLinks: countSetLinks(body) };
  }
  if (mode !== 'merge') throw new OpError('使い方の指定が不正です: ' + mode);
  const o = clone(current);
  for (const g of body.garments) mark(g, entry, f);
  for (const a of body.accessories) mark(a, entry, f);
  o.garments.push(...body.garments);
  o.accessories = [...(o.accessories || []), ...body.accessories];
  o.layering.push(...body.layering);
  const kept = (body.ext && body.ext.keptWarnings) || [];
  if (kept.length) { o.ext = { ...(o.ext || {}) }; o.ext.keptWarnings = [...(o.ext.keptWarnings || []), ...kept]; }
  return { outfit: check(touch(o)), mode, form: f, setLinks: countSetLinks(body),
    garmentIids: body.garments.map((g) => g.iid), accessoryIids: body.accessories.map((a) => a.iid) };
}

/* ---------- 単品衣装 ---------- */
export function useGarmentEntry(current, entry, { form, includeAccessories = true } = {}) {
  expectKind(entry, 'garment');
  const { body, form: f } = materialize(entry, form);
  if (!getGarment(body.garment.catalogId)) throw new OpError('この衣装は今の語彙にありません: ' + body.garment.catalogId);
  const o = clone(current);
  mark(body.garment, entry, f);
  o.garments.push(body.garment);
  const accs = includeAccessories ? body.accessories : [];
  for (const a of accs) { mark(a, entry, f); a.attachedTo = body.garment.iid; }
  o.accessories = [...(o.accessories || []), ...accs];
  return { outfit: check(touch(o)), form: f, iid: body.garment.iid, accessoryIids: accs.map((a) => a.iid), setLinks: countSetLinks(body) };
}

/* ---------- 部位 ---------- */
/** その衣装の種類に、この部位の保存品を付けられるか（待ち針の候補に出すかの判定） */
export function partEntryFits(entry, garmentCatalogId) {
  if (!entry || entry.kind !== 'part') return { ok: false, messageJa: '部位の保存品ではありません' };
  if (!getPartType(entry.meta.partType)) return { ok: false, messageJa: 'この部位は今の語彙にありません' };
  if (!isPartTypeAllowed(garmentCatalogId, entry.meta.partType)) {
    const g = getGarment(garmentCatalogId);
    return { ok: false, messageJa: `${g ? g.labelJa : 'この衣装'}には${getPartType(entry.meta.partType).labelJa}を付けられません` };
  }
  return { ok: true };
}
/** 使える左右の指定。'pair'＝左右別の組、'both'＝両側共通、'left'/'right'＝片側 */
export function partSideChoices(entry) {
  const pt = getPartType(entry.meta.partType);
  return pt && pt.sideCapable ? ['both', 'pair', 'left', 'right'] : ['both'];
}
const defaultPartSide = (entry) => (entry.meta.sideMode === 'pair' ? 'pair' : entry.payload.parts[0].side);
/** 取り付ける部位を組み立てる（IDは振り直し済み） */
function buildParts(entry, form, side) {
  const { body, form: f } = materialize(entry, form);
  const src = body.parts;
  if (side === 'pair') {
    if (src.length === 2) return { parts: src, form: f };
    const one = { ...src[0], side: 'both' };
    delete one.pairId;
    return { parts: splitPartSides(one), form: f };
  }
  const pick = src.length === 2 ? (src.find((p) => p.side === side) || src[0]) : src[0];
  const p = { ...pick, side };
  delete p.pairId;
  return { parts: [p], form: f };
}
/** 部位を使う前の確認：付けられるか・左右・同じ部位との重なり・使えない値 */
export function planPartUse(current, gIid, entry, { form, side } = {}) {
  expectKind(entry, 'part');
  const g = current.garments.find((x) => x.iid === gIid);
  if (!g) return { ok: false, reason: 'missing', messageJa: '対象の衣装が見つかりません' };
  const fit = partEntryFits(entry, g.catalogId);
  if (!fit.ok) return { ok: false, reason: 'notAllowed', messageJa: fit.messageJa };
  const s = side || defaultPartSide(entry);
  if (!partSideChoices(entry).includes(s)) return { ok: false, reason: 'side', messageJa: 'この部位は左右を分けられません' };
  const { parts, form: f } = buildParts(entry, form, s);
  const conflicts = g.parts.filter((x) => x.type === entry.meta.partType && parts.some((p) => sidesOverlap(x.side, p.side))).map((x) => x.iid);
  const unusable = parts.flatMap((p) => [...unusableAxisValues(p.type, p.values, p.iid), ...unusableDecoLocations(p.decorations, partLocations(p.type).length ? partLocations(p.type) : null, p.iid)]);
  return { ok: true, side: s, form: f, parts, conflicts, unusable };
}
/** 部位を取り付ける。同じ部位があれば replace:true のときだけ置き換える。使えない値は acceptDrop:true のときだけ外す */
export function usePartEntry(current, gIid, entry, { form, side, replace = false, acceptDrop = false } = {}) {
  const plan = planPartUse(current, gIid, entry, { form, side });
  if (!plan.ok) throw new OpError(plan.messageJa);
  if (plan.conflicts.length && !replace) throw new OpError('同じ部位がすでにあります。置き換えるかを選んでください');
  if (plan.unusable.length && !acceptDrop) throw new OpError('この衣装では使えない値があります。外してよいかを確認してください');
  const o = clone(current);
  const g = o.garments.find((x) => x.iid === gIid);
  const removed = g.parts.filter((x) => plan.conflicts.includes(x.iid));
  g.parts = g.parts.filter((x) => !plan.conflicts.includes(x.iid));
  for (const r of removed) if (r.pairId) for (const x of g.parts) if (x.pairId === r.pairId) delete x.pairId; // 残る相方の設定は変えない
  for (const p of plan.parts) {
    dropUnusable(p, plan.unusable);
    mark(p, entry, plan.form);
    if (!SIDES.includes(p.side)) throw new OpError('左右の値が不正です');
    g.parts.push(p);
  }
  return { outfit: check(touch(o)), form: plan.form, side: plan.side, iids: plan.parts.map((p) => p.iid), replaced: removed.map((r) => r.iid), dropped: acceptDrop ? plan.unusable : [] };
}

/* ---------- 小物 ---------- */
/** 小物を使う前の確認：左右・取り付け先・位置・使えない値 */
export function planAccessoryUse(current, entry, { form, side, attachedTo = null, location = null } = {}) {
  expectKind(entry, 'accessory');
  const t = getAccessoryType(entry.meta.category);
  if (!t) return { ok: false, reason: 'unknown', messageJa: 'この小物は今の語彙にありません' };
  const { body, form: f } = materialize(entry, form);
  const a = body.accessory;
  const s = side !== undefined ? side : (t.side ? (t.side.mode === 'pair' ? (a.side || 'both') : (a.side === 'both' ? null : a.side ?? null)) : null);
  if (s && !t.side) return { ok: false, reason: 'side', messageJa: 'この小物は左右を指定できません' };
  if (s === 'both' && t.side && t.side.mode !== 'pair') return { ok: false, reason: 'side', messageJa: 'この小物は片側ずつ指定します' };
  if (![null, 'both', 'left', 'right'].includes(s)) return { ok: false, reason: 'side', messageJa: '左右の値が不正です' };
  a.side = s;
  if (attachedTo) {
    const g = current.garments.find((x) => x.iid === attachedTo);
    if (!g) return { ok: false, reason: 'missing', messageJa: '取り付け先の衣装が見つかりません' };
    if (!t.attach) return { ok: false, reason: 'attach', messageJa: 'この小物は衣装に取り付けられません' };
    a.attachedTo = attachedTo;
    if (location) {
      if (!t.attach.locations || !garmentLocations(g.catalogId).some((l) => l.id === location)) return { ok: false, reason: 'location', messageJa: 'この位置には取り付けられません' };
      a.location = location;
    }
  } else if (location) return { ok: false, reason: 'location', messageJa: '位置を選ぶには取り付け先の衣装が必要です' };
  const unusable = unusableAxisValues(a.category, a.values, a.iid);
  return { ok: true, form: f, accessory: a, unusable, prevLocation: entry.meta.prevLocation || null };
}
export function useAccessoryEntry(current, entry, opts = {}) {
  const plan = planAccessoryUse(current, entry, opts);
  if (!plan.ok) throw new OpError(plan.messageJa);
  if (plan.unusable.length && !opts.acceptDrop) throw new OpError('今の語彙では使えない値があります。外してよいかを確認してください');
  const a = plan.accessory;
  dropUnusable(a, plan.unusable);
  mark(a, entry, plan.form);
  const o = clone(current);
  o.accessories = [...(o.accessories || []), a];
  return { outfit: check(touch(o)), form: plan.form, iid: a.iid, dropped: opts.acceptDrop ? plan.unusable : [] };
}

/* ---------- 配色セット ---------- */
/** セットの配色を置き換える（取り消しは裁断台の「元に戻す」で） */
export function usePaletteEntry(current, entry) {
  expectKind(entry, 'palette');
  const o = clone(current);
  o.palette = {};
  for (const r of PALETTE_ROLES) o.palette[r] = entry.payload.palette[r] ? clone(entry.payload.palette[r]) : null;
  return { outfit: check(touch(o)) };
}
