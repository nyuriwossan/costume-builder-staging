/* 編集画面（スマホはボトムシート、PCは右パネル）。
 * 部位・装飾・衣装・小物・配色の編集は下書き（ui.editor.draft）に対して行い、「決定」で初めて設計データへ確定する。
 * キャンセル・閉じる・戻るでは設計データは変わらない。
 * 重ね着・警告の維持は一覧画面からすぐに確定し、通知の「元に戻す」で取り消せる。 */
import { h, button } from './dom.js';
import { chipGroup, segmented, colorField, colorPicker, materialField, patternField, swatchStyle } from './widgets.js';
import { catalog, getGarment, getPartType, getAccessoryType, getDecoration, partLocations, garmentLocations, lengthOptionsFor, getLength,
  getLocation, getArrangement, searchAccessories } from '../catalog/index.js';
import { resolveColor, resolveMaterial, partValues, axisActive, effectiveLayer } from '../model/resolve.js';
import { partSummaryJa } from '../gen/compose.js';
import { activeWarnings, keptWarnings, warningsFor } from '../model/warnings.js';
import * as O from '../model/ops.js';
import { clone } from '../model/schema.js';
import { openSave, openPick, openUse, savedOf, librarySheetAlive } from './library.js';
import { partEntryFits } from '../library/reuse.js';
import { filterEntries, sortEntries, entrySummary } from '../library/query.js';

const SIDE_JA = { both: '', left: '（左）', right: '（右）' };

/* スクロールする本体に、編集中の対象ごとの目印（data-scroll-k）を付ける。
 * 選択肢を押して描き直しても同じ対象ならスクロール位置を保ち、別の画面へ移ったときだけ先頭から表示する。 */
function scrollKey(app) {
  const e = app.ui.editor || {};
  const id = (e.sub && e.sub.draft && e.sub.draft.iid) || (e.draft && e.draft.iid) || e.gIid || '';
  return ['ed', e.kind, e.sub ? 'sub' : 'main', id].join(':');
}
function shell(app, { title, crumb, body, actions }) {
  return [
    h('div', { class: 'grab', 'aria-hidden': 'true' }),
    h('div', { class: 'editor', 'data-scroll-k': scrollKey(app) },
      h('h2', { class: 'editor-title', tabindex: '-1', text: title }),
      crumb ? h('p', { class: 'crumb', text: crumb }) : null,
      ...body),
    h('div', { class: 'editor-actions' }, ...actions)
  ];
}
const cancelBtn = (app, label = 'キャンセル') => button(label, () => app.closeEditor(), { class: 'btn', 'data-k': 'ed:cancel' });
const commitBtn = (fn, disabled = false) => button('決定', fn, { class: 'btn btn--ink', 'data-k': 'ed:commit', disabled });
const garmentOf = (app, gIid) => app.store.get().garments.find((g) => g.iid === gIid);
const garmentIndex = (app, gIid) => app.store.get().garments.findIndex((g) => g.iid === gIid);
export const garmentName = (outfit, g) => `衣装${outfit.garments.indexOf(g) + 1} ${(getGarment(g.catalogId) || {}).labelJa || '不明'}`;
const crumbFor = (app, gIid, suffix) => `${garmentName(app.store.get(), garmentOf(app, gIid))} ${suffix}`;

/* 編集中の下書きを変えて再描画する（設計データは変えない） */
const mutate = (app, fn) => { fn(app.ui.editor); app.render(); };
const resetSubUi = (app) => { for (const k of Object.keys(app.ui.expand)) if (/^(deco:|dc|dm|dloc|darr|dqty|dsize)/.test(k)) delete app.ui.expand[k]; };
const uiState = (app) => ({ ui: app.ui.expand, setUi: (patch) => { Object.assign(app.ui.expand, patch); app.render(); } });
const warningNotes = (app, iid) => {
  const ws = warningsFor(app.store.get(), iid);
  return ws.length ? h('div', { class: 'warn-inline' }, ws.map((w) => h('p', { class: 'warn warn--' + w.severity }, h('b', { text: w.titleJa }), w.messageJa))) : null;
};

/** 編集画面の対象がまだ衣装セットにあるか。削除や「元に戻す」で対象が消えたら false。
 *  新規作成中（isNew）のものは保存前なので、取り付け先の衣装・小物があれば有効。 */
export function editorAlive(app) {
  const ed = app.ui.editor;
  if (!ed) return false;
  if (ed.kind.startsWith('lib')) return librarySheetAlive(app, ed);
  const o = app.store.get();
  const hasG = (id) => o.garments.some((g) => g.iid === id);
  const hasA = (id) => (o.accessories || []).some((a) => a.iid === id);
  if (ed.gIid && !hasG(ed.gIid)) return false;
  if (ed.kind === 'part' && !ed.isNew) { const g = o.garments.find((x) => x.iid === ed.gIid); if (!g || !g.parts.some((p) => p.iid === ed.draft.iid)) return false; }
  if (ed.kind === 'acc' && !ed.isNew && !hasA(ed.draft.iid)) return false;
  if (ed.kind === 'deco' && ed.target) {
    if (ed.target.garment && !hasG(ed.target.garment)) return false;
    if (ed.target.accessory && !hasA(ed.target.accessory)) return false;
    if (ed.target.part) { const g = o.garments.find((x) => x.iid === ed.target.garment); if (!g || !g.parts.some((p) => p.iid === ed.target.part)) return false; }
    if (!ed.isNew) { const host = ed.target.accessory ? o.accessories.find((a) => a.iid === ed.target.accessory)
      : ed.target.part ? o.garments.find((x) => x.iid === ed.target.garment).parts.find((p) => p.iid === ed.target.part)
      : o.garments.find((x) => x.iid === ed.target.garment);
    if (!(host.decorations || []).some((d) => d.iid === ed.draft.iid)) return false; }
  }
  return true;
}

export function renderEditor(app) {
  const ed = app.ui.editor;
  if (ed.kind === 'part') return ed.sub ? decorationEditor(app, ed.sub, { nested: ed }) : partEditor(app, ed);
  if (ed.kind === 'acc') return ed.sub ? decorationEditor(app, ed.sub, { nested: ed }) : accessoryEditor(app, ed);
  if (ed.kind === 'deco') return decorationEditor(app, ed, {});
  if (ed.kind === 'garment') return garmentEditor(app, ed);
  if (ed.kind === 'palette') return paletteEditor(app, ed);
  if (ed.kind === 'menu') return garmentMenu(app, ed);
  if (ed.kind === 'basechange') return baseChange(app, ed);
  if (ed.kind === 'dormant') return dormantList(app, ed);
  if (ed.kind === 'rename') return renameEditor(app, ed);
  if (ed.kind === 'accpick') return accessoryPicker(app, ed);
  if (ed.kind === 'layering') return layeringEditor(app, ed);
  if (ed.kind === 'layerall') return layeringOverview(app);
  if (ed.kind === 'warnings') return warningsList(app);
  return [];
}

