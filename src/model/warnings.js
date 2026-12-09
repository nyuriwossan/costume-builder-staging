/* 警告（競合判定）。段階は info（参考）と warning（確認をすすめる）の2つだけ。
 * 禁止・自動解除はしない。創作上の意図的な組み合わせは「このまま維持」で残せる。
 *
 * 各警告は「ルールID＋対象インスタンスID＋成立に関わる値（basis）」から指紋（fp）を作る。
 * - 同じ条件なら同じ fp → 維持したまま
 * - 関係のない設定変更では basis が変わらない → 維持したまま
 * - 関係する値が変わると fp が変わる → 再び表示
 * - 別の衣装・小物で起きた警告は対象IDが違う → 別の fp */
import { getGarment, getAccessoryType, getColor, lengthOptionsFor, getLayer } from '../catalog/index.js';
import { resolveColor, effectiveLayer, isRedLikeColor } from './resolve.js';
import { coverageOverlap } from './coverage.js';
import { layeringPath } from './ops.js';
import { garmentCoreText } from '../gen/compose.js';
import { mismatch } from '../core/color.js';

function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
export function fingerprint(ruleId, targets, basis) {
  return ruleId + '|' + [...targets].sort().join(',') + '|' + stable(basis);
}
const nameOf = (outfit, g) => {
  const e = getGarment(g.catalogId);
  return `衣装${outfit.garments.indexOf(g) + 1}「${e ? e.labelJa : '不明'}」`;
};
const accName = (a) => `小物「${(getAccessoryType(a.category) || {}).labelJa || a.category}」`;
const STOCKINGS = ['thigh_high_stockings', 'garter_stockings', 'sheer_tights', 'cb_leg_tights', 'cb_leg_fishnet'];
const SOCKS = ['knee_socks', 'lace_socks', 'cb_leg_ankle_socks', 'cb_leg_crew_socks', 'cb_leg_over_knee'];
const RIGID = ['plate_armor', 'chainmail', 'scale_armor', 'polished_metal'];
const FULL_FACE = ['venetian_full_face_mask', 'cb_mask_plague', 'cb_mask_gas'];

