/* マイライブラリの画面（#library）と、保存・使う・詳細・選ぶ・書き出し・読み込みのシート。
 *
 * - 一覧の中身は app.lib.entries（保存先から読み直した写し）。書き込みは repo の結果（ok）を受け取ってから成功を知らせる。
 * - ライブラリの操作（保存・削除・復元・取り込み）は、裁断台の「元に戻す」の履歴とは別。削除は通知の「元に戻す」かゴミ箱から戻す。
 * - 保存品を使う操作は設計データの変更なので、裁断台の「元に戻す」で戻せる。
 * - 自由入力の文字列（名前・タグ・メモ・読み込んだJSON）は textContent・value でしか使わない。 */
import { h, button } from './dom.js';
import { segmented, swatchStyle } from './widgets.js';
import { getGarment, getPartType, getAccessoryType, garmentLocations, catalog, getColor } from '../catalog/index.js';
import { clone } from '../model/schema.js';
import * as O from '../model/ops.js';
import { detailedSentences, japaneseStructure, accessoryPhrases } from '../gen/compose.js';
import { makeOutfitEntry, makeGarmentEntry, makePartEntry, makeAccessoryEntry, makePaletteEntry, attachedAccessories } from '../library/save.js';
import { useOutfitEntry, useGarmentEntry, usePartEntry, planPartUse, partEntryFits, partSideChoices, useAccessoryEntry, planAccessoryUse,
  usePaletteEntry, vocabularyIssues, chooseForm } from '../library/reuse.js';
import { filterEntries, sortEntries, countByKind, tagCounts, entrySummary, kindLabel, entryAsOutfit, SORTS, PAGE_SIZE, accessoryGroupLabel } from '../library/query.js';
import { buildLibraryExport, buildOutfitExport, exportFileName, parseImportText, planImport, buildImportOps, MAX_IMPORT_BYTES } from '../library/transfer.js';
import { normalizeTags } from '../library/entry.js';
import { garmentName } from './editors.js';

const TABS = [
  { id: 'all', labelJa: 'すべて' }, { id: 'outfit', labelJa: 'セット' }, { id: 'garment', labelJa: '衣装' },
  { id: 'part', labelJa: '部位' }, { id: 'accessory', labelJa: '小物' }, { id: 'palette', labelJa: '配色' }, { id: 'trash', labelJa: 'ゴミ箱' }
];
const FORM_OPTIONS = [{ id: 'payload', labelJa: '連動のまま使う' }, { id: 'resolved', labelJa: '保存時の色で使う' }];
const FORM_NOTE = '連動のまま：使った先のセットの配色・衣装・取り付け先に合わせて色や素材が決まります（連動先が空なら色は付きません）。保存時の色：保存したときの見た目のまま使います。';
const SIDE_LABELS = { both: '両側共通', pair: '左右別', left: '左のみ', right: '右のみ' };

const ready = (app) => app.library && app.library.repo && (app.library.status === 'persistent' || app.library.status === 'temporary');
const entries = (app) => (app.lib && app.lib.entries) || [];
export const findEntry = (app, id) => entries(app).find((e) => e.id === id) || null;
const splitTags = (s) => normalizeTags(String(s || '').split(/[、,，\s]+/));
const fmtDate = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const fmtBytes = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const swatchDot = (s) => { const c = s.colorId ? getColor(s.colorId) : null; return h('i', { class: 'dot', style: swatchStyle(s.hex || (c && c.hex)), 'aria-hidden': 'true' }); };

/** 保存品のうち、ゴミ箱以外で種類（と条件）に合うもの */
export function savedOf(app, kind, pred = () => true) {
  return entries(app).filter((e) => e.trashedAt === null && e.kind === kind && pred(e));
}

/* ---------- シートの共通部 ---------- */
function sheet(app, { title, crumb, body, actions, k }) {
  return [
    h('div', { class: 'grab', 'aria-hidden': 'true' }),
    h('div', { class: 'editor', 'data-scroll-k': 'lib:' + (k || title) },
      h('h2', { class: 'editor-title', tabindex: '-1', text: title }),
      crumb ? h('p', { class: 'crumb', text: crumb }) : null,
      ...body),
    h('div', { class: 'editor-actions' }, ...actions)
  ];
}
/** 前のシートへ戻る（なければ閉じる） */
function back(app, ed) {
  if (ed.back) { app.ui.editor = ed.back; app.render(); const t = document.querySelector('#side .editor-title'); if (t) t.focus({ preventScroll: true }); }
  else app.closeEditor();
}
const backBtn = (app, ed, label = 'キャンセル') => button(label, () => back(app, ed), { class: 'btn', 'data-k': 'ed:cancel' });
const unavailableNote = (app) => h('p', { class: 'field-note field-note--strong', text: app.library && app.library.messageJa ? app.library.messageJa : 'ライブラリの準備ができていません。少し待ってからもう一度開いてください。' });
const temporaryNote = (app) => (app.library && app.library.status === 'temporary' ? h('p', { class: 'field-note field-note--strong', text: '一時保存で動いています。再読み込みすると保存品は消えます。' }) : null);
const reEdit = (app, fn) => { fn(app.ui.editor); app.render(); };

/** ライブラリへ書き込み、結果を通知する（成功の通知は ok を受け取ってから） */
export async function libWrite(app, op, { success, action } = {}) {
  let r;
  try { r = await op(); } catch (e) { r = { ok: false, messageJa: (e && e.messageJa) || '保存に失敗しました。' }; }
  if (r && r.ok) { if (success) app.toast(success, action ? { action } : {}); }
  else app.toast((r && r.messageJa) || '保存に失敗しました。', { error: true });
  return r;
}

/* ---------- 開く（入口から呼ぶ） ---------- */
export function openSave(app, target, trigger, extra = {}) {
  app.openEditor({ kind: 'libSave', target, name: '', tags: '', note: '', reuseForm: 'payload', includeAccessories: true, back: extra.back || null }, trigger);
}
export function openPick(app, pickKind, ctx = {}, trigger, extra = {}) {
  app.openEditor({ kind: 'libPick', pickKind, ctx, q: '', limit: PAGE_SIZE, back: extra.back || null }, trigger);
}
export function openUse(app, entry, ctx = {}, trigger, extra = {}) {
  app.openEditor({ kind: 'libUse', entryId: entry.id, ctx: { ...ctx }, form: chooseForm(entry), side: ctx.side || null, replace: !!ctx.replaceIid,
    acceptDrop: false, includeAccessories: true, attachedTo: null, location: null, mode: 'replace', targetG: ctx.gIid || null, back: extra.back || null }, trigger);
}

