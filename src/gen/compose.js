/* 構造化データから英語・日本語を組み立てる。
 *
 * - 生成の正本は衣装セットのデータ。UIの文言は使わない。
 * - 衣装ごとに意味のまとまりを作る。色・素材・装飾・位置・左右は所属する衣装・パーツの句の中に置く。
 * - 重複除去は同じ対象の中だけ。別の衣装の同じ語（レース等）は消さない。
 * - 未設定の値・休止中の値・未知IDは出力しない（issues に理由を返す）。
 * - 重ね着は、ユーザーが確定した関係（layering）があり、被覆範囲が重なるときだけ書く。一覧の順序は根拠にしない。 */
import { getGarment, getPartType, getAccessoryType, getDecoration, getLocation, getArrangement, getPattern, getFit, getLength,
  getColor, catalog, lengthOptionsFor, isPartTypeAllowed } from '../catalog/index.js';
import { resolveColor, resolveMaterial, partValues, accessoryValues, effectiveLayer, isRedLikeColor, axisActive } from '../model/resolve.js';
import { joinAnd, withArticle, withArticleIfCountable, singularizeLastWord, pluralizeLastWord, tidy, capitalize, words, startsWithDeterminer } from './english.js';
import { PALETTE_ROLES } from '../model/schema.js';

/* ---------- 色・素材・柄 ---------- */
function colorText(res, includeHex) {
  if (!res) return '';
  const name = res.color ? res.color.promptEn : '';
  if (includeHex && res.hex) return (name || 'custom color') + ' (' + res.hex + ')';
  return name || (res.hex && includeHex ? 'custom color (' + res.hex + ')' : '');
}
function materialForm(mat) {
  if (!mat) return { mod: '', suffix: '' };
  const name = String(mat.shortPrompt || '').replace(/\s+fabric$/, '');
  const f = catalog.modifiers.material[mat.id];
  return f && f.suffix ? { mod: '', suffix: 'made of ' + mat.shortPrompt } : { mod: name, suffix: '' };
}
function patternSuffix(ids) {
  const list = (ids || []).map(getPattern).filter(Boolean).map((p) => {
    const en = p.shortPrompt;
    if (/s$/.test(en)) return en;
    if (/(pattern|print)$/.test(en)) return withArticle(en);
    return withArticle(en + ' pattern');
  });
  return list.length ? 'in ' + joinAnd(list) : '';
}
const join = (...xs) => xs.filter(Boolean).join(' ');

/* ---------- 装飾 ---------- */
function decorationPhrase(ctx, garment, deco, { partHead = null, owner = null, host = null } = {}) {
  const d = getDecoration(deco.catalogId);
  if (!d) { if (deco.catalogId) ctx.issue('unknown', '未知の装飾ID: ' + deco.catalogId); return null; }
  let name = d.shortPrompt;
  let qtyWord = '';
  const qty = deco.quantity && catalog.decorationQuantities.find((q) => q.id === deco.quantity);
  if (qty && !d.uncountable) {
    name = qty.id === 'single' ? singularizeLastWord(name) : pluralizeLastWord(name);
    qtyWord = qty.shortPrompt;
  }
  const size = deco.size && catalog.decorationSizes.find((s) => s.id === deco.size);
  const color = colorText(resolveColor(ctx.outfit, garment, deco.color, { host }), ctx.includeHex);
  if (deco.color && !color) ctx.issue('color', `装飾「${d.labelJa}」の連動先の色が空のため、色を出力していません`);
  const mat = materialForm(resolveMaterial(garment, deco.material, { host }));
  if (deco.material && !mat.mod && !mat.suffix) ctx.issue('color', `装飾「${d.labelJa}」の素材の継承元が未設定のため、素材を出力していません`);
  const head = join(qtyWord, size && size.shortPrompt, color, mat.mod, name);
  // 位置：パーツ直下で位置未指定ならパーツそのもの
  const loc = deco.location ? getLocation(deco.location) : null;
  let locNoun = loc ? loc.promptEn : partHead;
  if (owner && locNoun && !(loc && loc.noArticle)) locNoun = owner + ' ' + locNoun;
  const arr = deco.arrangement ? getArrangement(deco.arrangement) : null;
  let place = '';
  if (arr) place = locNoun && !(loc && loc.noArticle) ? arr.at.replace('{loc}', locNoun) : arr.bare;
  else if (loc && loc.noArticle) place = owner ? 'throughout the ' + owner : loc.promptEn;
  else if (locNoun) place = (d.prep || 'on') + ' the ' + locNoun;
  return join(head, mat.suffix, place);
}

