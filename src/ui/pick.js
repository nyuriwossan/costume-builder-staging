/* ベース衣装の選択（新規・追加・ベース変更で共用） */
import { h, button } from './dom.js';
import { catalog, searchGarments, getKind, getGarment } from '../catalog/index.js';
import * as O from '../model/ops.js';
import { savedOf, openUse } from './library.js';
import { filterEntries, sortEntries, entrySummary } from '../library/query.js';

const PAGE = 24;

export function renderPick(app) {
  const p = app.ui.pick;
  const set = (patch) => app.setUi({ pick: { ...p, limit: PAGE, ...patch } });
  const results = searchGarments(p.query, { group: p.group, style: p.style });
  const shown = results.slice(0, p.limit || PAGE);
  const target = p.mode === 'change' ? app.store.get().garments.find((g) => g.iid === p.garment) : null;
  const title = p.mode === 'change' ? 'ベースを変更する' : p.mode === 'add' ? '衣装を追加する' : 'ベース衣装を選ぶ';

  function choose(entry) {
    if (p.mode === 'change' && target) {
      const plan = O.previewBaseChange(app.store.get(), target.iid, entry.id);
      app.go('board');
      app.openEditor({ kind: 'basechange', gIid: target.iid, catalogId: entry.id, plan }, 'card:' + target.iid + ':menu');
      return;
    }
    let iid = null;
    const ok = app.commit((o) => { const r = O.addGarment(o, entry.id); iid = r.iid; return r.outfit; }, `「${entry.labelJa}」を追加`);
    if (ok) {
      app.ui.activeGarment = iid;
      app.go('board');
      const card = document.querySelector(`[data-garment="${iid}"]`);
      if (card) { card.scrollIntoView({ block: 'start' }); const t = card.querySelector('.base'); if (t) t.focus({ preventScroll: true }); }
    }
  }

  // 保存した衣装（単品）：追加・新規のときだけ。カタログと同じ検索語で絞る
  const savedAll = p.mode === 'change' ? [] : savedOf(app, 'garment');
  const source = savedAll.length && p.source === 'saved' ? 'saved' : 'catalog';
  const sourceTabs = savedAll.length ? h('div', { class: 'seg seg--tabs', role: 'group', 'aria-label': '選ぶ元' },
    button('カタログ', () => set({ source: 'catalog' }), { 'aria-pressed': String(source === 'catalog'), 'data-k': 'pick:src:catalog' }),
    button(`保存した衣装（${savedAll.length}）`, () => set({ source: 'saved' }), { 'aria-pressed': String(source === 'saved'), 'data-k': 'pick:src:saved' })) : null;
  if (source === 'saved') {
    const saved = sortEntries(filterEntries(savedAll, { q: p.query }), 'updated');
    const shownSaved = saved.slice(0, p.limit || PAGE);
    return [h('section', { class: 'pick' },
      h('h1', { class: 'page-title', tabindex: '-1' }, title), sourceTabs,
      h('label', { class: 'search' }, h('span', { class: 'visually-hidden', text: '保存した衣装を検索' }),
        h('input', { type: 'search', placeholder: '名前・タグ・中身で検索', value: p.query, 'data-k': 'pick:q', oninput: (e) => { p.query = e.target.value; p.limit = PAGE; app.render(); } })),
      h('p', { class: 'result-count', 'aria-live': 'polite', text: `${saved.length}件` }),
      saved.length ? h('ul', { class: 'cards' }, shownSaved.map((e) => h('li', {},
        button([h('strong', { text: e.name }), h('span', { class: 'card-meta', text: entrySummary(e) }), e.tags.length ? h('span', { class: 'card-meta', text: e.tags.map((t) => '#' + t).join(' ') }) : null],
          () => openUse(app, e, {}, 'pick:saved:' + e.id), { class: 'pick-card', 'data-k': 'pick:saved:' + e.id })))) :
        h('p', { class: 'empty', text: '見つかりませんでした。' }),
      saved.length > shownSaved.length ? button(`さらに表示（残り ${saved.length - shownSaved.length}）`, () => set({ limit: (p.limit || PAGE) + PAGE }), { class: 'btn more-btn', 'data-k': 'pick:more' }) : null)];
  }

  const groups = [{ id: null, labelJa: 'すべて' }, ...catalog.garmentGroups];
  const styles = [{ id: null, labelJa: 'すべて' }, ...catalog.garmentStyles];
  return [
    h('section', { class: 'pick' },
      h('h1', { class: 'page-title', tabindex: '-1' }, title),
      sourceTabs,
      target ? h('p', { class: 'field-note', text: `いまのベース：${getGarment(target.catalogId)?.labelJa || '不明'}。付けている部位のうち、新しいベースに合わないものは削除せず休止します。` }) : null,
      h('label', { class: 'search' }, h('span', { class: 'visually-hidden', text: '衣装を検索' }),
        h('input', { type: 'search', placeholder: '日本語・英語で検索（例：ブラウス、coat）', value: p.query, 'data-k': 'pick:q', 'data-autofocus': true,
          oninput: (e) => { p.query = e.target.value; p.limit = PAGE; app.render(); } })),
      h('div', { class: 'chips chips--tight', role: 'group', 'aria-label': '分類' }, groups.map((g) =>
        button(g.labelJa, () => set({ group: g.id }), { class: 'chip', 'aria-pressed': String(p.group === g.id), 'data-k': 'pick:g:' + g.id }))),
      h('div', { class: 'chips chips--tight', role: 'group', 'aria-label': '様式' }, styles.map((s) =>
        button(s.labelJa, () => set({ style: s.id }), { class: 'chip chip--small', 'aria-pressed': String(p.style === s.id), 'data-k': 'pick:s:' + s.id, disabled: p.group === 'cb_group_ensemble' && s.id !== null }))),
      p.group === 'cb_group_ensemble' ? h('p', { class: 'field-note', text: 'セット衣装は衣装プロンプト工房の基本衣装です。上下や小物を含む一式として扱い、単品に分解しません。' }) : null,
      h('p', { class: 'result-count', 'aria-live': 'polite', text: `${results.length}件` }),
      results.length ? h('ul', { class: 'cards' }, shown.map((g) => h('li', {},
        button([
          h('strong', { text: g.labelJa }),
          h('span', { class: 'card-en', lang: 'en', text: g.en }),
          h('span', { class: 'card-meta' }, g.ensemble ? h('em', { class: 'badge badge--set', text: 'セット衣装' }) : null,
            h('span', { text: g.ensemble ? g.legacyCategoryJa : (getKind(g.kind) || {}).labelJa }))
        ], () => choose(g), { class: 'pick-card', 'data-k': 'pick:item:' + g.id, disabled: target && target.catalogId === g.id })))) :
        h('p', { class: 'empty', text: '見つかりませんでした。別の言葉で検索するか、分類を「すべて」に戻してください。' }),
      results.length > shown.length ? button(`さらに表示（残り ${results.length - shown.length}）`, () => set({ limit: (p.limit || PAGE) + PAGE }), { class: 'btn more-btn', 'data-k': 'pick:more' }) : null)
  ];
}