/* ---------- 保存シート ---------- */
/** 保存する対象を、いま見えている内容で衣装セットの中に置いて保存品を作る（下書きがあれば下書きを反映する） */
function buildEntryFor(app, ed, opts) {
  const o = app.store.get();
  const t = ed.target;
  if (t.kind === 'outfit') return makeOutfitEntry(o, opts);
  if (t.kind === 'garment') return makeGarmentEntry(o, t.gIid, { ...opts, includeAccessories: ed.includeAccessories });
  if (t.kind === 'part') { const tmp = t.draft ? O.commitPart(o, t.gIid, t.draft) : o; return makePartEntry(tmp, t.gIid, t.pIid, opts); }
  if (t.kind === 'accessory') { const tmp = t.draft ? O.commitAccessory(o, t.draft) : o; return makeAccessoryEntry(tmp, t.aIid, opts); }
  if (t.kind === 'palette') return makePaletteEntry(t.palette ? { ...o, palette: t.palette } : o, opts);
  throw new O.OpError('保存できない対象です');
}
function targetLabel(app, t) {
  const o = app.store.get();
  const g = t.gIid ? o.garments.find((x) => x.iid === t.gIid) : null;
  if (t.kind === 'outfit') return '衣装セット全体（' + (o.name || '名前のない衣装セット') + '）';
  if (t.kind === 'garment') return g ? garmentName(o, g) : '衣装';
  if (t.kind === 'part') { const p = t.draft || (g && g.parts.find((x) => x.iid === t.pIid)); return (g ? garmentName(o, g) + 'の' : '') + (p ? getPartType(p.type)?.labelJa : '部位'); }
  if (t.kind === 'accessory') { const a = t.draft || (o.accessories || []).find((x) => x.iid === t.aIid); return '小物：' + (a ? getAccessoryType(a.category)?.labelJa : ''); }
  return 'セットの配色';
}
function saveSheet(app, ed) {
  if (!ready(app)) return sheet(app, { title: 'ライブラリに保存', body: [unavailableNote(app)], actions: [backBtn(app, ed, '閉じる')] });
  let preview = null, err = null;
  try { preview = buildEntryFor(app, ed, {}); } catch (e) { err = e.messageJa || e.message; }
  const t = ed.target;
  const o = app.store.get();
  const attached = t.kind === 'garment' ? attachedAccessories(o, t.gIid) : [];
  const body = [
    h('p', { class: 'field-note', text: '保存品は、保存したときの写しです。使った後に編集しても保存品は変わらず、保存品を変えても使った先は変わりません。' }),
    temporaryNote(app),
    err ? h('p', { class: 'field-note field-note--strong', text: err }) : null,
    h('label', { class: 'select-label' }, '名前',
      h('input', { type: 'text', maxlength: '80', value: ed.name, placeholder: preview ? preview.name : '', 'data-k': 'lib:save:name', oninput: (e) => { ed.name = e.target.value; } }),
      h('small', { class: 'field-note', text: preview ? `空のままなら「${preview.name}」になります。` : '' })),
    h('label', { class: 'select-label' }, 'タグ（読点・カンマ・空白で区切る）',
      h('input', { type: 'text', value: ed.tags, placeholder: '例：冬服、レース', 'data-k': 'lib:save:tags', oninput: (e) => { ed.tags = e.target.value; } })),
    h('label', { class: 'select-label' }, 'メモ（任意）',
      h('textarea', { rows: '2', maxlength: '2000', 'data-k': 'lib:save:note', oninput: (e) => { ed.note = e.target.value; } }, ed.note)),
    t.kind === 'palette' ? null : segmented({ k: 'lib:save:form', label: '使うときの既定', value: ed.reuseForm, options: FORM_OPTIONS, onChange: (v) => reEdit(app, (x) => { x.reuseForm = v; }) }),
    t.kind === 'palette' ? null : h('p', { class: 'field-note', text: FORM_NOTE + ' 使うときに選び直せます。' }),
    attached.length ? segmented({ k: 'lib:save:acc', label: `取り付けた小物（${attached.length}）`, value: ed.includeAccessories ? 'yes' : 'no',
      options: [{ id: 'yes', labelJa: '一緒に保存する' }, { id: 'no', labelJa: '含めない' }], onChange: (v) => reEdit(app, (x) => { x.includeAccessories = v === 'yes'; }) }) : null,
    attached.length ? h('p', { class: 'field-note', text: attached.map((a) => getAccessoryType(a.category)?.labelJa).join('・') + '。取り付けていない小物は含めません。重ね着の関係は保存しません。' }) : null
  ];
  const save = async () => {
    if (ed.busy) return;
    let entry;
    try { entry = buildEntryFor(app, ed, { name: ed.name, tags: splitTags(ed.tags), note: ed.note, reuseForm: ed.reuseForm }); }
    catch (e) { app.toast(e.messageJa || e.message, { error: true }); return; }
    ed.busy = true; app.render();
    const r = await libWrite(app, () => app.library.repo.create(entry), { success: `「${entry.name}」をライブラリに保存しました` });
    ed.busy = false;
    if (r.ok) { app.afterLibrarySave && app.afterLibrarySave(); if (app.ui.editor === ed) back(app, ed); }
    else app.render();
  };
  return sheet(app, { title: 'ライブラリに保存', crumb: targetLabel(app, t), body,
    actions: [backBtn(app, ed), button(ed.busy ? '保存中…' : '保存', save, { class: 'btn btn--ink', 'data-k': 'lib:save:commit', disabled: !!err || ed.busy })] });
}

/* ---------- 選ぶシート（入口から：保存した〇〇から選ぶ） ---------- */
function pickSheet(app, ed) {
  if (!ready(app)) return sheet(app, { title: '保存品から選ぶ', body: [unavailableNote(app)], actions: [backBtn(app, ed, '閉じる')] });
  const o = app.store.get();
  const ctx = ed.ctx || {};
  const g = ctx.gIid ? o.garments.find((x) => x.iid === ctx.gIid) : null;
  let list = savedOf(app, ed.pickKind, (e) => (ed.pickKind !== 'part' || !ctx.partType || e.meta.partType === ctx.partType));
  list = sortEntries(filterEntries(list, { q: ed.q }), 'updated');
  const shown = list.slice(0, ed.limit);
  const title = { part: `保存した${ctx.partType ? getPartType(ctx.partType)?.labelJa : '部位'}から選ぶ`, garment: '保存した衣装から選ぶ', accessory: '保存した小物から選ぶ',
    palette: '保存した配色を適用', outfit: '保存した衣装セットを開く' }[ed.pickKind];
  return sheet(app, { title, k: 'pick:' + ed.pickKind, crumb: g ? garmentName(o, g) : null, body: [
    h('label', { class: 'search search--small' }, h('span', { class: 'visually-hidden', text: '保存品を検索' }),
      h('input', { type: 'search', placeholder: '名前・タグ・中身で検索', value: ed.q, 'data-k': 'lib:pick:q', oninput: (e) => { ed.q = e.target.value; ed.limit = PAGE_SIZE; app.render(); } })),
    h('p', { class: 'result-count', 'aria-live': 'polite', text: `${list.length}件` }),
    list.length ? h('ul', { class: 'lib-list' }, shown.map((e) => {
      const fit = ed.pickKind === 'part' && g ? partEntryFits(e, g.catalogId) : { ok: true };
      return h('li', {}, entryCard(app, e, { onClick: () => openUse(app, e, ctx, null, { back: ed }), disabled: !fit.ok, note: fit.ok ? null : fit.messageJa, k: 'lib:pick:item:' + e.id }));
    })) : h('p', { class: 'empty', text: ed.q ? '見つかりませんでした。' : 'まだ保存品がありません。' }),
    list.length > shown.length ? button(`さらに表示（残り ${list.length - shown.length}）`, () => reEdit(app, (x) => { x.limit += PAGE_SIZE; }), { class: 'btn more-btn', 'data-k': 'lib:pick:more' }) : null
  ], actions: [backBtn(app, ed, '戻る')] });
}