/* 装飾の一覧（パーツ・小物の編集画面の中） */
function decorationSection(app, ed, g, hostLabel) {
  const decos = ed.draft.decorations || [];
  return h('div', { class: 'field' },
    h('h3', { class: 'field-label', text: `この${hostLabel}の装飾` }),
    decos.length ? h('ul', { class: 'deco-list' }, decos.map((x, i) => decoRow(app, g, x, ed.draft, {
      edit: () => { resetSubUi(app); mutate(app, (e) => { e.sub = { draft: clone(x), isNew: false, index: i }; }); },
      dup: () => mutate(app, (e) => { e.draft.decorations.splice(i + 1, 0, { ...clone(x), iid: O.newDecorationDraft().iid }); }),
      remove: () => mutate(app, (e) => { e.draft.decorations.splice(i, 1); }),
      k: 'pdeco:' + x.iid
    }))) : h('p', { class: 'field-note', text: 'まだ装飾はありません。' }),
    button([h('span', { class: 'pin-plus', 'aria-hidden': 'true', text: '＋' }), `${hostLabel}に装飾を付ける`],
      () => { resetSubUi(app); mutate(app, (e) => { e.sub = { draft: O.newDecorationDraft(), isNew: true }; }); }, { class: 'addline', 'data-k': 'ed:adddeco' }));
}
function decoRow(app, g, x, host, { edit, dup, remove, k }) {
  const def = getDecoration(x.catalogId);
  const where = [x.location && getLocation(x.location)?.labelJa, x.arrangement && getArrangement(x.arrangement)?.labelJa].filter(Boolean).join('・');
  const res = resolveColor(app.store.get(), g, x.color, { host: { inst: host, garment: g } });
  return h('li', { class: 'deco-row' },
    h('i', { class: 'dot', style: swatchStyle(res && (res.hex || res.color?.hex)), 'aria-hidden': 'true' }),
    h('span', { class: 'deco-text' }, h('b', { text: def ? def.labelJa : '種類未選択' }), where ? h('small', { text: where }) : null),
    button('編集', edit, { class: 'btn btn--sm', 'data-k': k + ':edit', 'aria-label': `${def ? def.labelJa : '装飾'}を編集` }),
    button('複製', dup, { class: 'btn btn--sm', 'data-k': k + ':dup', 'aria-label': `${def ? def.labelJa : '装飾'}を複製` }),
    button('外す', remove, { class: 'btn btn--sm btn--danger', 'data-k': k + ':remove', 'aria-label': `${def ? def.labelJa : '装飾'}を外す` }));
}

/* 軸のチップ（パーツ・小物で共用） */
function axisFields(app, def, draft, prefix = 'ax') {
  const { ui, setUi } = uiState(app);
  const out = [];
  for (const axis of def.axes) {
    const k = `${prefix}:${axis.key}`;
    const val = draft.values[axis.key];
    if (!axisActive(draft, axis)) {
      if (val) {
        const opt = axis.options.find((o) => o.id === val);
        const cond = axis.showWhen.in.map((id) => def.axes.find((a) => a.key === axis.showWhen.axis).options.find((o) => o.id === id)?.labelJa).join('・');
        out.push(h('p', { class: 'field-note', text: `${axis.labelJa}：${opt ? opt.labelJa : val}（${cond}のときに有効。値は残っています）` }));
      }
      continue;
    }
    out.push(chipGroup({ k, label: axis.labelJa, options: axis.options, value: val, multi: axis.multi, limit: 10, expanded: !!ui[k],
      onExpand: () => setUi({ [k]: true }),
      onChange: (next) => mutate(app, () => { if (next == null || (Array.isArray(next) && !next.length)) delete draft.values[axis.key]; else draft.values[axis.key] = next; }) }));
  }
  return out;
}

/* ---------- ライブラリへの入口（編集画面の中） ---------- */
function libraryField(...buttons) {
  const list = buttons.filter(Boolean);
  return list.length ? h('div', { class: 'field lib-field' }, h('h3', { class: 'field-label', text: 'ライブラリ' }), h('div', { class: 'lib-field-actions' }, ...list)) : null;
}