/* ルール：outfit を受け取り、{ targets, basis, messageJa } の配列を返す */
export const RULES = [
  { id: 'layering_unspecified', severity: 'info', titleJa: '重ね方が未指定', check(o) {
    const out = [];
    for (let i = 0; i < o.garments.length; i++) for (let j = i + 1; j < o.garments.length; j++) {
      const a = o.garments[i], b = o.garments[j];
      const zones = coverageOverlap(a, b);
      if (!zones.length) continue;
      if (layeringPath(o, a.iid, b.iid) || layeringPath(o, b.iid, a.iid)) continue;
      out.push({ targets: [a.iid, b.iid], basis: { a: a.catalogId, b: b.catalogId, zones },
        messageJa: `${nameOf(o, a)}と${nameOf(o, b)}は同じ範囲を覆いますが、重ね方が決まっていません。英文には重ね着を書きません。` });
    }
    return out;
  } },
  { id: 'layering_against_catalog', severity: 'info', titleJa: '一般的な重ね順と逆', check(o) {
    return o.layering.map((r) => {
      const over = o.garments.find((g) => g.iid === r.over), under = o.garments.find((g) => g.iid === r.under);
      if (!over || !under) return null;
      const lo = effectiveLayer(over).layer, lu = effectiveLayer(under).layer;
      if (!lo || !lu || lo.rank >= lu.rank) return null;
      return { targets: [r.iid, over.iid, under.iid], basis: { over: lo.id, under: lu.id },
        messageJa: `${nameOf(o, over)}（${lo.labelJa}）を${nameOf(o, under)}（${lu.labelJa}）の上に重ねています。意図した重ね方なら問題ありません。` };
    }).filter(Boolean);
  } },
  { id: 'identical_garments', severity: 'warning', titleJa: '英文で区別できない衣装', check(o) {
    const seen = new Map(), out = [];
    for (const g of o.garments) {
      const core = garmentCoreText(o, g);
      if (!core) continue;
      if (seen.has(core)) {
        const first = seen.get(core);
        out.push({ targets: [first.iid, g.iid], basis: { core },
          messageJa: `${nameOf(o, first)}と${nameOf(o, g)}が同じ英語（${core}）になり、画像生成AIが区別できません。色・素材・丈のいずれかを変えてください。` });
      } else seen.set(core, g);
    }
    return out;
  } },
  { id: 'double_belt', severity: 'info', titleJa: 'ベルトが二重', check(o) {
    const out = [];
    for (const a of o.accessories || []) {
      if (a.category !== 'cb_acc_belt' || !a.attachedTo) continue;
      const g = o.garments.find((x) => x.iid === a.attachedTo);
      const waist = g && g.parts.find((p) => p.type === 'waist' && p.values.sash);
      if (!waist) continue;
      out.push({ targets: [g.iid, waist.iid, a.iid], basis: { sash: waist.values.sash, belt: a.values.type || null },
        messageJa: `${nameOf(o, g)}には衣装付属の帯・ベルトがあり、さらにベルト（小物）を取り付けています。意図した重ね付けなら問題ありません。` });
    }
    return out;
  } },
  { id: 'gloves_and_hand_sleeves', severity: 'info', titleJa: '手を覆う袖と手袋', check(o) {
    const gloves = (o.accessories || []).filter((a) => a.category === 'cb_acc_gloves');
    const out = [];
    for (const g of o.garments) for (const p of g.parts) {
      if (p.type !== 'sleeves' || p.values.length !== 'hand_covering_sleeves') continue;
      for (const gl of gloves) out.push({ targets: [p.iid, gl.iid], basis: { length: p.values.length, gloves: gl.values.type || null },
        messageJa: `${nameOf(o, g)}の袖が手を覆う長さのため、手袋が見えにくくなります。` });
    }
    return out;
  } },
  { id: 'stockings_and_socks', severity: 'info', titleJa: 'ストッキングと靴下', check(o) {
    const leg = (o.accessories || []).filter((a) => a.category === 'cb_acc_legwear');
    const st = leg.filter((a) => STOCKINGS.includes(a.values.type)), so = leg.filter((a) => SOCKS.includes(a.values.type));
    return st.flatMap((x) => so.map((y) => ({ targets: [x.iid, y.iid], basis: { a: x.values.type, b: y.values.type },
      messageJa: 'ストッキング・タイツと靴下を同時に指定しています。重ね履きなら問題ありません。' })));
  } },
  { id: 'multiple_shoes', severity: 'warning', titleJa: '靴が複数', check(o) {
    const shoes = (o.accessories || []).filter((a) => a.category === 'cb_acc_shoes');
    const out = [];
    for (let i = 0; i < shoes.length; i++) for (let j = i + 1; j < shoes.length; j++) {
      const a = shoes[i], b = shoes[j];
      if ((a.side === 'left' && b.side === 'right') || (a.side === 'right' && b.side === 'left')) continue; // 左右で違う靴は意図的
      out.push({ targets: [a.iid, b.iid], basis: { a: a.values.type || null, b: b.values.type || null, sa: a.side, sb: b.side },
        messageJa: '同じ足に靴が2足指定されています。左右で違う靴にするなら、それぞれ「左のみ」「右のみ」にしてください。' });
    }
    return out;
  } },
  { id: 'rigid_drape', severity: 'warning', titleJa: '硬い素材とドレープ', check(o) {
    return o.garments.map((g) => {
      const mat = g.material && g.material.mode === 'custom' ? g.material.materialId : null;
      if (!RIGID.includes(mat)) return null;
      const bodice = g.parts.find((p) => p.type === 'cb_bodice');
      const draped = [...(bodice && bodice.values.construction || []), ...(bodice && bodice.values.asymmetry || [])].filter((id) => /drap|wrapped/.test(id));
      if (g.fit !== 'draped' && !draped.length) return null;
      return { targets: [g.iid], basis: { mat, fit: g.fit || null, draped },
        messageJa: `${nameOf(o, g)}は金属・鎧の素材ですが、ドレープを指定しています。布の部分を別の衣装にすると伝わりやすくなります。` };
    }).filter(Boolean);
  } },
  { id: 'mask_and_eyewear', severity: 'info', titleJa: '全面の仮面と眼鏡', check(o) {
    const acc = o.accessories || [];
    const masks = acc.filter((a) => a.category === 'cb_acc_mask' && FULL_FACE.includes(a.values.type) && (!a.values.wear || a.values.wear === 'cb_mwear_on'));
    const eyes = acc.filter((a) => a.category === 'cb_acc_eyewear' && (!a.values.wear || a.values.wear === 'cb_ewear_on'));
    return masks.flatMap((m) => eyes.map((e) => ({ targets: [m.iid, e.iid], basis: { mask: m.values.type, eye: e.values.type || null, mw: m.values.wear || null, ew: e.values.wear || null },
      messageJa: '顔全体を覆う仮面と眼鏡を同時に着けています。眼鏡を仮面の上に描かせたい場合は問題ありません。' })));
  } },
  { id: 'hat_and_hood', severity: 'info', titleJa: '帽子とフード', check(o) {
    const hats = (o.accessories || []).filter((a) => a.category === 'cb_acc_headwear' || a.category === 'cb_acc_nursecap');
    const hoods = o.garments.flatMap((g) => g.parts.filter((p) => p.type === 'cb_hood').map((p) => ({ g, p })));
    return hats.flatMap((h) => hoods.map(({ g, p }) => ({ targets: [h.iid, p.iid], basis: { hat: h.values.type || null, hood: p.values.shape || null },
      messageJa: `${nameOf(o, g)}のフードと帽子・頭飾りを同時に指定しています。フードを下ろした状態などを意図しているなら問題ありません。` })));
  } },
  /* ナースキャップの十字（2026-12-09）。十字の有無を決めないと、画像生成AIが赤い十字を描き足すことがある */
  { id: 'nurse_cap_mark', severity: 'info', titleJa: 'ナースキャップの十字', check(o) {
    return (o.accessories || []).filter((a) => a.category === 'cb_acc_nursecap').map((a) => {
      const g = a.attachedTo ? o.garments.find((x) => x.iid === a.attachedTo) : null;
      const mark = a.values.mark || null;
      if (mark === 'cb_ncap_plain') return null;
      const res = mark === 'cb_ncap_cross' ? resolveColor(o, g, a.color2) : null;
      if (res) return null;
      return { targets: [a.iid], basis: { mark, color2: a.color2 || null },
        messageJa: mark ? 'ナースキャップの十字の色が未指定です。画像生成AIが赤い十字で描くことがあります。色を選ぶか、「無地（十字なし）」を選んでください。'
          : 'ナースキャップの十字マークが未指定です。画像生成AIが赤い十字を描き足すことがあります。「無地（十字なし）」か「十字マークあり」を選んでください。' };
    }).filter(Boolean);
  } },
  { id: 'red_cross_like', severity: 'warning', titleJa: '赤十字標章と紛らわしい十字', check(o) {
    const out = [];
    for (const a of o.accessories || []) {
      if (a.category !== 'cb_acc_nursecap' || a.values.mark !== 'cb_ncap_cross') continue;
      const g = a.attachedTo ? o.garments.find((x) => x.iid === a.attachedTo) : null;
      if (isRedLikeColor(resolveColor(o, g, a.color2))) out.push({ targets: [a.iid + ':2'], basis: { color2: a.color2 },
        messageJa: 'ナースキャップの十字の色が赤系です。赤十字標章と混同されるため、十字の色は出力していません。赤系以外の色を選んでください。' });
    }
    // 利用者が付けた十字飾りは消さず、出力もそのまま。赤系でナース風の衣装・ナースキャップに付いているときだけ知らせる
    const crossDecos = (owner, label, decos, garment, host) => {
      for (const d of decos || []) {
        if (d.catalogId !== 'cross_ornament') continue;
        if (isRedLikeColor(resolveColor(o, garment, d.color, { host }))) out.push({ targets: [d.iid], basis: { owner, color: d.color || null },
          messageJa: `${label}の十字飾りが赤系です。赤十字標章と混同されることがあります。意図した表現なら「このまま維持」を選べます（出力はそのままです）。` });
      }
    };
    for (const g of o.garments) {
      if (g.catalogId !== 'nurse_dress') continue;
      crossDecos(g.iid, nameOf(o, g), g.decorations, g);
      for (const p of g.parts) crossDecos(g.iid, nameOf(o, g) + 'のパーツ', p.decorations, g, { inst: p, garment: g });
    }
    for (const a of o.accessories || []) {
      if (a.category !== 'cb_acc_nursecap') continue;
      const g = a.attachedTo ? o.garments.find((x) => x.iid === a.attachedTo) : null;
      crossDecos(a.iid, accName(a), a.decorations, g, { inst: a, garment: g });
    }
    return out;
  } },
  { id: 'length_dormant', severity: 'info', titleJa: '選べない丈', check(o) {
    return o.garments.filter((g) => g.length && !lengthOptionsFor(g.catalogId).some((l) => l.id === g.length)).map((g) => ({
      targets: [g.iid], basis: { catalogId: g.catalogId, length: g.length },
      messageJa: `${nameOf(o, g)}では選べない丈が残っているため、丈を出力していません。` }));
  } },
  { id: 'color_link_empty', severity: 'info', titleJa: '連動先の色が未設定', check(o) {
    const out = [];
    const test = (owner, label, ref, garment, host) => {
      if (!ref || ref.mode !== 'inherit') return;
      if (resolveColor(o, garment, ref, { host })) return;
      out.push({ targets: [owner], basis: { label, ref }, messageJa: `${label}の色は連動先が未設定のため、色を出力していません。` });
    };
    for (const g of o.garments) {
      test(g.iid, nameOf(o, g), g.color, g); test(g.iid + ':sub', nameOf(o, g) + 'の副色', g.subColor, g);
      for (const p of g.parts) {
        test(p.iid, nameOf(o, g) + 'のパーツ', p.color, g);
        for (const d of p.decorations || []) test(d.iid, nameOf(o, g) + 'のパーツの装飾', d.color, g, { inst: p, garment: g });
      }
      for (const d of g.decorations) test(d.iid, nameOf(o, g) + 'の装飾', d.color, g);
    }
    for (const a of o.accessories || []) {
      const g = a.attachedTo ? o.garments.find((x) => x.iid === a.attachedTo) : null;
      test(a.iid, accName(a), a.color, g); test(a.iid + ':2', accName(a) + 'の2つ目の色', a.color2, g);
      for (const d of a.decorations || []) test(d.iid, accName(a) + 'の装飾', d.color, g, { inst: a, garment: g });
    }
    return out;
  } },
  { id: 'hex_far_from_name', severity: 'info', titleJa: '色名とHEXが離れている', check(o) {
    const out = [];
    const test = (owner, label, ref) => {
      if (!ref || !ref.colorId || !ref.hex) return;
      const c = getColor(ref.colorId);
      if (c && mismatch(ref.hex, c.hex)) out.push({ targets: [owner], basis: { colorId: ref.colorId, hex: ref.hex },
        messageJa: `${label}の色名「${c.labelJa}」とHEX（${ref.hex}）が大きく離れています。「色名＋HEX」で出力すると、画像生成AIが迷う場合があります。` });
    };
    for (const r of ['primary', 'secondary', 'accent', 'metal', 'gem']) test('palette:' + r, 'セットの配色', o.palette[r]);
    for (const g of o.garments) {
      test(g.iid, nameOf(o, g), g.color); test(g.iid + ':sub', nameOf(o, g) + 'の副色', g.subColor);
      for (const p of g.parts) { test(p.iid, nameOf(o, g) + 'のパーツ', p.color); for (const d of p.decorations || []) test(d.iid, '装飾', d.color); }
      for (const d of g.decorations) test(d.iid, '装飾', d.color);
    }
    for (const a of o.accessories || []) { test(a.iid, accName(a), a.color); test(a.iid + ':2', accName(a), a.color2); for (const d of a.decorations || []) test(d.iid, '装飾', d.color); }
    return out;
  } }
];

/** すべての警告。kept＝「このまま維持」を選んだもの */
export function evaluateWarnings(outfit) {
  const kept = new Set(((outfit.ext || {}).keptWarnings || []).map((k) => k.fp));
  const out = [];
  for (const rule of RULES) {
    for (const w of rule.check(outfit)) {
      const fp = fingerprint(rule.id, w.targets, w.basis);
      out.push({ ruleId: rule.id, severity: rule.severity, titleJa: rule.titleJa, targets: w.targets, basis: w.basis, messageJa: w.messageJa, fp, kept: kept.has(fp) });
    }
  }
  return out;
}
/** 保存されている維持のうち、いまも条件が成立しているもの（再表示の一覧用） */
export function keptWarnings(outfit) {
  return evaluateWarnings(outfit).filter((w) => w.kept);
}
export function activeWarnings(outfit) {
  return evaluateWarnings(outfit).filter((w) => !w.kept);
}
/** 対象（衣装・パーツ・小物のインスタンスID）に関係する未維持の警告 */
export function warningsFor(outfit, iid) {
  return activeWarnings(outfit).filter((w) => w.targets.includes(iid));
}
export { getLayer };