/* ---------- 使うシート ---------- */
function useSheet(app, ed) {
  const entry = findEntry(app, ed.entryId);
  if (!entry) return sheet(app, { title: '保存品を使う', body: [h('p', { class: 'field-note', text: '保存品が見つかりません（別のタブで削除された可能性があります）。' })], actions: [backBtn(app, ed, '閉じる')] });
  const o = app.store.get();
  const set = (fn) => reEdit(app, fn);
  const body = [h('div', { class: 'lib-head' }, h('span', { class: 'lib-sw' }, entry.swatches.map(swatchDot)), h('b', { text: entry.name }), h('small', { text: `${kindLabel(entry.kind)}・${entrySummary(entry)}` }))];
  if (entry.kind !== 'palette') {
    body.push(segmented({ k: 'lib:use:form', label: '色と素材', value: ed.form, options: FORM_OPTIONS, onChange: (v) => set((x) => { x.form = v; }) }));
    body.push(h('p', { class: 'field-note', text: FORM_NOTE }));
  }
  let run = null, blocked = null, previewText = '';
  const issues = vocabularyIssues(entry, ed.form);
  try {
    if (entry.kind === 'outfit') {
      body.push(segmented({ k: 'lib:use:mode', label: '使い方', value: ed.mode, options: [{ id: 'replace', labelJa: '今の設計と入れ替える' }, { id: 'merge', labelJa: '今の設計に足す' }], onChange: (v) => set((x) => { x.mode = v; }) }));
      const r = useOutfitEntry(o, entry, { mode: ed.mode, form: ed.form });
      body.push(h('p', { class: 'field-note', text: ed.mode === 'replace' ? '今の設計は、画面上部の「元に戻す」で戻せます。'
        : '衣装と小物を足します。セットの配色は今のものを残します。' + (r.setLinks ? `セットの配色に連動している色（${r.setLinks}か所）は、今の配色で決まります。` : '') }));
      run = () => ({ outfit: r.outfit, label: ed.mode === 'replace' ? `衣装セット『${entry.name}』を適用` : `『${entry.name}』を追加` });
      previewText = detailedSentences(r.outfit).sentences.join('\n');
    } else if (entry.kind === 'garment') {
      if (entry.meta.accessoryCount) body.push(segmented({ k: 'lib:use:acc', label: `付属の小物（${entry.meta.accessoryCount}）`, value: ed.includeAccessories ? 'yes' : 'no',
        options: [{ id: 'yes', labelJa: '一緒に使う' }, { id: 'no', labelJa: '使わない' }], onChange: (v) => set((x) => { x.includeAccessories = v === 'yes'; }) }));
      const r = useGarmentEntry(o, entry, { form: ed.form, includeAccessories: ed.includeAccessories });
      run = () => ({ outfit: r.outfit, label: `『${entry.name}』を追加`, focus: r.iid });
      previewText = detailedSentences({ ...r.outfit, garments: [r.outfit.garments.at(-1)], accessories: r.outfit.accessories.filter((a) => r.accessoryIids.includes(a.iid)), layering: [] }).sentences.join('\n');
    } else if (entry.kind === 'part') {
      const fixedTarget = !!ed.ctx.gIid;
      if (!fixedTarget) {
        body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '取り付ける衣装' }),
          o.garments.length ? h('div', { class: 'chips', role: 'group', 'aria-label': '取り付ける衣装' }, o.garments.map((g) => {
            const fit = partEntryFits(entry, g.catalogId);
            return button(garmentName(o, g) + (fit.ok ? '' : '（付けられません）'), () => set((x) => { x.targetG = g.iid; }), { class: 'chip', 'aria-pressed': String(ed.targetG === g.iid), disabled: !fit.ok, 'data-k': 'lib:use:g:' + g.iid });
          })) : h('p', { class: 'field-note', text: 'いまの設計に衣装がありません。先に衣装を追加してください。' })));
      }
      const choices = partSideChoices(entry);
      if (choices.length > 1) body.push(segmented({ k: 'lib:use:side', label: '左右', value: ed.side || (entry.meta.sideMode === 'pair' ? 'pair' : entry.payload.parts[0].side), options: choices.map((id) => ({ id, labelJa: SIDE_LABELS[id] })), onChange: (v) => set((x) => { x.side = v; }) }));
      if (!ed.targetG) blocked = '取り付ける衣装を選んでください。';
      else {
        const plan = planPartUse(o, ed.targetG, entry, { form: ed.form, side: ed.side || undefined });
        if (!plan.ok) blocked = plan.messageJa;
        else {
          if (plan.conflicts.length) {
            body.push(h('p', { class: 'field-note field-note--strong', text: `同じ部位がすでにあります（${plan.conflicts.length}件）。置き換えると、いまの部位は外れます（「元に戻す」で戻せます）。` }));
            body.push(segmented({ k: 'lib:use:replace', label: '同じ部位', value: ed.replace ? 'yes' : 'no', options: [{ id: 'yes', labelJa: '置き換える' }, { id: 'no', labelJa: '置き換えない' }], onChange: (v) => set((x) => { x.replace = v === 'yes'; }) }));
            if (!ed.replace) blocked = '同じ部位があるため、置き換えるかを選んでください。';
          }
          if (plan.unusable.length) {
            body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: 'この衣装では使えない値' }), h('ul', { class: 'plain-list' }, plan.unusable.map((u) => h('li', { text: u.labelJa })))));
            body.push(segmented({ k: 'lib:use:drop', label: '使えない値', value: ed.acceptDrop ? 'yes' : 'no', options: [{ id: 'yes', labelJa: '外して取り付ける' }, { id: 'no', labelJa: '取り付けない' }], onChange: (v) => set((x) => { x.acceptDrop = v === 'yes'; }) }));
            if (!ed.acceptDrop && !blocked) blocked = '使えない値を外してよいかを選んでください。';
          }
          if (!blocked) {
            const r = usePartEntry(o, ed.targetG, entry, { form: ed.form, side: ed.side || undefined, replace: ed.replace, acceptDrop: ed.acceptDrop });
            run = () => ({ outfit: r.outfit, label: `${getPartType(entry.meta.partType)?.labelJa || '部位'}に『${entry.name}』を適用`, focus: ed.targetG });
            const tg = r.outfit.garments.find((x) => x.iid === ed.targetG);
            previewText = detailedSentences({ ...r.outfit, garments: [tg], accessories: [], layering: [] }).sentences.join('\n');
          }
        }
      }
    } else if (entry.kind === 'accessory') {
      const t = getAccessoryType(entry.meta.category);
      if (t && t.side) {
        const opts = t.side.mode === 'pair' ? [{ id: 'both', labelJa: '両方' }, { id: 'left', labelJa: '左のみ' }, { id: 'right', labelJa: '右のみ' }] : [{ id: 'none', labelJa: '指定なし' }, { id: 'left', labelJa: '左' }, { id: 'right', labelJa: '右' }];
        const cur = ed.side === null ? (entry.payload.accessory.side || (t.side.mode === 'pair' ? 'both' : 'none')) : ed.side;
        body.push(segmented({ k: 'lib:use:aside', label: '左右', value: cur, options: opts, onChange: (v) => set((x) => { x.side = v; }) }));
      }
      if (t && t.attach) {
        body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '取り付け先の衣装' }),
          h('div', { class: 'chips', role: 'group', 'aria-label': '取り付け先の衣装' },
            button('取り付けない', () => set((x) => { x.attachedTo = null; x.location = null; }), { class: 'chip', 'aria-pressed': String(!ed.attachedTo), 'data-k': 'lib:use:att:none' }),
            o.garments.map((g) => button(garmentName(o, g), () => set((x) => { x.attachedTo = g.iid; x.location = null; }), { class: 'chip', 'aria-pressed': String(ed.attachedTo === g.iid), 'data-k': 'lib:use:att:' + g.iid })))));
        const g = ed.attachedTo ? o.garments.find((x) => x.iid === ed.attachedTo) : null;
        if (g && t.attach.locations) {
          body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '取り付け位置' }),
            entry.meta.prevLocation ? h('p', { class: 'field-note', text: `保存したときの位置：${garmentLocations(g.catalogId).find((l) => l.id === entry.meta.prevLocation)?.labelJa || entry.meta.prevLocation}` }) : null,
            h('div', { class: 'chips', role: 'group', 'aria-label': '取り付け位置' }, garmentLocations(g.catalogId).filter((l) => !l.noArticle).map((l) =>
              button(l.labelJa, () => set((x) => { x.location = x.location === l.id ? null : l.id; }), { class: 'chip', 'aria-pressed': String(ed.location === l.id), 'data-k': 'lib:use:loc:' + l.id })))));
        }
      }
      const side = ed.side === null ? undefined : ed.side === 'none' ? null : ed.side;
      const plan = planAccessoryUse(o, entry, { form: ed.form, side, attachedTo: ed.attachedTo, location: ed.location });
      if (!plan.ok) blocked = plan.messageJa;
      else {
        if (plan.unusable.length) {
          body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '今の語彙では使えない値' }), h('ul', { class: 'plain-list' }, plan.unusable.map((u) => h('li', { text: u.labelJa })))));
          body.push(segmented({ k: 'lib:use:drop', label: '使えない値', value: ed.acceptDrop ? 'yes' : 'no', options: [{ id: 'yes', labelJa: '外して追加する' }, { id: 'no', labelJa: '追加しない' }], onChange: (v) => set((x) => { x.acceptDrop = v === 'yes'; }) }));
          if (!ed.acceptDrop) blocked = '使えない値を外してよいかを選んでください。';
        }
        if (!blocked) {
          const r = useAccessoryEntry(o, entry, { form: ed.form, side, attachedTo: ed.attachedTo, location: ed.location, acceptDrop: ed.acceptDrop });
          run = () => ({ outfit: r.outfit, label: `『${entry.name}』を追加` });
          const p = accessoryPhrases(r.outfit).list.find((x) => x.iid === r.iid);
          previewText = p && p.phrase ? p.phrase.noun : '';
        }
      }
    } else if (entry.kind === 'palette') {
      body.push(h('ul', { class: 'plain-list' }, catalog.colorRoles.map((role) => {
        const v = entry.payload.palette[role.id];
        const c = v && v.colorId ? getColor(v.colorId) : null;
        return h('li', {}, h('i', { class: 'dot', style: swatchStyle(v && (v.hex || (c && c.hex))), 'aria-hidden': 'true' }), `${role.labelJa}：${v ? [c && c.labelJa, v.hex].filter(Boolean).join(' ') : '未設定'}`);
      })));
      body.push(h('p', { class: 'field-note', text: 'いまのセットの配色を置き換えます。配色に連動している色も変わります。「元に戻す」で戻せます。' }));
      const r = usePaletteEntry(o, entry);
      run = () => ({ outfit: r.outfit, label: `配色『${entry.name}』を適用` });
    }
  } catch (e) { blocked = e.messageJa || e.message; run = null; }
  if (issues.length) body.push(h('p', { class: 'field-note', text: `今の語彙にない値が ${issues.length} 件あります。値は残しますが、プロンプトには出力しません。` }));
  if (previewText) body.push(h('div', { class: 'field' }, h('h3', { class: 'field-label', text: '使った後の英文（この部分）' }), h('pre', { class: 'output output--small', lang: 'en', text: previewText })));
  if (blocked) body.push(h('p', { class: 'field-note field-note--strong', role: 'status', text: blocked }));
  const commit = () => {
    if (!run) return;
    const r = run();
    if (!app.commit(r.outfit, r.label)) return;
    app.library.repo.markUsed(entry.id).catch(() => {}); // 使用回数は並べ替え用。失敗しても設計には影響しない
    app.closeEditor();
    if (app.ui.route !== 'board') app.go('board');
    if (r.focus) app.ui.activeGarment = r.focus;
  };
  return sheet(app, { title: '保存品を使う', k: 'use:' + entry.id, body,
    actions: [backBtn(app, ed), button(entry.kind === 'palette' ? '適用する' : '使う', commit, { class: 'btn btn--ink', 'data-k': 'lib:use:commit', disabled: !run })] });
}