/* ---------- パーツ ---------- */
function partEditor(app, ed) {
  const g = garmentOf(app, ed.gIid);
  if (!g) { app.ui.editor = null; return []; }
  const entry = getGarment(g.catalogId);
  const d = ed.draft;
  const pt = getPartType(d.type);
  const merged = pt.mergeIntoGarment || (pt.mergeIntoHead && entry && entry.en === pt.mergeIntoHead);
  const v = partValues(d);
  const { ui, setUi } = uiState(app);
  const saved = savedOf(app, 'part', (e) => e.meta.partType === d.type && partEntryFits(e, g.catalogId).ok);
  const body = [
    ed.isNew && saved.length ? button(`保存した${pt.labelJa}から選ぶ（${saved.length}件）`, () => openPick(app, 'part', { gIid: g.iid, partType: d.type, side: d.side !== 'both' ? d.side : undefined }, null, { back: ed }),
      { class: 'btn btn--wide lib-entry', 'data-k': 'ed:libpick' }) : null,
    h('p', { class: 'field-note', text: '選んだ項目をもう一度押すと、未設定に戻ります。設定しない項目は出力されません。' }), ed.isNew ? null : warningNotes(app, d.iid)];
  if (merged) body.push(h('p', { class: 'field-note', text: 'この部位は衣服名にまとめて出力します（例：wide-leg trousers）。色・素材は「衣装を編集」で設定してください。' }));
  if (v.exclusive) body.push(h('p', { class: 'field-note field-note--strong', text: `「${v.exclusive.opt.labelJa}」を選んでいる間、ほかの項目は休止します（値は残ります）。` }));
  body.push(...axisFields(app, pt, d));
  if (pt.sideCapable) {
    if (d.pairId) body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '左右' }), h('p', { class: 'field-note', text: `左右別に設定しています。いまは${d.side === 'left' ? '左' : '右'}側を編集中です。反対側は別の札から編集できます。` })));
    else body.push(segmented({ k: 'side', label: '左右', value: ed.split ? 'pair' : d.side,
      options: [{ id: 'both', labelJa: '両側共通' }, { id: 'left', labelJa: '左のみ' }, { id: 'right', labelJa: '右のみ' }, { id: 'pair', labelJa: '左右別' }],
      onChange: (s) => mutate(app, (e) => { e.split = s === 'pair'; e.draft.side = s === 'pair' ? 'both' : s; }) }));
    if (ed.split) body.push(h('p', { class: 'field-note', text: '決定すると左右2つの札に分かれ、それぞれ別に編集できます（いまの内容は両方へ写します）。' }));
  }
  if (!merged) {
    body.push(colorField({ k: 'pc', label: pt.colorAxis ? '色（帯・ベルトに付きます）' : '色', value: d.color, allowGarment: true, resolved: resolveColor(app.store.get(), g, d.color), ui, setUi,
      onChange: (c) => mutate(app, (e) => { if (c) e.draft.color = c; else delete e.draft.color; }) }));
    body.push(materialField({ k: 'pm', value: d.material, allowInherit: true, garmentMaterialLabel: resolveMaterial(g, g.material)?.labelJa,
      onChange: (m) => mutate(app, (e) => { if (m) e.draft.material = m; else delete e.draft.material; }) }));
    body.push(patternField({ k: 'pp', value: d.patterns, onChange: (p) => mutate(app, (e) => { e.draft.patterns = p; }) }));
  }
  body.push(decorationSection(app, ed, g, pt.labelJa));
  if (!ed.isNew) body.push(libraryField(
    button('この部位を保存', () => openSave(app, { kind: 'part', gIid: g.iid, pIid: d.iid, draft: clone(d) }, null, { back: ed }), { class: 'btn btn--sm', 'data-k': 'ed:libsave' }),
    saved.length ? button(`保存した${pt.labelJa}に置き換える（${saved.length}件）`, () => openPick(app, 'part', { gIid: g.iid, partType: d.type, side: d.side, replaceIid: d.iid }, null, { back: ed }), { class: 'btn btn--sm', 'data-k': 'ed:libreplace' }) : null));
  const commit = () => {
    const ok = app.commit((o) => {
      if (ed.split) { const [L, R] = O.splitPartSides(ed.draft); return O.commitPartPair(o, ed.gIid, L, R); }
      return O.commitPart(o, ed.gIid, ed.draft);
    }, `${pt.labelJa}を${ed.isNew ? '追加' : '変更'}`);
    if (ok) app.closeEditor();
  };
  const actions = [cancelBtn(app), commitBtn(commit)];
  if (!ed.isNew) actions.unshift(button('この部位を外す', () => {
    const n = (d.decorations || []).length;
    if (app.commit((o) => O.removePart(o, ed.gIid, d.iid), `${pt.labelJa}${n ? `（装飾${n}件を含む）` : ''}を削除`)) app.closeEditor();
  }, { class: 'btn btn--danger', 'data-k': 'ed:remove' }));
  return shell(app, { title: pt.labelJa + SIDE_JA[d.side] + (ed.isNew ? 'を付ける' : ''), crumb: crumbFor(app, ed.gIid, 'の部位'), body, actions });
}

