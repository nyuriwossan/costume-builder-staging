/* 色・素材の継承の解決。連動先が空なら色を付けない（補完しない）。 */
import { getColor, getMaterial, getGarment, getLayer, getAxisDef, getAxis } from '../catalog/index.js';
import { isRedLikeHex } from '../core/color.js';

/**
 * 色の参照を解決する。連動先が空なら null（別の階層へ繰り上げて補完しない）。
 * scope
 *   set     … セットの配色（primary/secondary/accent/metal/gem）
 *   garment … 所属する衣装の主色（main）・副色（sub）
 *   host    … 取り付け先（パーツまたは小物）の色。取り付け先が連動していれば、その解決済みの値
 * host は { inst, garment }（inst＝取り付け先のパーツ・小物、garment＝その所属衣装）
 * @returns {null | {color: object|null, hex: string|null, via: string}}
 */
export function resolveColor(outfit, garment, ref, opts = {}) {
  const depth = opts.depth || 0;
  if (!ref || depth > 6) return null;
  if (ref.mode === 'custom') {
    const color = ref.colorId ? getColor(ref.colorId) : null;
    const hex = ref.hex || null;
    return color || hex ? { color, hex, via: 'custom' } : null;
  }
  if (ref.mode !== 'inherit') return null;
  if (ref.scope === 'set') {
    const v = outfit.palette && outfit.palette[ref.role];
    if (!v) return null;
    const color = v.colorId ? getColor(v.colorId) : null;
    return color || v.hex ? { color, hex: v.hex || null, via: 'set:' + ref.role } : null;
  }
  if (ref.scope === 'garment' && garment) {
    const target = ref.role === 'sub' ? garment.subColor : garment.color;
    const r = resolveColor(outfit, garment, target, { depth: depth + 1 });
    return r ? { ...r, via: 'garment:' + ref.role } : null;
  }
  if (ref.scope === 'host' && opts.host && opts.host.inst) {
    const target = ref.role === 'color2' ? opts.host.inst.color2 : opts.host.inst.color;
    const r = resolveColor(outfit, opts.host.garment || null, target, { depth: depth + 1 });
    return r ? { ...r, via: 'host:' + (ref.role || 'color') } : null;
  }
  return null;
}
/** 素材の参照を解決する。scope:'host' は取り付け先の素材（その解決済みの値）。未指定なら null */
export function resolveMaterial(garment, ref, opts = {}) {
  const depth = opts.depth || 0;
  if (!ref || depth > 6) return null;
  if (ref.mode === 'custom') return getMaterial(ref.materialId);
  if (ref.mode === 'inherit' && ref.scope === 'host') {
    const h = opts.host;
    return h && h.inst ? resolveMaterial(h.garment || null, h.inst.material, { depth: depth + 1 }) : null;
  }
  if (ref.mode === 'inherit' && garment) return resolveMaterial(null, garment.material, { depth: depth + 1 });
  return null;
}
/** 層：ユーザーが確定した値があればそれ、なければカタログ由来の初期値（由来を区別して返す） */
export function effectiveLayer(garment) {
  if (garment.layer) return { layer: getLayer(garment.layer), confirmed: true };
  const entry = getGarment(garment.catalogId);
  return { layer: entry ? getLayer(entry.layer) : null, confirmed: false };
}

/** 軸の表示条件（showWhen）を満たすか */
export function axisActive(part, axis) {
  if (!axis.showWhen) return true;
  const v = (part.values || {})[axis.showWhen.axis];
  const vals = Array.isArray(v) ? v : v ? [v] : [];
  return vals.some((id) => axis.showWhen.in.includes(id));
}
/** パーツ・小物の軸の値を、定義に存在するものだけ option で返す。未知IDは unknown に分ける。 */
export function axisValues(def, inst) {
  const out = { active: [], dormant: [], unknown: [], exclusive: null };
  if (!def) return out;
  for (const axis of def.axes) {
    const raw = (inst.values || {})[axis.key];
    const ids = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const id of ids) {
      const opt = axis.options.find((o) => o.id === id);
      if (!opt) { out.unknown.push({ axis: axis.key, id }); continue; }
      const entry = { axis, opt };
      if (!axisActive(inst, axis)) out.dormant.push(entry); else out.active.push(entry);
      if (opt.exclusive && !out.exclusive && axisActive(inst, axis)) out.exclusive = entry;
    }
  }
  if (out.exclusive) {
    // 「なし」が選ばれている間、他の軸の値は休止（保持はする）
    out.dormant.push(...out.active.filter((e) => e !== out.exclusive));
    out.active = [out.exclusive];
  }
  return out;
}
export const partValues = (part) => axisValues(getAxisDef(part.type), part);
export const accessoryValues = (acc) => axisValues(getAxisDef(acc.category), acc);
export { getAxis };
/** 解決済みの色が赤系か（ナースキャップの十字など、赤十字標章と混同されうる用途で使う）。
 *  色名は系統（赤・ピンク）で判定し、宝石色・金属色の色名とHEXは色相で判定する */
export function isRedLikeColor(res) {
  if (!res) return false;
  if (res.color && (res.color.family === 'red' || res.color.family === 'pink')) return true;
  if (res.color && (res.color.family === 'gem' || res.color.family === 'metal') && isRedLikeHex(res.color.hex)) return true;
  return !!(res.hex && isRedLikeHex(res.hex));
}