/* ---------- 詳細シート ---------- */
function detailSheet(app, ed) {
  const entry = findEntry(app, ed.entryId);
  if (!entry) return sheet(app, { title: '保存品', body: [h('p', { class: 'field-note', text: '保存品が見つかりません（別のタブで削除された可能性があります）。' })], actions: [backBtn(app, ed, '閉じる')] });
  if (ed.name === undefined) Object.assign(ed, { name: entry.name, tags: entry.tags.join('、'), note: entry.note || '', reuseForm: entry.reuseForm, previewForm: entry.kind === 'palette' ? 'payload' : 'resolved' });
  const repo = app.library.repo;
  const trashed = entry.trashedAt !== null;
  const changedNow = () => ed.name.trim() !== entry.name || JSON.stringify(splitTags(ed.tags)) !== JSON.stringify(entry.tags) || (ed.note.trim() !== (entry.note || '')) || ed.reuseForm !== entry.reuseForm;
  let english = '', ja = '';
  try {
    const shown = entryAsOutfit(entry, ed.previewForm);
    if (entry.kind === 'accessory') english = accessoryPhrases(shown).list.map((x) => x.phrase && x.phrase.noun).filter(Boolean).join('\n');
    else if (entry.kind !== 'palette') english = detailedSentences(shown).sentences.join('\n');
    ja = japaneseStructure(shown);
  } catch (e) { english = ''; ja = '表示できませんでした：' + e.message; }
  const issues = vocabularyIssues(entry, ed.previewForm);
  const body = [
    h('div', { class: 'lib-head' }, h('span', { class: 'lib-sw' }, entry.swatches.map(swatchDot)), h('small', { text: `${kindLabel(entry.kind)}・${entrySummary(entry)}・保存 ${fmtDate(entry.createdAt)}${entry.useCount ? `・使用 ${entry.useCount}回` : ''}` })),
    trashed ? h('p', { class: 'field-note field-note--strong', text: `ゴミ箱にあります（${fmtDate(entry.trashedAt)}）。追加の候補や検索には出ません。` }) : null,
    h('label', { class: 'select-label' }, '名前', h('input', { type: 'text', maxlength: '80', value: ed.name, 'data-k': 'lib:detail:name', oninput: (e) => { ed.name = e.target.value; } })),
    h('label', { class: 'select-label' }, 'タグ（読点・カンマ・空白で区切る）', h('input', { type: 'text', value: ed.tags, 'data-k': 'lib:detail:tags', oninput: (e) => { ed.tags = e.target.value; } })),
    h('label', { class: 'select-label' }, 'メモ', h('textarea', { rows: '2', maxlength: '2000', 'data-k': 'lib:detail:note', oninput: (e) => { ed.note = e.target.value; } }, ed.note)),
    entry.kind === 'palette' ? null : segmented({ k: 'lib:detail:form', label: '使うときの既定', value: ed.reuseForm, options: FORM_OPTIONS, onChange: (v) => reEdit(app, (x) => { x.reuseForm = v; }) }),
    button('名前・タグ・メモ・既定を保存', async () => {
      // 入力中は描き直さない（日本語入力の変換を妨げないため）。押した時点の値で判定する
      if (!ed.name.trim()) { app.toast('名前を入力してください。', { error: true }); return; }
      if (!changedNow()) { app.toast('変更はありません。'); return; }
      const r = await libWrite(app, () => repo.updateInfo(entry.id, { name: ed.name, tags: splitTags(ed.tags), note: ed.note, reuseForm: entry.kind === 'palette' ? 'payload' : ed.reuseForm }), { success: '保存品の情報を更新しました' });
      if (r.ok) { ed.name = undefined; app.render(); }
    }, { class: 'btn btn--wide', 'data-k': 'lib:detail:saveinfo' }),
    entry.kind === 'palette' ? null : segmented({ k: 'lib:detail:pv', label: '中身の表示', value: ed.previewForm, options: [{ id: 'resolved', labelJa: '保存時の色' }, { id: 'payload', labelJa: '連動のまま' }], onChange: (v) => reEdit(app, (x) => { x.previewForm = v; }) }),
    ed.previewForm === 'payload' && entry.kind !== 'palette' ? h('p', { class: 'field-note', text: '連動のままの表示は、配色や取り付け先が空の状態で作っています。実際の色は使った先で決まります。' }) : null,
    english ? h('pre', { class: 'output output--small', lang: 'en', text: english }) : null,
    ja ? h('pre', { class: 'output output--small', lang: 'ja', text: ja }) : null,
    issues.length ? h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `今の語彙にない値（${issues.length}）` }),
      h('p', { class: 'field-note', text: '値は残しています。プロンプトには出力しません。' }), h('ul', { class: 'plain-list' }, issues.slice(0, 20).map((i) => h('li', { text: `${i.kind}：${i.id}` })))) : null
  ];
  const actions = trashed ? [
    backBtn(app, ed, '閉じる'),
    button('完全に削除', () => app.openEditor({ kind: 'libConfirm', title: '完全に削除しますか', message: `「${entry.name}」を完全に削除します。元に戻せません。`, confirmLabel: '完全に削除', danger: true,
      run: async () => (await libWrite(app, () => repo.purge(entry.id), { success: '完全に削除しました' })).ok }), { class: 'btn btn--danger', 'data-k': 'lib:detail:purge' }),
    button('元に戻す', async () => { const r = await libWrite(app, () => repo.restore(entry.id), { success: 'ゴミ箱から戻しました' }); if (r.ok) back(app, ed); }, { class: 'btn btn--ink', 'data-k': 'lib:detail:restore' })
  ] : [
    backBtn(app, ed, '閉じる'),
    button('ゴミ箱へ', () => trashEntries(app, [entry]).then((r) => { if (r.ok) back(app, ed); }), { class: 'btn btn--danger', 'data-k': 'lib:detail:trash' }),
    button('複製', () => libWrite(app, () => repo.duplicate(entry.id), { success: `「${entry.name}」を複製しました` }), { class: 'btn', 'data-k': 'lib:detail:dup' }),
    button('書き出し', () => app.openEditor({ kind: 'libExport', scope: 'one', ids: [entry.id], back: ed }), { class: 'btn', 'data-k': 'lib:detail:export' }),
    button('使う', () => openUse(app, entry, {}, null, { back: ed }), { class: 'btn btn--ink', 'data-k': 'lib:detail:use' })
  ];
  return sheet(app, { title: entry.name, k: 'detail:' + entry.id, body, actions });
}
/** ゴミ箱へ移す。通知の「元に戻す」はゴミ箱から戻す（裁断台の取り消しとは別） */
export async function trashEntries(app, list) {
  const repo = app.library.repo;
  const ids = list.map((e) => e.id);
  let r = { ok: true };
  for (const id of ids) { r = await repo.trash(id); if (!r.ok) break; }
  if (!r.ok) { app.toast(r.messageJa, { error: true }); return r; }
  app.toast(ids.length === 1 ? `「${list[0].name}」をゴミ箱へ移しました` : `${ids.length}件をゴミ箱へ移しました`, {
    action: { label: '元に戻す', k: 'toast:librestore', run: async () => { for (const id of ids) await repo.restore(id); app.toast('ゴミ箱から戻しました'); } } });
  return r;
}