/* ---------- 装飾（衣装直下・パーツ直下・小物直下） ---------- */
const DECO_GROUPS = [...new Set(catalog.decorations.map((d) => d.groupJa || 'その他'))];
function decorationEditor(app, ed, { nested }) {
  const o = app.store.get();
  const isAcc = nested && nested.kind === 'acc';
  const gIid = nested ? (isAcc ? nested.draft.attachedTo : nested.gIid) : ed.target.garment;
  const g = gIid ? garmentOf(app, gIid) : null;
  if (!isAcc && !g) { app.ui.editor = null; return []; }
  const partType = nested && !isAcc ? getPartType(nested.draft.type) : null;
  const accType = isAcc ? getAccessoryType(nested.draft.category) : null;
  const hostLabel = partType ? partType.labelJa : accType ? accType.labelJa : null;
  const host = nested ? { inst: nested.draft, garment: g } : null;
  const d = ed.draft;
  const def = getDecoration(d.catalogId);
  const { ui, setUi } = uiState(app);
  const set = (fn) => { fn(d); app.render(); };
  const q = ui['deco:q'] || '';
  const grp = ui['deco:grp'] || (def ? def.groupJa || 'その他' : DECO_GROUPS[0]);
  const list = q ? catalog.decorations.filter((x) => (x.labelJa + ' ' + x.shortPrompt).toLowerCase().includes(q.toLowerCase().normalize('NFKC')))
    : catalog.decorations.filter((x) => (x.groupJa || 'その他') === grp);
  const locs = accType ? [] : partType ? partLocations(partType.id) : garmentLocations(g.catalogId);
  const hostMat = host ? resolveMaterial(g, host.inst.material) : null;
  const body = [
    def && !ui['deco:pick'] ? h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '種類' }),
      h('p', { class: 'chosen' }, h('b', { text: def.labelJa }), h('span', { class: 'chosen-en', lang: 'en', text: def.shortPrompt }),
        button('種類を変える', () => setUi({ 'deco:pick': true }), { class: 'btn btn--sm', 'data-k': 'deco:change' }))) :
      h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '種類' }),
        def ? h('p', { class: 'chosen' }, '選択中：', h('b', { text: def.labelJa })) : h('p', { class: 'field-note', text: '装飾の種類を選んでください。' }),
        h('label', { class: 'search search--small' }, h('span', { class: 'visually-hidden', text: '装飾を検索' }),
          h('input', { type: 'search', placeholder: '装飾を検索（例：レース、ribbon）', value: q, 'data-k': 'deco:q', oninput: (e) => { ui['deco:q'] = e.target.value; app.render(); } })),
        q ? null : h('div', { class: 'chips chips--tight', role: 'group', 'aria-label': '装飾の分類' }, DECO_GROUPS.map((x) =>
          button(x, () => setUi({ 'deco:grp': x }), { class: 'chip chip--small', 'aria-pressed': String(grp === x), 'data-k': 'deco:grp:' + x }))),
        h('div', { class: 'chips', role: 'group', 'aria-label': '装飾の種類' }, list.map((x) =>
          button(x.labelJa, () => { d.catalogId = x.id; ui['deco:pick'] = false; ui['deco:q'] = ''; app.render(); }, { class: 'chip', 'aria-pressed': String(d.catalogId === x.id), 'data-k': 'deco:t:' + x.id }))),
        q && !list.length ? h('p', { class: 'empty', text: '見つかりませんでした。' }) : null),
    accType ? h('p', { class: 'field-note', text: `「${accType.labelJa}」全体に付きます。` }) :
      chipGroup({ k: 'dloc', label: partType ? `位置（${partType.labelJa}の中）` : '位置', options: locs, value: d.location,
        note: partType ? '選ばない場合は部位全体に付きます。' : null,
        onChange: (x) => set((y) => { if (x) y.location = x; else delete y.location; }) }),
    chipGroup({ k: 'darr', label: '配置', options: catalog.arrangements, value: d.arrangement, onChange: (x) => set((y) => { if (x) y.arrangement = x; else delete y.arrangement; }) }),
    def && def.uncountable ? null : segmented({ k: 'dqty', label: '数量', value: d.quantity || 'none',
      options: [{ id: 'none', labelJa: '指定なし' }, ...catalog.decorationQuantities.map((x) => ({ id: x.id, labelJa: x.labelJa }))],
      onChange: (x) => set((y) => { if (x === 'none') delete y.quantity; else y.quantity = x; }) }),
    segmented({ k: 'dsize', label: '大きさ', value: d.size || 'none',
      options: [{ id: 'none', labelJa: '指定なし' }, ...catalog.decorationSizes.map((x) => ({ id: x.id, labelJa: x.labelJa }))],
      onChange: (x) => set((y) => { if (x === 'none') delete y.size; else y.size = x; }) }),
    colorField({ k: 'dc', value: d.color, allowGarment: !!g, host: hostLabel, resolved: resolveColor(o, g, d.color, { host }), ui, setUi,
      onChange: (c) => set((y) => { if (c) y.color = c; else delete y.color; }) }),
    materialField({ k: 'dm', value: d.material, allowInherit: !!g, garmentMaterialLabel: g && resolveMaterial(g, g.material)?.labelJa,
      host: hostLabel, hostMaterialLabel: hostMat && hostMat.labelJa,
      onChange: (m) => set((y) => { if (m) y.material = m; else delete y.material; }) })
  ];
  const ready = !!d.catalogId;
  const title = (def ? def.labelJa : '装飾') + (ed.isNew ? 'を付ける' : 'を編集');
  const crumb = nested ? (isAcc ? `小物「${accType.labelJa}」の装飾` : crumbFor(app, gIid, `› ${hostLabel}の装飾`)) : crumbFor(app, gIid, 'の装飾');
  const note = ready ? null : h('p', { class: 'field-note', text: '種類を選ぶと決定できます。' });
  if (nested) {
    return shell(app, { title, crumb, body: [...body, note], actions: [
      button('取り消して戻る', () => mutate(app, (e) => { e.sub = null; }), { class: 'btn', 'data-k': 'ed:subcancel' }),
      button('装飾を決定', () => mutate(app, (e) => {
        if (e.sub.isNew) e.draft.decorations.push(clone(d)); else e.draft.decorations[e.sub.index] = clone(d);
        e.sub = null;
      }), { class: 'btn btn--ink', disabled: !ready, 'data-k': 'ed:subcommit' })] });
  }
  const actions = [cancelBtn(app), commitBtn(() => {
    if (app.commit((x) => O.commitDecoration(x, ed.target, d), `${def.labelJa}を${ed.isNew ? '追加' : '変更'}`)) app.closeEditor();
  }, !ready)];
  if (!ed.isNew) {
    actions.unshift(button('外す', () => { if (app.commit((x) => O.removeDecoration(x, ed.target, d.iid), `${def ? def.labelJa : '装飾'}を削除`)) app.closeEditor(); }, { class: 'btn btn--danger', 'data-k': 'ed:remove' }),
      button('複製', () => { if (app.commit((x) => O.duplicateDecoration(x, ed.target, d.iid).outfit, `${def ? def.labelJa : '装飾'}を複製`)) app.closeEditor(); }, { class: 'btn', 'data-k': 'ed:dup' }));
  }
  return shell(app, { title, crumb, body: [...body, note], actions });
}

/* ---------- 小物の選択 ---------- */
function accessoryPicker(app) {
  const { ui, setUi } = uiState(app);
  const q = ui['acc:q'] || '';
  const grp = ui['acc:grp'] || null;
  const results = searchAccessories(q, { group: grp });
  const open = (t, opt) => app.openEditor({ kind: 'acc', draft: O.newAccessoryDraft(t.id, opt ? { [t.axes.find((a) => a.role === 'noun').key]: opt.id } : {}), isNew: true }, 'board:addacc');
  const savedAll = savedOf(app, 'accessory');
  const saved = sortEntries(filterEntries(savedAll, { q, accGroup: grp }), 'updated');
  const ed = app.ui.editor;
  const savedBlock = savedAll.length ? h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `保存した小物（${saved.length}）` }),
    saved.length ? h('ul', { class: 'acc-list' }, saved.slice(0, 4).map((e) => h('li', {},
      button([h('strong', { text: e.name }), h('span', { class: 'card-meta', text: entrySummary(e) + (e.tags.length ? '・' + e.tags.map((x) => '#' + x).join(' ') : '') })],
        () => openUse(app, e, {}, null, { back: ed }), { class: 'pick-card pick-card--row', 'data-k': 'acc:saved:' + e.id })))) : h('p', { class: 'field-note', text: '条件に合う保存した小物はありません。' }),
    saved.length > 4 ? button(`保存した小物をすべて見る（${saved.length}件）`, () => openPick(app, 'accessory', {}, null, { back: ed }), { class: 'btn btn--sm', 'data-k': 'acc:saved:all' }) : null) : null;
  return shell(app, { title: '小物を追加', body: [
    savedBlock,
    h('label', { class: 'search search--small' }, h('span', { class: 'visually-hidden', text: '小物を検索' }),
      h('input', { type: 'search', placeholder: '検索（例：指輪、モノクル、boots）', value: q, 'data-k': 'acc:q', oninput: (e) => { ui['acc:q'] = e.target.value; app.render(); } })),
    h('div', { class: 'chips chips--tight', role: 'group', 'aria-label': '小物の分類' }, [{ id: null, labelJa: 'すべて' }, ...catalog.accessoryGroups].map((x) =>
      button(x.labelJa, () => setUi({ 'acc:grp': x.id }), { class: 'chip chip--small', 'aria-pressed': String(grp === x.id), 'data-k': 'acc:grp:' + x.id }))),
    results.length ? h('ul', { class: 'acc-list' }, results.slice(0, 60).map(({ type: t, option }) => h('li', {},
      button([h('strong', { text: option ? option.labelJa : t.labelJa }),
        h('span', { class: 'card-en', lang: option ? 'en' : 'ja', text: option ? option.en : (t.axes.find((a) => a.role === 'noun') || t.axes[0]).options.slice(0, 4).map((x) => x.labelJa).join('・') + ' ほか' }),
        option ? h('span', { class: 'card-meta', text: t.labelJa }) : null],
      () => open(t, option), { class: 'pick-card pick-card--row', 'data-k': 'acc:item:' + t.id + (option ? ':' + option.id : '') }))))
      : h('p', { class: 'empty', text: '見つかりませんでした。別の言葉で検索してください。' })
  ], actions: [cancelBtn(app, '閉じる')] });
}

