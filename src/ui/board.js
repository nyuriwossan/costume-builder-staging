/* 裁断台：衣装カード・待ち針（未設定の部位）・札（設定済みの部位）・衣装直下の装飾 */
import { h, button } from './dom.js';
import { catalog, getGarment, getPartType, getAccessoryType, partTypesFor, getDecoration, getLocation, getArrangement, getMaterial, getFit, getLength } from '../catalog/index.js';
import { resolveColor, resolveMaterial, effectiveLayer, accessoryValues } from '../model/resolve.js';
import { activeWarnings, keptWarnings } from '../model/warnings.js';
import { partSummaryJa } from '../gen/compose.js';
import * as O from '../model/ops.js';
import { swatchStyle } from './widgets.js';
import { clone } from '../model/schema.js';
import { openSave } from './library.js';

const AREA_ORDER = catalog.partAreas.map((a) => a.id);
const TYPE_ORDER = catalog.partTypes.map((p) => p.id);
const byAnatomy = (a, b) => {
  const pa = getPartType(a), pb = getPartType(b);
  return (AREA_ORDER.indexOf(pa.group) - AREA_ORDER.indexOf(pb.group)) || (TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
};
const SIDE_JA = { left: '左', right: '右' };

function colorInfo(app, g, ref) {
  const r = resolveColor(app.store.get(), g, ref);
  if (!ref) return null;
  const hex = r && (r.hex || (r.color && r.color.hex));
  const name = r ? [r.color && r.color.labelJa, r.hex && !r.color ? r.hex : null].filter(Boolean).join('') : '連動先が未設定';
  return { hex, name: ref.mode === 'inherit' ? name + '（連動）' : name };
}
const dot = (hex) => h('i', { class: 'dot', style: swatchStyle(hex), 'aria-hidden': 'true' });

function decoLabel(d) {
  const def = getDecoration(d.catalogId);
  const where = [d.location && getLocation(d.location)?.labelJa, d.arrangement && getArrangement(d.arrangement)?.labelJa].filter(Boolean).join('・');
  return { name: def ? def.labelJa : '種類未選択', where };
}

function partTag(app, g, part, gi) {
  const pt = getPartType(part.type);
  const s = partSummaryJa(part);
  const c = colorInfo(app, g, part.color);
  const m = resolveMaterial(g, part.material);
  const decos = part.decorations || [];
  const side = SIDE_JA[part.side] ? `（${SIDE_JA[part.side]}${part.pairId ? '' : 'のみ'}）` : '';
  const k = `tag:${part.iid}`;
  const decoText = decos.length ? `装飾 ${decos.length}：${decos.slice(0, 2).map((d) => decoLabel(d).name).join('、')}${decos.length > 2 ? ' ほか' : ''}` : '';
  return button([
    h('em', { text: (pt ? pt.labelJa : part.type) + side }),
    h('b', { text: s.values.join('・') || '形は未設定' }),
    c || m ? h('span', { class: 'tag-meta' }, c ? [dot(c.hex), c.name] : null, m ? (c ? '／' : '') + m.labelJa : null) : null,
    decoText ? h('span', { class: 'tag-deco', text: decoText }) : null
  ], () => app.openEditor({ kind: 'part', gIid: g.iid, draft: clone(part), isNew: false }, k), {
    class: 'tag' + (app.ui.editor && app.ui.editor.draft && app.ui.editor.draft.iid === part.iid ? ' is-editing' : ''), 'data-k': k,
    'aria-label': `衣装${gi + 1}の${pt ? pt.labelJa : ''}${side}：${s.values.join('・') || '形は未設定'}${c ? '、色 ' + c.name : ''}${decoText ? '、' + decoText : ''}。編集する`
  });
}
function pin(app, g, type, side, label) {
  const pt = getPartType(type);
  const k = `pin:${g.iid}:${type}:${side}`;
  return button([h('span', { class: 'pin-plus', 'aria-hidden': 'true', text: '＋' }), h('span', { text: label || pt.labelJa })],
    () => app.openEditor({ kind: 'part', gIid: g.iid, draft: O.newPartDraft(type, side), isNew: true }, k),
    { class: 'pin', 'data-k': k, 'aria-label': `${label || pt.labelJa}を追加` });
}

function garmentCard(app, g, gi, total) {
  const o = app.store.get();
  const entry = getGarment(g.catalogId);
  const folded = !!app.ui.folded[g.iid];
  const { layer, confirmed } = effectiveLayer(g);
  const gIds = new Set([g.iid, ...g.parts.map((p) => p.iid), ...g.decorations.map((d) => d.iid)]);
  const gw = activeWarnings(o).filter((w) => w.targets.some((t) => gIds.has(t)));
  const c = colorInfo(app, g, g.color);
  const mat = resolveMaterial(g, g.material);
  const name = entry ? entry.labelJa : '（不明な衣装）';
  const head = h('div', { class: 'g-head' },
    h('span', { class: 'g-no', text: `衣装 ${gi + 1}` }),
    h('h2', { class: 'g-name' }, name, entry && entry.ensemble ? h('span', { class: 'layer', text: 'セット衣装' }) : null,
      layer ? h('span', { class: 'layer', title: confirmed ? '確定した層' : 'カタログ既定の層', text: layer.labelJa + (confirmed ? '' : '（既定）') }) : null,
      ...o.layering.filter((r) => r.over === g.iid).map((r) => { const u = o.garments.find((x) => x.iid === r.under); return u ? h('span', { class: 'layer layer--rel', text: `${(getGarment(u.catalogId) || {}).labelJa}の上` }) : null; })),
    gw.length ? button(`確認 ${gw.length}`, () => app.openEditor({ kind: 'warnings' }, `card:${g.iid}:warn`), { class: 'g-warn', 'data-k': `card:${g.iid}:warn`, 'aria-label': `${name}の確認事項 ${gw.length}件を見る` }) : null,
    button(folded ? 'ひらく' : 'たたむ', () => app.setUi({ folded: { ...app.ui.folded, [g.iid]: !folded } }),
      { class: 'g-fold', 'aria-expanded': String(!folded), 'aria-controls': 'body-' + g.iid, 'data-k': `card:${g.iid}:fold`, 'aria-label': `${name}を${folded ? 'ひらく' : 'たたむ'}` }),
    button('⋯', () => app.openEditor({ kind: 'menu', gIid: g.iid }, `card:${g.iid}:menu`),
      { class: 'g-menu', 'aria-label': `${name}の操作（変更・複製・削除・並べ替え）`, 'data-k': `card:${g.iid}:menu` }));

  const card = h('article', { class: 'garment' + (folded ? ' is-folded' : '') + (app.ui.activeGarment === g.iid ? ' is-active' : ''), 'data-garment': g.iid, 'aria-label': `衣装${gi + 1} ${name}` }, head);
  const partsCount = g.parts.length, decoCount = g.decorations.length + g.parts.reduce((n, p) => n + (p.decorations || []).length, 0);
  if (folded) {
    card.appendChild(h('p', { class: 'fold-summary' },
      [c ? c.name : null, mat ? mat.labelJa : null, g.length ? getLength(g.length)?.labelJa : null].filter(Boolean).join('／') || '色・素材は未設定',
      `　部位 ${partsCount}・装飾 ${decoCount}`));
    return card;
  }
  const body = h('div', { class: 'g-body', id: 'body-' + g.iid });
  // ベース札
  const baseMeta = [mat && mat.labelJa, g.fit && getFit(g.fit)?.labelJa, g.length && getLength(g.length)?.labelJa].filter(Boolean);
  const sub = colorInfo(app, g, g.subColor);
  const baseBtn = button([
    h('strong', { text: name }),
    h('span', { class: 'sw' }, c ? dot(c.hex) : null, sub ? dot(sub.hex) : null),
    h('span', { class: 'base-meta', text: baseMeta.join('\n') || (c ? '' : '色・素材を設定') }),
    h('span', { class: 'base-edit', text: '衣装を編集' })
  ], () => app.openEditor({ kind: 'garment', gIid: g.iid, draft: clone(g) }, `card:${g.iid}:base`),
  { class: 'base', 'data-k': `card:${g.iid}:base`, 'aria-label': `${name}の色・素材・丈を編集${c ? '（色 ' + c.name + '）' : ''}` });

  const types = partTypesFor(g.catalogId);
  const present = new Set(g.parts.map((p) => p.type));
  const showMore = !!app.ui.moreOpen[g.iid];
  const visibleTypes = [...new Set([...types.core, ...g.parts.map((p) => p.type), ...(showMore ? types.more : [])])]
    .filter((t) => getPartType(t)).sort(byAnatomy);
  const items = [];
  for (const t of visibleTypes) {
    const parts = g.parts.filter((p) => p.type === t).sort((a, b) => ({ both: 0, left: 1, right: 2 }[a.side] - { both: 0, left: 1, right: 2 }[b.side]));
    if (!parts.length) { items.push(pin(app, g, t, 'both')); continue; }
    for (const p of parts) items.push(partTag(app, g, p, gi));
    const sides = parts.map((p) => p.side);
    if (!sides.includes('both') && getPartType(t).sideCapable) {
      for (const sd of ['left', 'right']) if (!sides.includes(sd)) items.push(pin(app, g, t, sd, `${SIDE_JA[sd]}の${getPartType(t).labelJa}`));
    }
  }
  const hiddenMore = types.more.filter((t) => !present.has(t));
  if (hiddenMore.length || showMore) {
    items.push(button(showMore ? 'ほかの部位を隠す' : `ほかの部位（${hiddenMore.length}）`, () => app.setUi({ moreOpen: { ...app.ui.moreOpen, [g.iid]: !showMore } }),
      { class: 'more-pins', 'aria-expanded': String(showMore), 'data-k': `card:${g.iid}:more` }));
  }
  const grid = h('div', { class: 'pins' + (items.length < 4 ? ' pins--few' : '') }, baseBtn, ...items);
  body.appendChild(grid);
  // 衣装直下の装飾
  const DECO_FOLD = 6, DECO_PEEK = 4;
  const decoOpen = !!(app.ui.decoOpen || {})[g.iid];
  const gdecos = g.decorations;
  const shownDecos = gdecos.length > DECO_FOLD && !decoOpen ? gdecos.slice(0, DECO_PEEK) : gdecos;
  const decoRow = h('div', { class: 'g-deco' },
    gdecos.length ? h('h3', { class: 'g-deco-title', text: `この衣装の装飾（${gdecos.length}）` }) : h('h3', { class: 'visually-hidden', text: name + 'の装飾' }),
    ...shownDecos.map((d) => {
      const l = decoLabel(d), dc = colorInfo(app, g, d.color);
      const k = `deco:${d.iid}`;
      return button([h('b', { text: l.name }),
        l.where || dc ? h('span', { class: 'tag-meta' }, dc ? [dot(dc.hex), dc.name] : null, l.where ? (dc ? '／' : '') + l.where : null) : null],
      () => app.openEditor({ kind: 'deco', target: { garment: g.iid }, draft: clone(d), isNew: false }, k),
      { class: 'tag tag--deco', 'data-k': k, 'aria-label': `${name}の装飾：${l.name}${l.where ? '（' + l.where + '）' : ''}。編集する` });
    }),
    gdecos.length > DECO_FOLD ? button(decoOpen ? '装飾をたたむ' : `残り ${gdecos.length - DECO_PEEK}件の装飾を表示`, () => app.setUi({ decoOpen: { ...(app.ui.decoOpen || {}), [g.iid]: !decoOpen } }),
      { class: 'more-pins more-pins--wide', 'aria-expanded': String(decoOpen), 'data-k': `card:${g.iid}:decomore` }) : null,
    button([h('span', { class: 'pin-plus', 'aria-hidden': 'true', text: '＋' }), h('span', { text: 'この衣装に装飾' })],
      () => app.openEditor({ kind: 'deco', target: { garment: g.iid }, draft: O.newDecorationDraft(), isNew: true }, `card:${g.iid}:adddeco`),
      { class: 'pin pin--wide', 'data-k': `card:${g.iid}:adddeco`, 'aria-label': `${name}に装飾を追加` }));
  body.appendChild(decoRow);
  if (g.dormant.length) {
    body.appendChild(h('p', { class: 'dormant-note' }, `休止中のパーツ ${g.dormant.length}件（ベースに合わないため出力していません）`,
      button('確認する', () => app.openEditor({ kind: 'dormant', gIid: g.iid }, `card:${g.iid}:dormant`), { class: 'btn btn--sm', 'data-k': `card:${g.iid}:dormant` })));
  }
  card.appendChild(body);
  void total;
  return card;
}

function paletteStrip(app) {
  const pal = app.store.get().palette;
  const set = catalog.colorRoles.filter((r) => pal[r.id]);
  return button([h('span', { class: 'strip-label', text: 'セットの配色' }),
    set.length ? set.map((r) => { const v = pal[r.id]; const c = v.colorId && catalog.colors.find((x) => x.id === v.colorId); return h('span', { class: 'strip-item' }, dot(v.hex || (c && c.hex)), r.labelJa); })
      : h('span', { class: 'strip-empty', text: '未設定（衣装やパーツの色を連動させる元になります）' })],
  () => app.openEditor({ kind: 'palette', draft: clone(pal) }, 'board:palette'), { class: 'palette-strip', 'data-k': 'board:palette', 'aria-label': 'セットの配色を編集' });
}

/* 小物の札 */
function accessoryTag(app, a) {
  const o = app.store.get();
  const t = getAccessoryType(a.category);
  const v = accessoryValues(a);
  const g = a.attachedTo ? o.garments.find((x) => x.iid === a.attachedTo) : null;
  const c = colorInfo(app, g, a.color);
  const sideJa = { both: '', left: '左', right: '右' }[a.side] || '';
  const values = v.active.filter((e) => e.axis.role !== 'position').map((e) => e.opt.labelJa);
  const where = [sideJa, ...v.active.filter((e) => e.axis.role === 'position').map((e) => e.opt.labelJa), g ? `${(getGarment(g.catalogId) || {}).labelJa}に取り付け` : ''].filter(Boolean).join('・');
  const decos = a.decorations || [];
  const k = 'acc:' + a.iid;
  return button([
    h('em', { text: t ? t.labelJa : a.category }),
    h('b', { text: values.join('・') || '種類は未設定' }),
    c || where ? h('span', { class: 'tag-meta' }, c ? [dot(c.hex), c.name] : null, where ? (c ? '／' : '') + where : null) : null,
    decos.length ? h('span', { class: 'tag-deco', text: `装飾 ${decos.length}：${decos.slice(0, 2).map((d) => decoLabel(d).name).join('、')}${decos.length > 2 ? ' ほか' : ''}` }) : null
  ], () => app.openEditor({ kind: 'acc', draft: clone(a), isNew: false }, k), {
    class: 'tag tag--acc', 'data-k': k, 'aria-label': `小物：${t ? t.labelJa : ''} ${values.join('・')}${where ? '（' + where + '）' : ''}。編集する`
  });
}
function accessoryTray(app) {
  const o = app.store.get();
  const accs = o.accessories || [];
  return h('section', { class: 'tray', 'aria-label': '小物' },
    h('div', { class: 'g-head' }, h('h2', { class: 'g-name', text: `小物${accs.length ? `（${accs.length}）` : ''}` })),
    h('div', { class: 'tray-items' }, ...accs.map((a) => accessoryTag(app, a)),
      button([h('span', { class: 'pin-plus', 'aria-hidden': 'true', text: '＋' }), h('span', { text: '小物を追加' })],
        () => app.openEditor({ kind: 'accpick' }, 'board:addacc'), { class: 'pin pin--wide', 'data-k': 'board:addacc', 'aria-label': '小物を追加' })));
}

export function renderBoard(app) {
  const o = app.store.get();
  const act = activeWarnings(o), kept = keptWarnings(o);
  return [
    h('h1', { class: 'visually-hidden', tabindex: '-1', text: '裁断台' }),
    paletteStrip(app),
    h('div', { class: 'board-tools' },
      button('衣装セットを保存', () => openSave(app, { kind: 'outfit' }, 'board:libsave'), { class: 'btn tool-btn', 'data-k': 'board:libsave', disabled: !o.garments.length }),
      button('ライブラリ', () => app.go('library'), { class: 'btn tool-btn', 'data-k': 'board:library' }),
      o.garments.length > 1 ? button(`重ね着の確認（${o.layering.length}）`, () => app.openEditor({ kind: 'layerall' }, 'board:layers'), { class: 'btn tool-btn', 'data-k': 'board:layers' }) : null,
      act.length || kept.length ? button(act.length ? `確認事項 ${act.length}件` : '確認事項なし（維持中あり）', () => app.openEditor({ kind: 'warnings' }, 'board:warn'),
        { class: 'btn tool-btn' + (act.some((w) => w.severity === 'warning') ? ' tool-btn--warn' : ''), 'data-k': 'board:warn' }) : null),
    o.garments.length ? null : h('p', { class: 'empty', text: 'まだ衣装がありません。下の「＋ 衣装を追加」からベースを選んでください。' }),
    ...o.garments.map((g, i) => garmentCard(app, g, i, o.garments.length)),
    h('div', { class: 'set-actions' },
      button([h('span', { class: 'pin-plus', 'aria-hidden': 'true', text: '＋' }), '衣装を追加'], () => app.go('pick', { pick: { query: '', group: null, style: null, mode: 'add' } }), { class: 'btn btn--add', 'data-k': 'board:add' })),
    accessoryTray(app)
  ];
}

export function renderOutline(app) {
  const o = app.store.get();
  return [
    h('h2', { class: 'outline-title', text: '衣装セットの構成' }),
    h('p', { class: 'field-note', text: '並び順は一覧の表示順です。重ね着の関係は変わりません。' }),
    h('ol', { class: 'ol' }, o.garments.map((g, i) => {
      const e = getGarment(g.catalogId);
      const { layer, confirmed } = effectiveLayer(g);
      return h('li', { class: app.ui.activeGarment === g.iid ? 'is-active' : '' },
        button([h('span', { text: e ? e.labelJa : '不明' }), h('small', { text: layer ? layer.labelJa + (confirmed ? '' : '（既定）') : '' })], () => {
          app.ui.activeGarment = g.iid;
          if (app.ui.folded[g.iid]) app.ui.folded = { ...app.ui.folded, [g.iid]: false };
          app.render();
          const card = document.querySelector(`[data-garment="${g.iid}"]`);
          if (card) { card.scrollIntoView({ block: 'start', behavior: 'smooth' }); card.querySelector('.base, .g-fold').focus({ preventScroll: true }); }
        }, { class: 'ol-item', 'data-k': `ol:${g.iid}` }),
        button('↑', () => app.commit((x) => O.moveGarment(x, g.iid, -1), '並び順を変更'), { class: 'mv', 'aria-label': `${e ? e.labelJa : ''}を上へ`, disabled: i === 0, 'data-k': `ol:${g.iid}:up` }),
        button('↓', () => app.commit((x) => O.moveGarment(x, g.iid, 1), '並び順を変更'), { class: 'mv', 'aria-label': `${e ? e.labelJa : ''}を下へ`, disabled: i === o.garments.length - 1, 'data-k': `ol:${g.iid}:down` }));
    })),
    button('＋ 衣装を追加', () => app.go('pick', { pick: { query: '', group: null, style: null, mode: 'add' } }), { class: 'btn btn--add', 'data-k': 'ol:add' }),
    h('h2', { class: 'outline-title outline-title--gap', text: '小物' }),
    (o.accessories || []).length ? h('ol', { class: 'ol' }, o.accessories.map((a, i) => {
      const t = getAccessoryType(a.category);
      const v = accessoryValues(a).active.find((e) => e.axis.role === 'noun');
      return h('li', {},
        button([h('span', { text: v ? v.opt.labelJa : t ? t.labelJa : '小物' }), h('small', { text: t ? t.labelJa : '' })],
          () => app.openEditor({ kind: 'acc', draft: clone(a), isNew: false }, `ola:${a.iid}`), { class: 'ol-item', 'data-k': `ola:${a.iid}` }),
        button('↑', () => app.commit((x) => O.moveAccessory(x, a.iid, -1), '並び順を変更'), { class: 'mv', 'aria-label': '上へ', disabled: i === 0, 'data-k': `ola:${a.iid}:up` }),
        button('↓', () => app.commit((x) => O.moveAccessory(x, a.iid, 1), '並び順を変更'), { class: 'mv', 'aria-label': '下へ', disabled: i === o.accessories.length - 1, 'data-k': `ola:${a.iid}:down` }));
    })) : h('p', { class: 'field-note', text: 'まだありません。' }),
    button('＋ 小物を追加', () => app.openEditor({ kind: 'accpick' }, 'ol:addacc'), { class: 'btn btn--add', 'data-k': 'ol:addacc' })
  ];
}
export { getMaterial };