/* ---------- パーツ ---------- */
/** @returns {{tag: string, noun: string} | null}  tag=短縮版の句、noun=詳細版の名詞句（冠詞付き） */
function partPhrase(ctx, garment, part, { forSide = true } = {}) {
  const pt = getPartType(part.type);
  if (!pt) { ctx.issue('unknown', '未知の部位: ' + part.type); return null; }
  const v = partValues(part);
  for (const u of v.unknown) ctx.issue('unknown', `「${pt.labelJa}」の未知の値: ${u.id}`);
  if (v.exclusive) {
    const o = v.exclusive.opt;
    return { tag: o.en, noun: o.noun || withArticleIfCountable(o.en) };
  }
  const by = (role) => v.active.filter((e) => e.axis.role === role);
  const mods = by('mod').map((e) => e.opt.mod).filter(Boolean);
  const nounOpt = by('noun')[0];
  const features = by('feature');
  const subs = by('sub').map((e) => e.opt.en);
  const suffixes = by('suffix').map((e) => e.opt.suffix);
  const colorRes = resolveColor(ctx.outfit, garment, part.color);
  const color = colorText(colorRes, ctx.includeHex);
  if (part.color && !color) ctx.issue('color', `「${pt.labelJa}」の連動先の色が空のため、色を出力していません`);
  const mat = materialForm(resolveMaterial(garment, part.material));
  const pattern = patternSuffix(part.patterns);
  // 色・素材をどこに付けるか：colorAxis があればその軸の句（帯・ベルト）に、なければ部位の芯に
  const colorOnFeature = pt.colorAxis ? features.find((e) => e.axis.key === pt.colorAxis) : null;
  if (pt.colorAxis && (color || mat.mod) && !colorOnFeature) ctx.issue('color', `「${pt.labelJa}」の色・素材は帯・ベルトを選んだときに出力されます`);
  const coreColor = pt.colorAxis ? '' : color, coreMat = pt.colorAxis ? { mod: '', suffix: '' } : mat;
  const needCore = !!(nounOpt || mods.length || coreColor || coreMat.mod || coreMat.suffix || pattern || subs.length || suffixes.length);
  let tag = '', noun = '';
  if (needCore) {
    let base = nounOpt ? nounOpt.opt.en : pt.head;
    const single = forSide && pt.sideCapable && part.side !== 'both';
    if (single) base = singularizeLastWord(base);
    const core = join(...mods, coreColor, coreMat.mod, base);
    const tail = [coreMat.suffix, pattern, ...suffixes, subs.length ? 'with ' + joinAnd(subs) : ''].filter(Boolean).join(' ');
    tag = join(core, tail);
    noun = single || !pt.plural ? withArticleIfCountable(tag) : tag;
    if (single) { tag += ` on the ${part.side} side`; noun += ` on the ${part.side} side`; }
  }
  const featText = features.map((e) => {
    const colored = e === colorOnFeature;
    const tagBase = colored ? join(color, mat.mod, e.opt.en) : e.opt.en;
    return { tag: tagBase, noun: colored ? withArticleIfCountable(tagBase) : (e.opt.noun || withArticleIfCountable(e.opt.en)) };
  });
  if (!needCore && !featText.length) return null;
  if (needCore && featText.length) {
    return { tag: tag + ' with ' + joinAnd(featText.map((f) => f.tag)), noun: noun + ' with ' + joinAnd(featText.map((f) => f.noun)) };
  }
  if (needCore) return { tag, noun };
  const loc = pt.featureLoc ? ' ' + pt.featureLoc : '';
  return { tag: joinAnd(featText.map((f) => f.tag)) + loc, noun: joinAnd(featText.map((f) => f.noun)) + loc };
}