/* ---------- 小物の編集 ---------- */
function accessoryEditor(app, ed) {
  const o = app.store.get();
  const d = ed.draft;
  const t = getAccessoryType(d.category);
  const g = d.attachedTo ? garmentOf(app, d.attachedTo) : null;
  const { ui, setUi } = uiState(app);
  const body = [h('p', { class: 'field-note', text: '選んだ項目をもう一度押すと、未設定に戻ります。設定しない項目は出力されません。' }), ed.isNew ? null : warningNotes(app, d.iid)];
  body.push(...axisFields(app, t, d, 'acc'));
  if (t.side) {
    const opts = t.side.mode === 'pair'
      ? [{ id: 'both', labelJa: '両方' }, { id: 'left', labelJa: '左のみ' }, { id: 'right', labelJa: '右のみ' }]
      : [{ id: 'none', labelJa: '指定なし' }, { id: 'left', labelJa: '左' }, { id: 'right', labelJa: '右' }];
    body.push(segmented({ k: 'aside', label: '左右', value: d.side || 'none', options: opts, onChange: (s) => mutate(app, () => { d.side = s === 'none' ? null : s; }) }));
  }
  if (t.attach) {
    body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '取り付け先の衣装' }),
      h('div', { class: 'chips', role: 'group', 'aria-label': '取り付け先の衣装' },
        button('取り付けない', () => mutate(app, () => { delete d.attachedTo; delete d.location; }), { class: 'chip', 'aria-pressed': String(!d.attachedTo), 'data-k': 'aatt:none' }),
        o.garments.map((x) => button(garmentName(o, x), () => mutate(app, () => { d.attachedTo = x.iid; delete d.location; }), { class: 'chip', 'aria-pressed': String(d.attachedTo === x.iid), 'data-k': 'aatt:' + x.iid }))),
      h('p', { class: 'field-note', text: '取り付け先を選ぶと、英文に「どの衣装の」が入ります（例：over the dress）。' })));
    if (g && t.attach.locations) body.push(chipGroup({ k: 'aloc', label: '取り付け位置', options: garmentLocations(g.catalogId).filter((l) => !l.noArticle), value: d.location,
      onChange: (x) => mutate(app, () => { if (x) d.location = x; else delete d.location; }) }));
  }
  body.push(colorField({ k: 'ac', label: t.color.labelJa, metal: !!t.color.metal, value: d.color, allowGarment: !!g, resolved: resolveColor(o, g, d.color), ui, setUi,
    onChange: (c) => mutate(app, () => { if (c) d.color = c; else delete d.color; }) }));
  if (t.color2) {
    // 表示条件（ナースキャップの十字の色は「十字マークあり」のときだけ）。条件外でも値は消さない
    const on = !t.color2.showWhen || axisActive(d, { showWhen: t.color2.showWhen });
    if (on) body.push(colorField({ k: 'ac2', label: t.color2.labelJa, value: d.color2, allowGarment: !!g, resolved: resolveColor(o, g, d.color2), ui, setUi, noRed: !!t.color2.noRed,
      onChange: (c) => mutate(app, () => { if (c) d.color2 = c; else delete d.color2; }) }));
    else if (d.color2) {
      const cond = t.color2.showWhen.in.map((id) => t.axes.find((a) => a.key === t.color2.showWhen.axis).options.find((x) => x.id === id)?.labelJa).join('・');
      body.push(h('p', { class: 'field-note', text: `${t.color2.labelJa}は「${cond}」のときに出力されます（値は残っています）。` }));
    }
  }
  if (t.material !== false) body.push(materialField({ k: 'am', value: d.material, allowInherit: !!g, garmentMaterialLabel: g && resolveMaterial(g, g.material)?.labelJa,
    onChange: (m) => mutate(app, () => { if (m) d.material = m; else delete d.material; }) }));
  if (t.pattern) body.push(patternField({ k: 'ap', value: d.patterns, onChange: (p) => mutate(app, () => { d.patterns = p; }) }));
  if (t.decorations !== false) body.push(decorationSection(app, ed, g, t.labelJa));
  if (!ed.isNew) body.push(libraryField(button('この小物を保存', () => openSave(app, { kind: 'accessory', aIid: d.iid, draft: clone(d) }, null, { back: ed }), { class: 'btn btn--sm', 'data-k': 'ed:libsave' })));
  const label = ((t.axes.find((a) => a.role === 'noun') || { options: [] }).options.find((x) => x.id === d.values.type) || t).labelJa;
  const actions = [cancelBtn(app), commitBtn(() => {
    if (app.commit((x) => O.commitAccessory(x, d), `${label}を${ed.isNew ? '追加' : '変更'}`)) app.closeEditor();
  })];
  if (!ed.isNew) {
    actions.unshift(button('外す', () => { if (app.commit((x) => O.removeAccessory(x, d.iid), `${label}を削除`)) app.closeEditor(); }, { class: 'btn btn--danger', 'data-k': 'ed:remove' }),
      button('複製', () => { if (app.commit((x) => O.duplicateAccessory(x, d.iid).outfit, `${label}を複製`)) app.closeEditor(); }, { class: 'btn', 'data-k': 'ed:dup' }));
  }
  return shell(app, { title: t.labelJa + (ed.isNew ? 'を追加' : 'を編集'), crumb: '小物', body, actions });
}