/* ---------- 確認シート ---------- */
function confirmSheet(app, ed) {
  return sheet(app, { title: ed.title, body: [h('p', { text: ed.message })], actions: [
    backBtn(app, ed),
    button(ed.confirmLabel || '実行', async () => { if (ed.busy) return; ed.busy = true; const ok = await ed.run(); ed.busy = false; if (ok !== false) app.closeEditor(); else app.render(); },
      { class: 'btn ' + (ed.danger ? 'btn--danger' : 'btn--ink'), 'data-k': 'lib:confirm' })] });
}

/* ---------- 書き出しシート ----------
 * ブラウザからは「ファイルが本当に保存されたか」「コピーした内容を保管したか」を知る方法がない。
 * そのため、成功の表示とバックアップの記録は、利用者が「保存できた」を押したときだけ行う。
 * 埋め込み表示（claude.ai のプレビューなど）ではファイルの保存が拒否されることがあるので、
 * 予備として「内容を表示」（選択して手動でコピー）を用意する。 */
const isEmbedded = () => { try { return window.top !== window.self; } catch { return true; } };
function exportSheet(app, ed) {
  if (!ed.made) {
    const now = new Date();
    let data, label, fileKind;
    if (ed.scope === 'outfit') { data = buildOutfitExport(app.store.get()); label = '作業中の衣装セット'; fileKind = 'outfit'; }
    else {
      const list = ed.scope === 'all' ? entries(app) : entries(app).filter((e) => ed.ids.includes(e.id));
      data = buildLibraryExport(list, { scope: ed.scope === 'all' ? 'all' : ed.scope === 'one' ? 'one' : 'selection', now: now.toISOString() });
      label = ed.scope === 'all' ? `ライブラリ全体（${list.length}件。ゴミ箱を含む）` : `${list.length}件の保存品`;
      fileKind = ed.scope === 'all' ? 'library' : 'items';
    }
    const text = JSON.stringify(data, null, 2);
    // 書き出しの内容は、シートを開いた時点のもので固定する（確認の途中で中身が変わらないように）
    ed.made = { text, label, at: now.toISOString(), name: exportFileName(fileKind, now), bytes: new Blob([text]).size };
  }
  const { text, label, name, bytes, at } = ed.made;
  const confirmDone = async () => {
    if (ed.scope === 'all') {
      const r = await app.library.repo.markBackedUp(at);
      if (r && r.ok) { app.toast('バックアップを記録しました'); app.refreshLibrary(); }
      else app.toast((r && r.messageJa) || 'バックアップの日時を記録できませんでした。', { error: true });
    } else app.toast('書き出しました');
    back(app, ed);
  };
  const body = [
    h('p', { text: `${label}・${fmtBytes(bytes)}` }),
    isEmbedded() ? h('p', { class: 'field-note field-note--strong', 'data-k': 'lib:export:embedded', text: 'いまは埋め込み表示で開いているため、「ファイルとして保存」が働かないことがあります。その場合は「コピー」か「内容を表示」を使ってください。' }) : null,
    h('p', { class: 'field-note', text: 'iPhone では、保存先を選ぶ画面が出たら「“ファイル”に保存」を選んでください。' }),
    ed.scope === 'all' ? h('p', { class: 'field-note', text: '別の端末やブラウザへ移すときも、このファイルを「読み込む」で取り込めます。保存できたことを確かめてから「保存できた」を押すと、バックアップの日時を記録します。' }) : null,
    button('ファイルとして保存', () => { downloadText(name, text); reEdit(app, (x) => { x.stage = 'confirm'; x.how = 'file'; }); }, { class: 'btn btn--ink btn--wide', 'data-k': 'lib:export:file' }),
    button('コピー', async () => {
      if (await copyText(text)) reEdit(app, (x) => { x.stage = 'confirm'; x.how = 'copy'; });
      else { app.toast('コピーできませんでした。「内容を表示」から選択してコピーしてください。', { error: true }); reEdit(app, (x) => { x.showText = true; }); }
    }, { class: 'btn btn--wide', 'data-k': 'lib:export:copy' }),
    button(ed.showText ? '内容を隠す' : '内容を表示（選択して手動でコピー）', () => reEdit(app, (x) => { x.showText = !x.showText; }), { class: 'btn btn--wide', 'data-k': 'lib:export:show', 'aria-expanded': String(!!ed.showText) })
  ];
  if (ed.showText) {
    const ta = h('textarea', { class: 'export-text', readonly: true, rows: '8', 'aria-label': '書き出す内容（JSON）', 'data-k': 'lib:export:text' });
    ta.value = text;
    body.push(h('div', { class: 'field' }, ta,
      button('すべて選択', () => { ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); }, { class: 'btn btn--sm', 'data-k': 'lib:export:selectall' }),
      h('p', { class: 'field-note', text: '選択してコピーし、メモアプリなどに貼り付けて保管してください。保管したら「保存できた」を押します。' }),
      ed.stage === 'confirm' ? null : button('保存できた', confirmDone, { class: 'btn btn--sm', 'data-k': 'lib:export:done2' })));
  }
  if (ed.stage === 'confirm') {
    body.push(h('div', { class: 'field export-confirm', role: 'group', 'aria-label': '保存できたかの確認' },
      h('p', { text: ed.how === 'copy' ? 'コピーしました。メモアプリなどに貼り付けて、保管できましたか？' : '保存の画面が開いて、ファイルを保存できましたか？' }),
      h('div', { class: 'lib-field-actions' },
        button('保存できた', confirmDone, { class: 'btn btn--ink', 'data-k': 'lib:export:done' }),
        button('できなかった', () => reEdit(app, (x) => { x.stage = null; x.showText = true; x.failed = true; }), { class: 'btn', 'data-k': 'lib:export:failed' }))));
  }
  if (ed.failed) body.push(h('p', { class: 'field-note field-note--strong', role: 'status', text: 'この表示ではファイルの保存が許可されていない可能性があります。「コピー」か、上の内容を選択してコピーしてください。' }));
  return sheet(app, { title: ed.scope === 'all' ? 'バックアップを書き出す' : 'JSONに書き出す', k: 'export', body, actions: [backBtn(app, ed, '閉じる')] });
}
export function downloadText(name, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, class: 'visually-hidden' });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