/* 左右別の2つは1句にまとめる（「左は…、右は…」） */
function partGroups(garment) {
  const groups = [];
  const seen = new Set();
  for (const p of garment.parts) {
    if (seen.has(p.iid)) continue;
    const mate = p.pairId ? garment.parts.find((x) => x !== p && x.pairId === p.pairId) : null;
    if (mate) { seen.add(mate.iid); groups.push(p.side === 'right' ? [mate, p] : [p, mate]); } else groups.push([p]);
    seen.add(p.iid);
  }
  return groups;
}

/* 句の中に with が含まれる項目があると and の係り先が曖昧になるので、その場合はカンマを補う */
function joinClear(list) {
  const l = list.filter(Boolean);
  if (l.length < 2 || !l.slice(0, -1).some((x) => / with /.test(x))) return joinAnd(l);
  return l.slice(0, -1).join(', ') + ', and ' + l[l.length - 1];
}

/* ---------- 衣装 ---------- */
function mergedParts(ctx, garment, entry) {
  // パンツの形・スカート形状は衣服名へ統合（"wide-leg trousers", "pleated skirt"）
  const out = { mods: [], noun: null, suffixes: [] };
  for (const p of garment.parts) {
    const pt = getPartType(p.type);
    if (!pt) continue;
    const merge = pt.mergeIntoGarment || (pt.mergeIntoHead && entry && entry.en === pt.mergeIntoHead);
    if (!merge) continue;
    const v = partValues(p);
    for (const e of v.active) {
      if (e.axis.role === 'mod' && e.opt.mod) out.mods.push(e.opt.mod);
      if (e.axis.role === 'noun') out.noun = e.opt.en;
      if (e.axis.role === 'suffix' && e.opt.suffix) out.suffixes.push(e.opt.suffix);
      if (e.axis.role === 'feature') out.suffixes.push('with ' + withArticleIfCountable(e.opt.en));
    }
  }
  return out;
}
const isMerged = (garment, entry, p) => {
  const pt = getPartType(p.type);
  return !!pt && (pt.mergeIntoGarment || (pt.mergeIntoHead && entry && entry.en === pt.mergeIntoHead));
};

/** 衣装の核（冠詞なし）：fit → 色 → 素材 → 丈 → 統合した部位 → 衣服名 → 後置句 */
function garmentCore(ctx, g) {
  const entry = getGarment(g.catalogId);
  if (!entry) { ctx.issue('unknown', '未知の衣装ID: ' + g.catalogId); return null; }
  const fit = g.fit && getFit(g.fit) ? catalog.modifiers.fit[g.fit] : '';
  const color = colorText(resolveColor(ctx.outfit, g, g.color), ctx.includeHex);
  if (g.color && !color) ctx.issue('color', `「${entry.labelJa}」の連動先の色が空のため、色を出力していません`);
  const mat = materialForm(resolveMaterial(g, g.material));
  let lenMod = '', lenSuffix = '';
  if (g.length) {
    const allowed = lengthOptionsFor(g.catalogId).some((l) => l.id === g.length);
    const m = catalog.modifiers.length[g.length];
    if (!allowed) ctx.issue('dormant', `「${entry.labelJa}」では選べない丈のため、丈を出力していません`);
    else if (m) { lenMod = m.mod || ''; lenSuffix = m.suffix || ''; }
  }
  const merged = mergedParts(ctx, g, entry);
  const head = merged.noun || entry.en;
  const text = join(fit, color, mat.mod, lenMod, ...merged.mods, head);
  const tail = [lenSuffix, mat.suffix, patternSuffix(g.patterns), ...merged.suffixes].filter(Boolean).join(' ');
  return { entry, text: join(text, tail), head: entry.en, plural: entry.plural };
}