/* ---------- 衣装（色・素材・柄・シルエット・丈） ---------- */
function garmentEditor(app, ed) {
  const g = garmentOf(app, ed.gIid);
  if (!g) { app.ui.editor = null; return []; }
  const o = app.store.get();
  const entry = getGarment(g.catalogId);
  const d = ed.draft;
  const { ui, setUi } = uiState(app);
  const set = (fn) => { fn(d); app.render(); };
  const lengths = lengthOptionsFor(g.catalogId);
  const { layer, confirmed } = effectiveLayer(g);
  const rel = o.layering.filter((r) => r.over === g.iid || r.under === g.iid).length;
  const body = [
    warningNotes(app, g.iid),
    colorField({ k: 'gc', label: '主色', value: d.color, allowGarment: false, resolved: resolveColor(o, d, d.color), ui, setUi, onChange: (c) => set((x) => { if (c) x.color = c; else delete x.color; }) }),
    colorField({ k: 'gs', label: '副色（差し色として出力）', value: d.subColor, allowGarment: false, resolved: resolveColor(o, d, d.subColor), ui, setUi, onChange: (c) => set((x) => { if (c) x.subColor = c; else delete x.subColor; }) }),
    materialField({ k: 'gm', value: d.material, allowInherit: false, onChange: (m) => set((x) => { if (m) x.material = m; else delete x.material; }) }),
    patternField({ k: 'gp', value: d.patterns, onChange: (p) => set((x) => { x.patterns = p; }) }),
    chipGroup({ k: 'gfit', label: 'シルエット', options: catalog.fits, value: d.fit, limit: 8, expanded: !!ui.gfit, onExpand: () => setUi({ gfit: true }), onChange: (x) => set((y) => { if (x) y.fit = x; else delete y.fit; }) }),
    lengths.length ? chipGroup({ k: 'glen', label: '丈', options: lengths, value: d.length, onChange: (x) => set((y) => { if (x) y.length = x; else delete y.length; }),
      note: d.length && !lengths.some((l) => l.id === d.length) ? `「${getLength(d.length)?.labelJa}」はこの衣装では選べないため休止中です。` : null }) : null,
    h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '重ね着' }),
      h('p', { class: 'field-note', text: `層：${layer ? layer.labelJa : '不明'}${confirmed ? '' : '（カタログ既定）'}。設定済みの重ね着の関係：${rel}件。関係は衣装の「⋯」→「重ね着を設定」から決めます。` }))
  ];
  return shell(app, { title: (entry ? entry.labelJa : '衣装') + 'を編集', crumb: garmentName(o, g), body, actions: [cancelBtn(app),
    commitBtn(() => {
      const patch = {};
      for (const key of ['color', 'subColor', 'material', 'patterns', 'fit', 'length']) patch[key] = d[key] === undefined ? null : d[key];
      if (app.commit((x) => O.updateGarment(x, g.iid, patch), `${entry ? entry.labelJa : '衣装'}を変更`)) app.closeEditor();
    })] });
}

/* ---------- セットの配色 ---------- */
function paletteEditor(app, ed) {
  const { ui, setUi } = uiState(app);
  const body = [h('p', { class: 'field-note', text: '衣装・パーツ・装飾・小物の色を「連動」にすると、ここで決めた色に追従します。個別に指定した色は変わりません。' })];
  for (const role of catalog.colorRoles) {
    const v = ed.draft[role.id];
    const c = v && v.colorId && catalog.colors.find((x) => x.id === v.colorId);
    const open = !!ui['pal:' + role.id];
    body.push(h('div', { class: 'field pal-row' },
      button([h('i', { class: 'dot', style: swatchStyle(v && (v.hex || (c && c.hex))), 'aria-hidden': 'true' }), h('b', { text: role.labelJa }),
        h('span', { text: v ? [c && c.labelJa, v.hex].filter(Boolean).join(' ') : '未設定' })],
      () => setUi({ ['pal:' + role.id]: !open }), { class: 'pal-toggle', 'aria-expanded': String(open), 'data-k': 'pal:' + role.id }),
      open ? colorPicker({ k: 'palc:' + role.id, value: v || {}, metal: role.id === 'metal', ui, setUi, onChange: (nv) => { ed.draft[role.id] = nv.colorId || nv.hex ? nv : null; app.render(); } }) : null,
      open && v ? button('この色を未設定に戻す', () => { ed.draft[role.id] = null; app.render(); }, { class: 'btn btn--sm', 'data-k': 'pal:' + role.id + ':clear' }) : null));
  }
  const savedPal = savedOf(app, 'palette');
  body.push(libraryField(
    button('この配色を保存', () => openSave(app, { kind: 'palette', palette: clone(ed.draft) }, null, { back: ed }), { class: 'btn btn--sm', 'data-k': 'ed:libsave', disabled: !catalog.colorRoles.some((r) => ed.draft[r.id]) }),
    savedPal.length ? button(`保存した配色を適用（${savedPal.length}件）`, () => openPick(app, 'palette', {}, null, { back: ed }), { class: 'btn btn--sm', 'data-k': 'ed:libpick' }) : null));
  return shell(app, { title: 'セットの配色', body, actions: [cancelBtn(app), commitBtn(() => {
    if (app.commit((o) => catalog.colorRoles.reduce((acc, r) => O.setPaletteRole(acc, r.id, ed.draft[r.id]), o), 'セットの配色を変更')) app.closeEditor();
  })] });
}