/* ---------- 読み込みシート ---------- */
const CHOICE_OPTIONS = [{ id: 'copy', labelJa: '別の保存品として追加' }, { id: 'replace', labelJa: '置き換え' }, { id: 'skip', labelJa: '取り込まない' }];
function importSheet(app, ed) {
  if (!ready(app)) return sheet(app, { title: '読み込む', body: [unavailableNote(app)], actions: [backBtn(app, ed, '閉じる')] });
  const analyze = (text) => {
    const parsed = parseImportText(text);
    ed.parsed = parsed;
    ed.plan = parsed.type === 'library' ? planImport(parsed, entries(app)) : null;
    ed.stage = 'review';
    app.render();
  };
  if (ed.stage !== 'review') {
    return sheet(app, { title: '読み込む', k: 'import:input', body: [
      h('p', { class: 'field-note', text: '衣装設計工房で書き出したJSON（ライブラリのバックアップ・保存品・衣装セット）を読み込みます。読み込む前に、件数と内容を確認できます。' }),
      h('label', { class: 'btn btn--ink btn--wide file-btn' }, 'ファイルを選ぶ',
        h('input', { type: 'file', accept: '.json,application/json,text/plain', class: 'visually-hidden', 'data-k': 'lib:import:file',
          onchange: async (e) => {
            const f = e.target.files && e.target.files[0];
            if (!f) return;
            if (f.size > MAX_IMPORT_BYTES) { app.toast('ファイルが大きすぎます（20MBまで）。', { error: true }); return; }
            try { analyze(await f.text()); } catch { app.toast('ファイルを読み取れませんでした。', { error: true }); }
          } })),
      h('label', { class: 'select-label' }, 'またはJSONを貼り付け',
        h('textarea', { rows: '5', 'data-k': 'lib:import:text', placeholder: '{"format":"costume-builder.library", …}', oninput: (e) => { ed.text = e.target.value; } }, ed.text || '')),
      button('貼り付けた内容を確認', () => analyze(ed.text || ''), { class: 'btn btn--wide', 'data-k': 'lib:import:paste' })
    ], actions: [backBtn(app, ed, '閉じる')] });
  }
  const p = ed.parsed;
  const again = button('別のファイルを選ぶ', () => reEdit(app, (x) => { x.stage = 'input'; x.parsed = null; }), { class: 'btn', 'data-k': 'lib:import:again' });
  if (p.type === 'legacy' || p.type === 'newer' || p.type === 'invalid') {
    return sheet(app, { title: '読み込めません', k: 'import:error', body: [h('p', { class: 'field-note field-note--strong', role: 'alert', text: p.messageJa }),
      p.errors ? h('ul', { class: 'plain-list' }, p.errors.map((m) => h('li', { text: m }))) : null,
      h('p', { class: 'field-note', text: '既存のライブラリと設計は変わっていません。' })], actions: [backBtn(app, ed, '閉じる'), again] });
  }
  if (p.type === 'outfit') {
    const o = p.outfit;
    return sheet(app, { title: '衣装セットを読み込む', k: 'import:outfit', body: [
      h('p', { text: `${o.name || '名前のない衣装セット'}：衣装 ${o.garments.length}・小物 ${(o.accessories || []).length}` }),
      h('pre', { class: 'output output--small', lang: 'en', text: detailedSentences(o).sentences.join('\n') || '（出力できる内容がありません）' }),
      button('今の設計と入れ替える', () => {
        if (app.commit(clone(o), '読み込んだ衣装セットを適用')) { app.closeEditor(); app.go('board'); }
      }, { class: 'btn btn--ink btn--wide', 'data-k': 'lib:import:outfit:replace' }),
      h('p', { class: 'field-note', text: '入れ替えた後も、画面上部の「元に戻す」で今の設計に戻せます。' }),
      button('ライブラリに衣装セットとして保存', async () => {
        let entry; try { entry = makeOutfitEntry(o, {}); } catch (e) { app.toast(e.messageJa || e.message, { error: true }); return; }
        const r = await libWrite(app, () => app.library.repo.create(entry), { success: `「${entry.name}」をライブラリに保存しました` });
        if (r.ok) app.closeEditor();
      }, { class: 'btn btn--wide', 'data-k': 'lib:import:outfit:save' })
    ], actions: [backBtn(app, ed, '閉じる'), again] });
  }
  // ライブラリ
  const plan = ed.plan;
  const rows = plan.rows;
  const willAdd = rows.filter((r) => r.choice === 'add' || r.choice === 'copy').length, willReplace = rows.filter((r) => r.choice === 'replace').length;
  const setAll = (choice) => reEdit(app, () => { for (const r of rows) if (r.status === 'conflict') r.choice = choice; });
  const conflictRows = rows.filter((r) => r.status === 'conflict');
  const warnCount = rows.reduce((n, r) => n + r.warnings.length, 0);
  const doImport = async () => {
    if (ed.busy) return;
    const ops = buildImportOps(p, rows);
    if (!ops.add.length && !ops.put.length) { app.toast('取り込む保存品がありません。'); return; }
    ed.busy = true; app.render();
    const r = await libWrite(app, () => app.library.repo.writeBatch(ops), { success: `${ops.add.length + ops.put.length}件を取り込みました${ops.put.length ? `（置き換え ${ops.put.length}件）` : ''}` });
    ed.busy = false;
    if (r.ok) app.closeEditor(); else app.render();
  };
  return sheet(app, { title: '読み込む内容の確認', k: 'import:review', body: [
    h('p', { text: `取り込める保存品：${rows.length}件` + (p.exportedAt ? `（書き出し ${fmtDate(p.exportedAt)}）` : '') }),
    h('ul', { class: 'plain-list' }, Object.entries(plan.byKind).map(([k, n]) => h('li', { text: `${kindLabel(k)}：${n}件` })),
      plan.trashed ? h('li', { text: `うちゴミ箱にあったもの：${plan.trashed}件（ゴミ箱に入ったまま取り込みます）` }) : null),
    p.invalid.length ? h('div', { class: 'field' }, h('h3', { class: 'field-label', text: `取り込めない保存品（${p.invalid.length}）` }),
      h('ul', { class: 'plain-list' }, p.invalid.slice(0, 30).map((x) => h('li', { text: `${x.name || x.id || `${x.index + 1}件目`}：${x.errors[0]}` })))) : null,
    warnCount ? h('p', { class: 'field-note', text: `今の語彙にない値が合計 ${warnCount} 件あります。値は残しますが、プロンプトには出力しません。` }) : null,
    conflictRows.length ? h('div', { class: 'field' },
      h('h3', { class: 'field-label', text: `すでにある保存品と同じID（${conflictRows.length}）` }),
      h('p', { class: 'field-note', text: '既定は「別の保存品として追加」です。置き換えると、いまの保存品は読み込んだ内容に変わります。' }),
      h('div', { class: 'chips' }, CHOICE_OPTIONS.map((c) => button('すべて' + c.labelJa, () => setAll(c.id), { class: 'chip chip--small', 'data-k': 'lib:import:all:' + c.id }))),
      h('ul', { class: 'lib-conflicts' }, conflictRows.slice(0, 100).map((r) => h('li', {},
        h('p', { class: 'deco-text' }, h('b', { text: r.name }), h('small', { text: `いまの保存品：${r.existingName}${r.existingTrashed ? '（ゴミ箱）' : ''}` })),
        segmented({ k: 'lib:import:row:' + r.id, value: r.choice, options: CHOICE_OPTIONS, onChange: (v) => reEdit(app, () => { r.choice = v; }) })))),
      conflictRows.length > 100 ? h('p', { class: 'field-note', text: `残り ${conflictRows.length - 100}件は「すべて」のボタンで選んでください。` }) : null) : null,
    h('p', { class: 'field-note', text: `取り込むと：追加 ${willAdd}件・置き換え ${willReplace}件。すべてを一度に確定します。途中で失敗したときは何も取り込みません。` })
  ], actions: [backBtn(app, ed, '閉じる'), again, button(ed.busy ? '取り込み中…' : '取り込む', doImport, { class: 'btn btn--ink', 'data-k': 'lib:import:commit', disabled: ed.busy || !(willAdd + willReplace) })] });
}