function garmentItems(ctx, g, owner) {
  const entry = getGarment(g.catalogId);
  const items = [];
  for (const group of partGroups(g)) {
    const [a, b] = group;
    if (!isPartTypeAllowed(g.catalogId, a.type)) { ctx.issue('dormant', `「${entry ? entry.labelJa : g.catalogId}」に付けられない部位のため出力していません: ${a.type}`); continue; }
    if (isMerged(g, entry, a)) continue;
    const pt = getPartType(a.type);
    const pa = partPhrase(ctx, g, a);
    const pb = b ? partPhrase(ctx, g, b) : null;
    let phrase = pa;
    if (pa && pb) phrase = { tag: pa.tag + ' and ' + pb.tag, noun: pa.noun + ' and ' + pb.noun };
    else if (!pa && pb) phrase = pb;
    const decos = [];
    for (const p of group) for (const d of p.decorations || []) {
      const t = decorationPhrase(ctx, g, d, { partHead: pt ? (p.side !== 'both' && pt.sideCapable ? p.side + ' ' + singularizeLastWord(pt.head || pt.noun) : pt.head || pt.noun) : null, owner, host: { inst: p, garment: g } });
      if (t) decos.push(t);
    }
    if (!phrase && !decos.length) continue;
    items.push({ kind: 'part', phrase, decos, partHead: pt && (pt.head || pt.noun) });
  }
  const gdecos = (g.decorations || []).map((d) => decorationPhrase(ctx, g, d, { owner })).filter(Boolean);
  return { items, gdecos };
}

function layeringClauses(ctx, g) {
  const out = [];
  for (const r of ctx.outfit.layering || []) {
    if (r.over !== g.iid) continue;
    const under = ctx.outfit.garments.find((x) => x.iid === r.under);
    if (!under) continue;
    const a = getGarment(g.catalogId), b = getGarment(under.catalogId);
    if (!a || !b) continue;
    if (!a.cover.some((z) => b.cover.includes(z))) { ctx.issue('layering', `「${a.labelJa}」と「${b.labelJa}」は覆う範囲が重ならないため、重ね着の関係を出力していません`); continue; }
    out.push('worn over the ' + ctx.anchor(under));
  }
  return out;
}

function makeContext(outfit, includeHex) {
  const issues = [];
  const heads = new Map();
  for (const g of outfit.garments) { const e = getGarment(g.catalogId); if (e) heads.set(e.en, (heads.get(e.en) || 0) + 1); }
  const ctx = {
    outfit, includeHex, issues,
    issue: (kind, messageJa) => { if (!issues.some((i) => i.messageJa === messageJa)) issues.push({ kind, messageJa }); },
    /* 衣装を指す名詞。同じ衣服名が複数あるときは色・素材を含めた核で区別する */
    anchor: (g) => {
      const e = getGarment(g.catalogId);
      if (!e) return 'garment';
      if (heads.get(e.en) > 1) { const c = garmentCore({ ...ctx, issue: () => {} }, g); return c ? c.text : e.en; }
      return e.en;
    }
  };
  return ctx;
}


/* 小物の修飾語が、種類の名詞句にすでに同じ意味で入っているか（2026-12-09）。
 * 例：種類「ニーハイブーツ」(polished knee-high boots) に丈「膝下」(knee-high) → knee-high を重ねない。
 * 同じ小物の中の、修飾語と種類名の重なりだけを見る。色・素材・装飾・別の衣装の語には触れない。 */
const SAME_MEANING = { 'ankle-high': /\bankle boots\b/ };
function modInNoun(mod, noun) {
  if (!mod || !noun) return false;
  const m = String(mod).toLowerCase(), n = String(noun).toLowerCase();
  const esc = m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp('(^|[^a-z-])' + esc + '($|[^a-z-])').test(n)) return true;
  return !!(SAME_MEANING[m] && SAME_MEANING[m].test(n));
}