/* ---------- 衣装の操作メニュー ---------- */
function garmentMenu(app, ed) {
  const o = app.store.get();
  const g = garmentOf(app, ed.gIid);
  if (!g) { app.ui.editor = null; return []; }
  const i = garmentIndex(app, g.iid);
  const name = (getGarment(g.catalogId) || {}).labelJa || '衣装';
  const imp = O.removalImpact(o, g.iid);
  const item = (label, fn, k, cls = '') => button(label, fn, { class: 'menu-item ' + cls, 'data-k': 'menu:' + k, disabled: cls === 'is-disabled' });
  const extra = [imp.relations ? `重ね着の関係${imp.relations}件` : '', imp.attached ? `小物の取り付け${imp.attached}件` : ''].filter(Boolean).join('・');
  return shell(app, { title: name + 'の操作', crumb: garmentName(o, g), body: [h('div', { class: 'menu' },
    item('色・素材・丈を編集', () => app.openEditor({ kind: 'garment', gIid: g.iid, draft: clone(g) }, `card:${g.iid}:menu`), 'edit'),
    item('重ね着を設定', () => app.openEditor({ kind: 'layering', gIid: g.iid }, `card:${g.iid}:menu`), 'layering', o.garments.length < 2 ? 'is-disabled' : ''),
    item('ベースを変更', () => app.go('pick', { pick: { query: '', group: null, style: null, mode: 'change', garment: g.iid } }), 'base'),
    item('複製する（部位・装飾ごと。重ね着の関係は写しません）', () => { if (app.commit((x) => O.duplicateGarment(x, g.iid).outfit, `${name}を複製`)) app.closeEditor(); }, 'dup'),
    item('この衣装をライブラリに保存', () => openSave(app, { kind: 'garment', gIid: g.iid }, `card:${g.iid}:menu`, { back: ed }), 'libsave'),
    item('一覧で上へ', () => { if (app.commit((x) => O.moveGarment(x, g.iid, -1), '並び順を変更')) app.closeEditor(); }, 'up', i === 0 ? 'is-disabled' : ''),
    item('一覧で下へ', () => { if (app.commit((x) => O.moveGarment(x, g.iid, 1), '並び順を変更')) app.closeEditor(); }, 'down', i === o.garments.length - 1 ? 'is-disabled' : ''),
    h('p', { class: 'field-note', text: '並び順は表示上の順序で、重ね着の関係は変わりません。' }),
    item(`削除する（部位${imp.parts}・装飾${imp.decorations}${extra ? '・' + extra + 'も解除' : ''}）`, () => {
      if (app.commit((x) => O.removeGarment(x, g.iid), `${name}（部位${imp.parts}・装飾${imp.decorations}${extra ? '、' + extra : ''}）を削除`)) app.closeEditor();
    }, 'remove', 'menu-item--danger'))], actions: [cancelBtn(app, '閉じる')] });
}

/* ---------- 重ね着（衣装ごと） ---------- */
function layeringEditor(app, ed) {
  const o = app.store.get();
  const g = garmentOf(app, ed.gIid);
  if (!g) { app.ui.editor = null; return []; }
  const nm = (id) => garmentName(o, o.garments.find((x) => x.iid === id));
  const under = o.layering.filter((r) => r.over === g.iid);
  const over = o.layering.filter((r) => r.under === g.iid);
  const relRow = (r, otherId, text) => h('li', { class: 'deco-row' }, h('span', { class: 'deco-text' }, h('b', { text: nm(otherId) }), h('small', { text })),
    button('解除', () => app.commit((x) => O.clearLayering(x, r.iid), '重ね着の関係を解除'), { class: 'btn btn--sm btn--danger', 'data-k': 'lay:clear:' + r.iid, 'aria-label': `${nm(otherId)}との重ね着を解除` }));
  const others = o.garments.filter((x) => x.iid !== g.iid);
  const candidate = (x) => {
    const below = O.layeringCheck(o, g.iid, x.iid), above = O.layeringCheck(o, x.iid, g.iid);
    if (below.reason === 'coverage') return null; // 範囲が重ならない衣装は候補に出さない
    const isUnder = under.some((r) => r.under === x.iid), isOver = over.some((r) => r.over === x.iid);
    const btn = (label, chk, overId, underId, k, active) => button(label, () => {
      if (chk.reverse) app.commit((y) => O.setLayering(y, overId, underId, { replaceReverse: true }), '重ね着の向きを反転');
      else app.commit((y) => O.setLayering(y, overId, underId), '重ね着を設定');
    }, { class: 'btn btn--sm' + (active ? ' btn--ink' : ''), disabled: !chk.ok || active, 'data-k': k, 'aria-pressed': String(active) });
    return h('li', { class: 'lay-row' },
      h('span', { class: 'deco-text' }, h('b', { text: nm(x.iid) }),
        !below.ok && below.reason === 'cycle' ? h('small', { text: '下に重ねると重ね順が循環します' }) : null,
        !above.ok && above.reason === 'cycle' ? h('small', { text: '上に重ねると重ね順が循環します' }) : null),
      btn(isUnder ? 'この下に重ねています' : below.reverse ? '向きを入れ替えて下に' : 'この衣装の下に', below, g.iid, x.iid, 'lay:under:' + x.iid, isUnder),
      btn(isOver ? 'この上に重ねています' : above.reverse ? '向きを入れ替えて上に' : 'この衣装の上に', above, x.iid, g.iid, 'lay:over:' + x.iid, isOver));
  };
  const cands = others.map(candidate).filter(Boolean);
  const hidden = others.length - cands.length;
  return shell(app, { title: '重ね着を設定', crumb: nm(g.iid), body: [
    h('p', { class: 'field-note', text: 'ここで決めた関係だけが英文の「worn over」になります。一覧の並び順や層の既定値からは推測しません。同じ層どうしでも重ねられます。' }),
    h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `この衣装の下にあるもの（${under.length}）` }),
      under.length ? h('ul', { class: 'deco-list' }, under.map((r) => relRow(r, r.under, 'この衣装の内側'))) : h('p', { class: 'field-note', text: 'ありません。' })),
    h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `この衣装の上にあるもの（${over.length}）` }),
      over.length ? h('ul', { class: 'deco-list' }, over.map((r) => relRow(r, r.over, 'この衣装の外側'))) : h('p', { class: 'field-note', text: 'ありません。' })),
    h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '重ねる相手を選ぶ' }),
      cands.length ? h('ul', { class: 'deco-list' }, cands) : h('p', { class: 'field-note', text: '覆う範囲が重なる衣装がありません。' }),
      hidden ? h('p', { class: 'field-note', text: `覆う範囲が重ならない衣装（${hidden}着）は候補に出していません。` }) : null),
    button('セット全体の重ね順を見る', () => app.openEditor({ kind: 'layerall' }), { class: 'btn btn--wide', 'data-k': 'lay:all' })
  ], actions: [cancelBtn(app, '閉じる')] });
}