/* ---------- シートの振り分け ---------- */
export function renderLibrarySheet(app, ed) {
  if (ed.kind === 'libSave') return saveSheet(app, ed);
  if (ed.kind === 'libPick') return pickSheet(app, ed);
  if (ed.kind === 'libUse') return useSheet(app, ed);
  if (ed.kind === 'libDetail') return detailSheet(app, ed);
  if (ed.kind === 'libConfirm') return confirmSheet(app, ed);
  if (ed.kind === 'libExport') return exportSheet(app, ed);
  if (ed.kind === 'libImport') return importSheet(app, ed);
  return [];
}
/** シートの対象が消えていないか（editorAlive から呼ぶ） */
export function librarySheetAlive(app, ed) {
  const o = app.store.get();
  const hasG = (id) => o.garments.some((g) => g.iid === id);
  if (ed.kind === 'libSave') {
    const t = ed.target;
    if (t.gIid && !hasG(t.gIid)) return false;
    if (t.kind === 'part' && !t.draft) return o.garments.find((g) => g.iid === t.gIid).parts.some((p) => p.iid === t.pIid);
    if (t.kind === 'accessory' && !t.draft) return (o.accessories || []).some((a) => a.iid === t.aIid);
  }
  if (ed.kind === 'libPick' && ed.ctx && ed.ctx.gIid && !hasG(ed.ctx.gIid)) return false;
  if (ed.kind === 'libUse' && ed.ctx && ed.ctx.gIid && !hasG(ed.ctx.gIid)) return false;
  if (ed.kind === 'libUse' && ed.targetG && !hasG(ed.targetG)) ed.targetG = null;
  if (ed.kind === 'libUse' && ed.attachedTo && !hasG(ed.attachedTo)) { ed.attachedTo = null; ed.location = null; }
  return true;
}

/* ---------- 一覧の札 ---------- */
function entryCard(app, e, { onClick, disabled = false, note = null, k, selected = null }) {
  return button([
    h('span', { class: 'lib-sw' }, e.swatches.length ? e.swatches.map(swatchDot) : h('i', { class: 'dot', 'aria-hidden': 'true' })),
    h('span', { class: 'lib-card-body' },
      h('strong', { text: e.name }),
      h('span', { class: 'card-meta', text: `${kindLabel(e.kind)}・${entrySummary(e)}` }),
      e.tags.length ? h('span', { class: 'lib-tags', text: e.tags.map((t) => '#' + t).join(' ') }) : null,
      note ? h('span', { class: 'lib-note', text: note }) : null),
    selected === null ? null : h('span', { class: 'lib-check', 'aria-hidden': 'true', text: selected ? '✓' : '' })
  ], onClick, { class: 'lib-card' + (selected ? ' is-selected' : ''), 'data-k': k, disabled, ...(selected === null ? {} : { 'aria-pressed': String(selected) }) });
}