/* ---------- 小物 ---------- */
function accessoryPhrase(ctx, acc) {
  const t = getAccessoryType(acc.category);
  if (!t) { ctx.issue('unknown', '未知の小物: ' + acc.category); return null; }
  const v = accessoryValues(acc);
  for (const u of v.unknown) ctx.issue('unknown', `「${t.labelJa}」の未知の値: ${u.id}`);
  const by = (role) => v.active.filter((e) => e.axis.role === role);
  const garment = acc.attachedTo ? ctx.outfit.garments.find((g) => g.iid === acc.attachedTo) : null;
  const color = colorText(resolveColor(ctx.outfit, garment, acc.color), ctx.includeHex);
  if (acc.color && !color) ctx.issue('color', `小物「${t.labelJa}」の連動先の色が空のため、色を出力していません`);
  // 2つ目の色：表示条件（showWhen）を満たさないときは休止。赤系を出さない色（noRed）は、赤系なら出力しない
  const color2On = !!t.color2 && (!t.color2.showWhen || axisActive(acc, { showWhen: t.color2.showWhen }));
  const res2 = color2On ? resolveColor(ctx.outfit, garment, acc.color2) : null;
  const red2 = !!(t.color2 && t.color2.noRed && isRedLikeColor(res2));
  const color2 = color2On && !red2 ? colorText(res2, ctx.includeHex) : '';
  if (color2On && acc.color2 && !res2) ctx.issue('color', `小物「${t.labelJa}」の${t.color2.labelJa}の連動先が空のため、出力していません`);
  if (red2) ctx.issue('color', `小物「${t.labelJa}」の${t.color2.labelJa}は赤系のため出力していません（赤十字標章と混同されるため）`);
  const mat = t.material === false ? { mod: '', suffix: '' } : materialForm(resolveMaterial(garment, acc.material));
  const pattern = t.pattern ? patternSuffix(acc.patterns) : '';
  const nounOpt = by('noun')[0];
  let base = nounOpt ? nounOpt.opt.en : t.head;
  const pairSingle = t.side && t.side.mode === 'pair' && (acc.side === 'left' || acc.side === 'right');
  if (pairSingle) base = singularizeLastWord(base);
  const sideWord = t.side && t.side.mode === 'single' && acc.side ? acc.side + ' ' : '';
  let sideUsed = false;
  const positions = by('position').map((e) => { if (e.opt.at.includes('{side}')) sideUsed = true; return e.opt.at.replace('{side}', sideWord); });
  if (sideWord && !sideUsed) positions.push(`on the ${acc.side} ${t.side.noun}`);
  if (pairSingle) positions.push(`on the ${acc.side} ${t.side.noun}`);
  const gem = by('gem')[0];
  const gemPhrase = gem ? 'set with ' + withArticle(join(t.color2 && t.color2.apply === 'gem' ? color2 : '', gem.opt.en))
    : (t.color2 && t.color2.apply === 'gem' && color2 ? 'set with ' + withArticle(color2 + ' gemstone') : '');
  const lens = t.color2 && t.color2.apply === 'lens' && color2 ? `with ${color2} lenses` : '';
  let attach = '';
  if (garment && t.attach) {
    const loc = acc.location ? getLocation(acc.location) : null;
    const anchor = ctx.anchor(garment);
    attach = t.attach.en.replace('{where}', loc && t.attach.locations && !loc.noArticle ? `${loc.promptEn} of the ${anchor}` : anchor);
  }
  // 印（ナースキャップの十字）：無地は芯の前に plain、十字ありは {color} に印の色を入れる
  const marks = by('mark');
  const markMods = marks.map((e) => e.opt.mod).filter(Boolean);
  const markSuffix = marks.map((e) => e.opt.suffix ? e.opt.suffix.replace('{color}', t.color2 && t.color2.apply === 'mark' && color2 ? color2 + ' ' : '') : '').filter(Boolean);
  // 英語の形容詞の順：大きさ・形（修飾語）→ 色 → 素材 → 名詞
  const head = join(...[...markMods, ...by('mod').map((e) => e.opt.mod)].filter((m) => !modInNoun(m, base)), color, mat.mod, base);
  const tail = [mat.suffix, pattern, ...by('suffix').map((e) => e.opt.suffix), ...markSuffix, gemPhrase, lens, ...positions, attach].filter(Boolean).join(' ');
  const text = join(head, tail);
  // 小物の装飾は小物の句の中に入るので、位置の句は配置（縁取り等）を選んだときだけ付ける
  const decos = (acc.decorations || []).map((d) => decorationPhrase(ctx, garment, d, { partHead: d.arrangement ? base : null, host: { inst: acc, garment } })).filter(Boolean);
  const plural = !pairSingle && /s$/.test(base) && !/ss$/.test(base);
  const noun = plural || startsWithDeterminer(text) ? text : withArticle(text);
  return {
    tag: decos.length ? text + ' with ' + joinAnd(decos) : text,
    noun: decos.length ? noun + ' decorated with ' + joinAnd(decos) : noun
  };
}
export function accessoryPhrases(outfit, { includeHex = false } = {}) {
  const ctx = makeContext(outfit, includeHex);
  return { list: (outfit.accessories || []).map((a) => ({ iid: a.iid, phrase: accessoryPhrase(ctx, a) })), issues: ctx.issues };
}