/* ---------- 重ね着（セット全体） ---------- */
function layeringOverview(app) {
  const o = app.store.get();
  const nm = (id) => garmentName(o, o.garments.find((x) => x.iid === id));
  const zoneJa = { cb_zone_upper: '上半身', cb_zone_lower: '下半身' };
  return shell(app, { title: '重ね着の確認', body: [
    h('p', { class: 'field-note', text: '設定した関係から求めた重ね順です（内側 → 外側）。一覧の並び順とは別です。' }),
    ...O.layerStacks(o).map((s) => h('div', { class: 'field' }, h('h3', { class: 'field-label', text: zoneJa[s.zone] }),
      s.order.length ? h('ol', { class: 'stack-list' }, s.order.map((id) => h('li', { text: nm(id) }))) : h('p', { class: 'field-note', text: '関係はまだありません。' }),
      s.unordered.length ? h('p', { class: 'field-note', text: '重ね方が未指定：' + s.unordered.map(nm).join('、') }) : null)),
    h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `設定した関係（${o.layering.length}）` }),
      o.layering.length ? h('ul', { class: 'deco-list' }, o.layering.map((r) => h('li', { class: 'deco-row' },
        h('span', { class: 'deco-text' }, h('b', { text: `${nm(r.over)} は ${nm(r.under)} の上` })),
        button('解除', () => app.commit((x) => O.clearLayering(x, r.iid), '重ね着の関係を解除'), { class: 'btn btn--sm btn--danger', 'data-k': 'layall:clear:' + r.iid })))) :
        h('p', { class: 'field-note', text: '衣装の「⋯」→「重ね着を設定」から決めます。' })),
    h('div', { class: 'menu' }, o.garments.map((g) => button(`${garmentName(o, g)} の重ね着を設定`, () => app.openEditor({ kind: 'layering', gIid: g.iid }), { class: 'menu-item', 'data-k': 'layall:open:' + g.iid })))
  ], actions: [cancelBtn(app, '閉じる')] });
}

/* ---------- 警告 ---------- */
function warningsList(app) {
  const o = app.store.get();
  const act = activeWarnings(o), kept = keptWarnings(o);
  const row = (w, keptRow) => h('li', { class: 'warn warn--' + w.severity },
    h('b', { text: (w.severity === 'warning' ? '確認をすすめる：' : '参考：') + w.titleJa }), h('span', { text: w.messageJa }),
    keptRow ? button('再表示する', () => app.commit((x) => O.unkeepWarning(x, w.fp), '警告を再表示'), { class: 'btn btn--sm', 'data-k': 'warn:show:' + w.ruleId + ':' + w.targets.join('+') })
      : button('このまま維持', () => app.commit((x) => O.keepWarning(x, w), '警告を維持'), { class: 'btn btn--sm', 'data-k': 'warn:keep:' + w.ruleId + ':' + w.targets.join('+') }));
  return shell(app, { title: '確認事項', body: [
    h('p', { class: 'field-note', text: '組み合わせの注意です。禁止ではありません。意図した組み合わせなら「このまま維持」を選ぶと、同じ条件のあいだは表示しません。関係する設定が変わると、もう一度表示します。' }),
    act.length ? h('ul', { class: 'warn-list' }, act.map((w) => row(w, false))) : h('p', { class: 'field-note', text: 'いまは確認事項はありません。' }),
    kept.length ? h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `維持している確認事項（${kept.length}）` }), h('ul', { class: 'warn-list' }, kept.map((w) => row(w, true)))) : null
  ], actions: [cancelBtn(app, '閉じる')] });
}

/* ---------- ベース変更・休止・名前 ---------- */
function baseChange(app, ed) {
  const g = garmentOf(app, ed.gIid);
  const from = getGarment(g.catalogId), to = getGarment(ed.catalogId);
  const label = (p) => { const s = partSummaryJa(p); return `${s.label}${s.side ? '（' + s.side + '）' : ''}：${s.values.join('・') || '形は未設定'}`; };
  const list = (title, parts, note) => parts.length ? h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `${title}（${parts.length}）` }),
    note ? h('p', { class: 'field-note', text: note }) : null, h('ul', { class: 'plain-list' }, parts.map((p) => h('li', { text: label(p) })))) : null;
  return shell(app, { title: 'ベースを変更しますか', crumb: `${from?.labelJa} → ${to?.labelJa}`, body: [
    list('そのまま残る部位', ed.plan.keep),
    list('休止する部位', ed.plan.dormant, '新しいベースには付けられないため出力しません。データは消さずに残し、ベースを戻すと復元します。'),
    list('休止から戻る部位', ed.plan.restore),
    !ed.plan.keep.length && !ed.plan.dormant.length && !ed.plan.restore.length ? h('p', { class: 'field-note', text: '付けている部位はありません。' }) : null,
    h('p', { class: 'field-note', text: '色・素材・装飾・重ね着の関係はそのまま引き継ぎます。' })
  ], actions: [cancelBtn(app), button('ベースを変更する', () => {
    if (app.commit((o) => O.changeBase(o, g.iid, ed.catalogId), `ベースを『${to.labelJa}』へ変更`)) app.closeEditor();
  }, { class: 'btn btn--ink', 'data-k': 'ed:commit' })] });
}
function dormantList(app, ed) {
  const g = garmentOf(app, ed.gIid);
  if (!g) { app.ui.editor = null; return []; }
  return shell(app, { title: '休止中のパーツ', crumb: garmentName(app.store.get(), g), body: [
    h('p', { class: 'field-note', text: 'いまのベースには付けられないため出力していません。ベースを戻すと自動で復元します。不要なら削除できます。' }),
    g.dormant.length ? h('ul', { class: 'deco-list' }, g.dormant.map((p) => {
      const s = partSummaryJa(p);
      return h('li', { class: 'deco-row' }, h('span', { class: 'deco-text' }, h('b', { text: s.label + (s.side ? '（' + s.side + '）' : '') }), h('small', { text: s.values.join('・') || '形は未設定' })),
        button('削除', () => app.commit((o) => O.discardDormant(o, g.iid, p.iid), `休止中の${s.label}を削除`), { class: 'btn btn--sm btn--danger', 'data-k': 'dormant:' + p.iid }));
    })) : h('p', { class: 'field-note', text: '休止中のパーツはありません。' })
  ], actions: [cancelBtn(app, '閉じる')] });
}
function renameEditor(app, ed) {
  const save = () => { if (app.commit((o) => O.rename(o, ed.draft), '名前を変更')) app.closeEditor(); };
  return shell(app, { title: '衣装セットの名前', body: [h('label', { class: 'select-label' }, '名前',
    h('input', { type: 'text', value: ed.draft || '', maxlength: '80', 'data-k': 'rename', placeholder: '例：春の制服風セット',
      oninput: (e) => { ed.draft = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } } }))],
  actions: [cancelBtn(app), button('決定', save, { class: 'btn btn--ink', 'data-k': 'ed:commit' })] });
}