/* ---------- ライブラリ画面（#library） ---------- */
export function renderLibrary(app) {
  const L = app.ui.lib;
  const set = (patch) => { Object.assign(L, patch); app.render(); };
  const status = app.library ? app.library.status : 'opening';
  const head = h('h1', { class: 'page-title', tabindex: '-1', text: 'ライブラリ' });
  if (status === 'opening' || (ready(app) && !app.lib.loaded)) return [head, h('p', { class: 'empty', role: 'status', text: '読み込み中…' })];
  if (!ready(app)) return [head, h('p', { class: 'field-note field-note--strong', text: (app.library && app.library.messageJa) || 'ライブラリを開けませんでした。' })];
  if (app.lib.error) return [head, h('p', { class: 'field-note field-note--strong', role: 'alert', text: app.lib.error }), button('もう一度読み込む', () => app.refreshLibrary(), { class: 'btn', 'data-k': 'lib:reload' })];

  const all = entries(app);
  const counts = countByKind(all);
  const trashTab = L.tab === 'trash';
  const kind = trashTab || L.tab === 'all' ? null : L.tab;
  const list = sortEntries(filterEntries(all, { kind, q: L.q, tags: L.tags, partType: L.partType, accGroup: L.accGroup, trash: trashTab ? 'only' : 'exclude' }), L.sort);
  const shown = list.slice(0, L.limit);
  const tags = tagCounts(all);
  const partTypes = [...new Set(all.filter((e) => e.kind === 'part' && e.trashedAt === null).map((e) => e.meta.partType))];
  const accGroups = [...new Set(all.filter((e) => e.kind === 'accessory' && e.trashedAt === null).map((e) => e.meta.group).filter(Boolean))];
  const selected = new Set(L.selected);
  const toggleSel = (id) => set({ selected: selected.has(id) ? L.selected.filter((x) => x !== id) : [...L.selected, id] });
  const info = app.lib.info || {};
  const persistJa = { granted: '消えにくい保存を許可されています', 'not-granted': '消えにくい保存は許可されていません', denied: '消えにくい保存は許可されませんでした', unsupported: '消えにくい保存の設定に対応していません' }[info.persist] || '';

  const statusBox = h('section', { class: 'lib-status', 'aria-label': '保存の状態' },
    h('p', {}, h('b', { text: status === 'temporary' ? '一時保存（再読み込みで消えます）' : 'この端末のブラウザに保存' }), persistJa ? '　' + persistJa : ''),
    h('p', { class: 'field-note', text: `衣装設計工房のデータ：${fmtBytes(info.bytes || 0)}（${counts.all + counts.trash}件）` + (info.estimate ? `／このサイト全体の推定使用量：${fmtBytes(info.estimate.usage)}（ほかの工房を含む）` : '') }),
    h('p', { class: 'field-note', 'data-k': 'lib:backupinfo', text: info.backup ? (info.backup.lastBackupAt ? `最後のバックアップ：${fmtDate(info.backup.lastBackupAt)}${info.backup.changedSinceBackup ? '（その後に変更があります）' : '（その後の変更はありません）'}` : (counts.all + counts.trash ? 'まだバックアップを書き出していません。' : '')) : '' }),
    info.invalid ? h('p', { class: 'field-note field-note--strong', 'data-k': 'lib:invalid', text: `読み込めない保存品が ${info.invalid} 件あります（形が壊れているか、この工房より新しい版のデータです）。一覧には出していませんが、消してはいません。` }) : null,
    status === 'persistent' && info.persist !== 'granted' ? h('p', { class: 'field-note', text: 'ブラウザの保存は、容量や設定によって消えることがあります。大切な保存品は、ときどきバックアップを書き出してください。iPhone では、ホーム画面に追加して使うと消えにくくなります（保証ではありません）。' }) : null,
    h('div', { class: 'lib-status-actions' },
      button('バックアップを書き出す', () => app.openEditor({ kind: 'libExport', scope: 'all' }, 'lib:backup'), { class: 'btn btn--sm', 'data-k': 'lib:backup', disabled: !(counts.all + counts.trash) }),
      button('読み込む', () => app.openEditor({ kind: 'libImport', stage: 'input', text: '' }, 'lib:import'), { class: 'btn btn--sm', 'data-k': 'lib:import' }),
      status === 'persistent' && info.persist === 'not-granted' ? button('消えにくい保存を求める', async () => { await app.requestPersistence(true); }, { class: 'btn btn--sm', 'data-k': 'lib:persist' }) : null));

  const tabs = h('div', { class: 'chips chips--tight', role: 'group', 'aria-label': '種類' }, TABS.map((t) =>
    button(`${t.labelJa}（${counts[t.id]}）`, () => set({ tab: t.id, limit: PAGE_SIZE, partType: null, accGroup: null, selected: [], select: false }),
      { class: 'chip chip--small', 'aria-pressed': String(L.tab === t.id), 'data-k': 'lib:tab:' + t.id })));
  const search = h('label', { class: 'search search--small' }, h('span', { class: 'visually-hidden', text: '保存品を検索' }),
    h('input', { type: 'search', placeholder: '名前・タグ・中身で検索（例：パフ、レース）', value: L.q, 'data-k': 'lib:q', oninput: (e) => { L.q = e.target.value; L.limit = PAGE_SIZE; app.render(); } }));
  const TAG_LIMIT = 12;
  const tagChips = tags.length && !trashTab ? h('div', { class: 'field' }, h('h3', { class: 'field-label', text: 'タグ' }),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'タグで絞り込む' },
      (L.tagsOpen ? tags : tags.filter((t, i) => i < TAG_LIMIT || L.tags.includes(t.tag))).map((t) => button(`#${t.tag}（${t.count}）`,
        () => set({ tags: L.tags.includes(t.tag) ? L.tags.filter((x) => x !== t.tag) : [...L.tags, t.tag], limit: PAGE_SIZE }),
        { class: 'chip chip--small', 'aria-pressed': String(L.tags.includes(t.tag)), 'data-k': 'lib:tag:' + t.tag })),
      tags.length > TAG_LIMIT && !L.tagsOpen ? button(`ほかのタグ（${tags.length - TAG_LIMIT}）`, () => set({ tagsOpen: true }), { class: 'more-link', 'data-k': 'lib:tags:more' }) : null)) : null;
  const typeChips = L.tab === 'part' && partTypes.length > 1 ? h('div', { class: 'chips', role: 'group', 'aria-label': '部位で絞り込む' },
    [null, ...partTypes].map((p) => button(p ? getPartType(p)?.labelJa || p : 'すべての部位', () => set({ partType: p, limit: PAGE_SIZE }), { class: 'chip chip--small', 'aria-pressed': String(L.partType === p), 'data-k': 'lib:pt:' + p }))) : null;
  const groupChips = L.tab === 'accessory' && accGroups.length > 1 ? h('div', { class: 'chips', role: 'group', 'aria-label': '小物の分類で絞り込む' },
    [null, ...accGroups].map((g) => button(g ? accessoryGroupLabel(g) : 'すべての分類', () => set({ accGroup: g, limit: PAGE_SIZE }), { class: 'chip chip--small', 'aria-pressed': String(L.accGroup === g), 'data-k': 'lib:ag:' + g }))) : null;
  const sort = h('div', { class: 'seg seg--small', role: 'group', 'aria-label': '並び順' }, SORTS.map((s) =>
    button(s.labelJa, () => set({ sort: s.id }), { 'aria-pressed': String(L.sort === s.id), 'data-k': 'lib:sort:' + s.id })));

  const selList = all.filter((e) => selected.has(e.id));
  const selBar = L.select && !trashTab ? h('div', { class: 'lib-selbar', role: 'group', 'aria-label': 'まとめて操作' },
    h('span', { 'aria-live': 'polite', text: `${selList.length}件を選択中` }),
    button('表示中をすべて選ぶ', () => set({ selected: [...new Set([...L.selected, ...shown.map((e) => e.id)])] }), { class: 'btn btn--sm', 'data-k': 'lib:sel:all' }),
    button('ゴミ箱へ', () => trashEntries(app, selList).then((r) => { if (r.ok) set({ selected: [] }); }), { class: 'btn btn--sm btn--danger', 'data-k': 'lib:sel:trash', disabled: !selList.length }),
    button('書き出す', () => app.openEditor({ kind: 'libExport', scope: 'selection', ids: selList.map((e) => e.id) }, 'lib:sel:export'), { class: 'btn btn--sm', 'data-k': 'lib:sel:export', disabled: !selList.length }),
    h('label', { class: 'select-label lib-seltag' }, 'タグを付ける',
      h('input', { type: 'text', value: L.bulkTag || '', placeholder: '例：冬服', 'data-k': 'lib:sel:tag', oninput: (e) => { L.bulkTag = e.target.value; } })),
    button('付ける', async () => {
      const add = splitTags(L.bulkTag);
      if (!add.length || !selList.length) return;
      let r = { ok: true };
      for (const e of selList) { r = await app.library.repo.updateInfo(e.id, { tags: [...e.tags, ...add] }); if (!r.ok) break; }
      if (r.ok) { app.toast(`${selList.length}件にタグを付けました`); L.bulkTag = ''; } else app.toast(r.messageJa, { error: true });
    }, { class: 'btn btn--sm', 'data-k': 'lib:sel:tagapply', disabled: !selList.length })) : null;

  const trashBar = trashTab ? h('div', { class: 'lib-trashbar' },
    h('p', { class: 'field-note', text: 'ゴミ箱の中身は自動では消えません。追加の候補や通常の検索には出ません。バックアップには含まれます。' }),
    button('ゴミ箱を空にする', () => app.openEditor({ kind: 'libConfirm', title: 'ゴミ箱を空にしますか', message: `ゴミ箱の${counts.trash}件を完全に削除します。元に戻せません。`, confirmLabel: '空にする', danger: true,
      run: async () => (await libWrite(app, () => app.library.repo.emptyTrash(), { success: 'ゴミ箱を空にしました' })).ok }, 'lib:emptytrash'),
    { class: 'btn btn--sm btn--danger', 'data-k': 'lib:emptytrash', disabled: !counts.trash })) : null;

  const cards = shown.map((e) => h('li', {}, L.select && !trashTab
    ? entryCard(app, e, { onClick: () => toggleSel(e.id), selected: selected.has(e.id), k: 'lib:card:' + e.id })
    : entryCard(app, e, { onClick: () => app.openEditor({ kind: 'libDetail', entryId: e.id }, 'lib:card:' + e.id), k: 'lib:card:' + e.id })));
  const emptyText = all.length === 0 ? 'まだ保存品はありません。裁断台の衣装・部位・小物・配色の画面から「ライブラリに保存」できます。' : '条件に合う保存品はありません。';
  return [
    head,
    statusBox,
    tabs, search, tagChips, typeChips, groupChips,
    h('div', { class: 'lib-tools' }, sort,
      trashTab ? null : button(L.select ? '選ぶのをやめる' : '選んでまとめて操作', () => set({ select: !L.select, selected: [] }), { class: 'btn btn--sm', 'aria-pressed': String(!!L.select), 'data-k': 'lib:select' })),
    selBar, trashBar,
    h('p', { class: 'result-count', 'aria-live': 'polite', 'data-k': 'lib:count', text: `${list.length}件` }),
    list.length ? h('ul', { class: 'lib-list' }, cards) : h('p', { class: 'empty', text: emptyText }),
    list.length > shown.length ? button(`さらに表示（残り ${list.length - shown.length}）`, () => set({ limit: L.limit + PAGE_SIZE }), { class: 'btn more-btn', 'data-k': 'lib:more' }) : null,
    h('div', { class: 'lib-foot' },
      button('保存とバックアップについて（使い方）', () => app.go('guide'), { class: 'btn btn--wide', 'data-k': 'lib:guide' }),
      button('作業中の衣装セットをJSONに書き出す', () => app.openEditor({ kind: 'libExport', scope: 'outfit' }, 'lib:exportoutfit'), { class: 'btn btn--wide', 'data-k': 'lib:exportoutfit', disabled: !app.store.get().garments.length }))
  ];
}