/* ---------- 出力形式 ---------- */
export function detailedSentences(outfit, { includeHex = false } = {}) {
  const ctx = makeContext(outfit, includeHex);
  const sentences = [];
  for (const g of outfit.garments) {
    const core = garmentCore(ctx, g);
    if (!core) continue;
    const { items, gdecos } = garmentItems(ctx, g, null);
    const parts = items.map((it) => {
      const base = it.phrase ? it.phrase.noun : withArticleIfCountable(it.partHead);
      return it.decos.length ? base + ' decorated with ' + joinAnd(it.decos) : base;
    });
    let s = core.plural ? core.text : withArticle(core.text);
    if (parts.length) s += ' with ' + joinClear(parts);
    const sub = colorText(resolveColor(outfit, g, g.subColor), includeHex);
    if (sub) s += ', accented in ' + sub;
    if (gdecos.length) s += ', adorned with ' + joinAnd(gdecos);
    const layer = layeringClauses(ctx, g);
    if (layer.length) s += ', ' + joinAnd(layer);
    sentences.push(capitalize(tidy(s)).replace(/[.,\s]+$/, '') + '.');
  }
  const accs = (outfit.accessories || []).map((a) => accessoryPhrase(ctx, a)).filter(Boolean).map((p) => p.noun);
  if (accs.length) {
    const body = joinClear(accs);
    sentences.push(capitalize(tidy(sentences.length ? 'paired with ' + body : body)).replace(/[.,\s]+$/, '') + '.');
  }
  return { sentences, issues: ctx.issues };
}
export function detailed(outfit, opts) { return detailedSentences(outfit, opts).sentences.join(' '); }

/** 短縮版：衣装が1着なら句を並べ、複数なら各句に所属する衣装名を付ける（"blouse with black lace cuffs"） */
export function short(outfit, { includeHex = false } = {}) {
  const ctx = makeContext(outfit, includeHex);
  const multi = outfit.garments.length > 1;
  const tags = [];
  for (const g of outfit.garments) {
    const core = garmentCore(ctx, g);
    if (!core) continue;
    const anchor = ctx.anchor(g);
    const { items, gdecos } = garmentItems(ctx, g, null); // 所属は先頭の衣装名（anchor）で示すので位置には付けない
    const list = [];
    for (const it of items) {
      if (it.phrase) list.push(it.phrase.tag);
      list.push(...it.decos);
    }
    const sub = colorText(resolveColor(outfit, g, g.subColor), includeHex);
    if (sub) list.push(sub + ' accents');
    list.push(...gdecos);
    const layer = layeringClauses(ctx, g);
    if (!multi) { tags.push(core.text, ...list, ...layer.map((l) => core.head + ' ' + l)); continue; }
    if (list.length) {
      tags.push(core.text + ' with ' + list[0]);
      for (const x of list.slice(1)) tags.push(anchor + ' with ' + x);
    } else tags.push(core.text);
    for (const l of layer) tags.push(anchor + ' ' + l);
  }
  for (const a of outfit.accessories || []) { const p = accessoryPhrase(ctx, a); if (p) tags.push(p.tag); }
  return tidy(tags.join(', ')).replace(/[.,\s]+$/, '');
}

export function markdown(outfit, { includeHex = false } = {}) {
  const ctx = makeContext(outfit, includeHex);
  const sentences = detailedSentences({ ...outfit, accessories: [] }, { includeHex }).sentences;
  const accs = (outfit.accessories || []).map((a) => accessoryPhrase(ctx, a)).filter(Boolean);
  if (!sentences.length && !accs.length) return '';
  const lines = [];
  if (sentences.length) lines.push('## Outfit', ...sentences.map((s) => '- ' + s));
  if (accs.length) lines.push('## Accessories', ...accs.map((p) => '- ' + capitalize(tidy(p.noun)) + '.'));
  if (includeHex) {
    const pal = PALETTE_ROLES.map((r) => {
      const v = outfit.palette[r];
      if (!v || !v.hex) return null;
      const c = v.colorId ? getColor(v.colorId) : null;
      return `- ${capitalize(r)}: ${c ? c.promptEn + ' ' : ''}(${v.hex})`;
    }).filter(Boolean);
    if (pal.length) lines.push('## Palette', ...pal);
  }
  return lines.join('\n');
}

/* ---------- 日本語構造一覧 ---------- */
const ROLE_JA = { primary: '主色', secondary: '副色', accent: '差し色', metal: '金属色', gem: '宝石色', main: '主色', sub: '副色', color: '色', color2: '2つ目の色' };
function colorJa(outfit, garment, ref, host = null) {
  if (!ref) return '';
  const res = resolveColor(outfit, garment, ref, { host });
  const name = res ? [res.color && res.color.labelJa, res.hex].filter(Boolean).join(' ') : '（連動先が未設定）';
  if (ref.mode === 'inherit') return `${name}（${ref.scope === 'set' ? 'セットの' + ROLE_JA[ref.role] : ref.scope === 'host' ? '取り付け先の色' : '衣装の' + ROLE_JA[ref.role]}と連動）`;
  return name;
}
function materialJa(garment, ref, host = null) {
  if (!ref) return '';
  const m = resolveMaterial(garment, ref, { host });
  if (ref.mode === 'inherit') return `${m ? m.labelJa : '（継承元の素材が未設定）'}（${ref.scope === 'host' ? '取り付け先' : '衣装'}と同じ）`;
  return m ? m.labelJa : '';
}
function decoJa(outfit, garment, d, host = null) {
  const def = getDecoration(d.catalogId);
  const bits = [def ? def.labelJa : '種類未選択'];
  const meta = [d.location && getLocation(d.location)?.labelJa, d.arrangement && getArrangement(d.arrangement)?.labelJa].filter(Boolean).join('・');
  if (meta) bits.push(`（${meta}）`);
  const c = colorJa(outfit, garment, d.color, host);
  if (c) bits.push(' 色：' + c);
  const m = materialJa(garment, d.material, host);
  if (m) bits.push(' 素材：' + m);
  return bits.join('');
}
export function partSummaryJa(part) {
  const pt = getPartType(part.type);
  const v = partValues(part);
  const labels = v.active.map((e) => (e.axis.role === 'sub' ? e.axis.labelJa + '：' : '') + e.opt.labelJa);
  return { label: pt ? pt.labelJa : part.type, side: part.side === 'left' ? '左' : part.side === 'right' ? '右' : '', values: labels };
}
export function japaneseStructure(outfit) {
  const lines = [];
  outfit.garments.forEach((g, i) => {
    const e = getGarment(g.catalogId);
    const { layer, confirmed } = effectiveLayer(g);
    lines.push(`衣装${i + 1}：${e ? e.labelJa : '（未知の衣装）'}${layer ? `［${layer.labelJa}${confirmed ? '' : '・カタログ既定'}］` : ''}`);
    const attrs = [];
    const c = colorJa(outfit, g, g.color); if (c) attrs.push('色：' + c);
    const sc = colorJa(outfit, g, g.subColor); if (sc) attrs.push('副色：' + sc);
    const m = materialJa(g, g.material); if (m) attrs.push('素材：' + m);
    if (g.patterns && g.patterns.length) attrs.push('柄：' + g.patterns.map((id) => getPattern(id)?.labelJa).filter(Boolean).join('・'));
    if (g.fit) attrs.push('シルエット：' + (getFit(g.fit)?.labelJa || g.fit));
    if (g.length) attrs.push('丈：' + (getLength(g.length)?.labelJa || g.length));
    if (attrs.length) lines.push('　' + attrs.join('／'));
    for (const p of g.parts) {
      const s = partSummaryJa(p);
      const more = [s.values.join('・') || '（形を未設定）'];
      const pc = colorJa(outfit, g, p.color); if (pc) more.push('色：' + pc);
      const pm = materialJa(g, p.material); if (pm) more.push('素材：' + pm);
      lines.push(`　├ ${s.label}${s.side ? `（${s.side}）` : ''}：${more.join('／')}`);
      for (const d of p.decorations || []) lines.push('　│　└ 装飾：' + decoJa(outfit, g, d, { inst: p, garment: g }));
    }
    for (const d of g.decorations || []) lines.push('　├ 装飾：' + decoJa(outfit, g, d));
    if (g.dormant.length) lines.push('　（休止中のパーツ ' + g.dormant.length + '件）');
  });
  const accs = outfit.accessories || [];
  if (accs.length) lines.push('小物');
  for (const a of accs) {
    const t = getAccessoryType(a.category);
    const v = accessoryValues(a);
    const garment = a.attachedTo ? outfit.garments.find((g) => g.iid === a.attachedTo) : null;
    const bits = [v.active.map((e) => e.opt.labelJa).join('・') || '（種類は未設定）'];
    const sideJa = { both: '', left: '左', right: '右' }[a.side] || '';
    if (sideJa) bits.push('左右：' + sideJa);
    const c = colorJa(outfit, garment, a.color); if (c) bits.push((t && t.color ? t.color.labelJa : '色') + '：' + c);
    const c2on = t && t.color2 && (!t.color2.showWhen || axisActive(a, { showWhen: t.color2.showWhen }));
    const c2 = c2on ? colorJa(outfit, garment, a.color2) : '';
    if (c2) bits.push(t.color2.labelJa + '：' + c2 + (t.color2.noRed && isRedLikeColor(resolveColor(outfit, garment, a.color2)) ? '（赤系のため出力しません）' : ''));
    const m = materialJa(garment, a.material); if (m) bits.push('素材：' + m);
    if (garment) bits.push('取り付け先：' + (getGarment(garment.catalogId)?.labelJa || '') + (a.location ? '（' + (getLocation(a.location)?.labelJa || '') + '）' : ''));
    lines.push(`　├ ${t ? t.labelJa : a.category}：${bits.join('／')}`);
    for (const d of a.decorations || []) lines.push('　│　└ 装飾：' + decoJa(outfit, garment, d, { inst: a, garment }));
  }
  return lines.join('\n');
}

/** 衣装の核（冠詞なし）の英語。警告で「英文で区別できない衣装」を見つけるのに使う */
export function garmentCoreText(outfit, g) {
  const ctx = makeContext(outfit, false);
  const c = garmentCore({ ...ctx, issue: () => {} }, g);
  return c ? c.text : null;
}
export function issues(outfit) {
  return detailedSentences(outfit).issues;
}
export { words, startsWithDeterminer };
