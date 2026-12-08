/* 画面全体の状態と描画の振り分け。
 * 画面の位置は #start / #pick / #board / #preview の単純なハッシュで表す（埋め込み表示でも壊れない形）。
 * 設計データ（store）と画面の状態（ui）を分ける。開閉・展開・画面遷移は ui だけを変え、設計データには触れない。 */
import { h, button, snapshotFocus, restoreFocus } from './dom.js';
import { createStore } from '../core/store.js';
import { createStorage, memoryArea, KEYS } from '../core/storage.js';
import { createOutfit, validateOutfit } from '../model/schema.js';
import { OpError } from '../model/ops.js';
import { renderStart } from './start.js';
import { renderPick } from './pick.js';
import { renderBoard, renderOutline } from './board.js';
import { renderEditor, editorAlive } from './editors.js';
import { renderPreview } from './preview.js';
import { openLibrary, entryBytes, persistenceState, requestPersistence, originEstimate } from '../library/index.js';
import { renderLibrary, renderLibrarySheet } from './library.js';
import { renderGuide } from './guide.js';
import { EDITION } from '../core/env.js';
import { PAGE_SIZE } from '../library/query.js';

const DESKTOP = '(min-width: 1024px)';

export function startApp(root) {
  const local = (() => { try { return window.localStorage; } catch { return null; } })();
  let storage = createStorage(local || memoryArea());
  let storageOk = storage.available();
  if (!storageOk) storage = createStorage(memoryArea());

  const prefs = { format: 'detailed', hex: false, ...(storage.read(KEYS.prefs, {}) || {}) };
  let initial = createOutfit();
  let loadNote = null;
  const saved = storage.read(KEYS.draft, null);
  if (saved) {
    const v = validateOutfit(saved);
    if (v.ok) initial = saved;
    else {
      // 壊れた下書きは上書きする前に控えへ移す
      storage.write(KEYS.draft + '.unreadable', saved);
      loadNote = '前回の下書きを読み込めなかったため、新しく始めます（元のデータは控えとして残しています）。';
    }
  }
  const store = createStore(initial);
  const hasDraft = initial.garments.length > 0;

  const app = {
    store, storage, prefs,
    ui: { route: location.hash === '#library' ? 'library' : location.hash === '#guide' ? 'guide' : hasDraft ? 'board' : 'start', editor: null,
      lib: { tab: 'all', q: '', tags: [], partType: null, accGroup: null, sort: 'updated', limit: PAGE_SIZE, select: false, selected: [], bulkTag: '', tagsOpen: false }, folded: {}, moreOpen: {}, activeGarment: null, pick: { query: '', group: null, style: null, mode: 'new' },
      expand: {}, saveState: storageOk ? 'idle' : 'unavailable', saveMessage: storageOk ? '' : 'このブラウザでは保存できないため、閉じると設計は消えます。', banner: loadNote, toast: null },
    isDesktop: () => window.matchMedia(DESKTOP).matches,
    setUi(patch) { Object.assign(app.ui, patch); render(); },
    /** 設計データを確定する。失敗は画面に表示し、状態は変えない */
    /** 設計を変更する。label は「〜を追加」「〜を変更」のように、サ変名詞（追加・変更・削除・複製・解除・設定・維持・再表示・開始・反転・適用）で終える。
     *  通知は label + 'しました'、取り消しの通知は「label」を元に戻しました、になる */
    commit(fnOrOutfit, label, { toast = true } = {}) {
      try {
        const next = typeof fnOrOutfit === 'function' ? fnOrOutfit(store.get()) : fnOrOutfit;
        const changed = store.commit(next, label);
        if (changed && toast) app.toast(label + 'しました', { undo: true });
        return true;
      } catch (e) {
        app.toast(e instanceof OpError ? e.messageJa : '操作できませんでした：' + e.message, { error: true });
        return false;
      }
    },
    /** 通知。undo は裁断台の「元に戻す」、action はそれ以外の取り消し（ライブラリのゴミ箱から戻すなど） */
    toast(message, { undo = false, error = false, action = null } = {}) {
      clearTimeout(app._toastTimer);
      app.ui.toast = { message, undo, error, action };
      renderToast();
      app._toastTimer = setTimeout(() => { app.ui.toast = null; renderToast(); }, error ? 7000 : action ? 8000 : 5000);
    },
    undo() { const l = store.undo(); if (l) app.toast(`「${l}」を元に戻しました`); },
    redo() { const l = store.redo(); if (l) app.toast(`「${l}」をやり直しました`); },
    /** 編集画面を開く。trigger は閉じたときにフォーカスを戻す要素の data-k */
    openEditor(editor, trigger) {
      app._returnFocus = trigger || (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.k) || null;
      const wasOpen = !!app.ui.editor;
      app.ui.editor = editor;
      app.ui.expand = {};
      if (!wasOpen && !app.isDesktop() && !app._sheetPushed) { history.pushState({ sheet: true }, '', location.hash); app._sheetPushed = true; }
      render();
      const heading = document.querySelector('#side .editor-title');
      if (heading) heading.focus({ preventScroll: true });
      const sheet = document.querySelector('#side');
      if (sheet) sheet.scrollTop = 0;
    },
    /** 編集画面を閉じる。編集対象が消えて描画中にすでに閉じていた場合も、
     *  シートの表示・背面の inert・履歴の後始末は必ず行う（削除直後に操作不能になる不具合の対策） */
    closeEditor({ fromHistory = false } = {}) {
      const wasOpen = !!app.ui.editor;
      if (!wasOpen && !app._sheetPushed && !document.body.classList.contains('sheet-open')) return;
      app.ui.editor = null;
      if (!fromHistory && app._sheetPushed && history.state && history.state.sheet) { app._skipPop = true; history.back(); }
      app._sheetPushed = false;
      render();
      returnFocus();
    },
    go(route, patch = {}) {
      Object.assign(app.ui, patch, { route, editor: null });
      app._sheetPushed = false;
      const hash = { start: '#start', pick: '#pick', board: '#board', preview: '#preview', library: '#library', guide: '#guide' }[route] || '#start';
      if (location.hash !== hash) history.pushState({}, '', hash);
      render();
      window.scrollTo(0, 0);
      const main = document.querySelector('#main h1, #main [data-autofocus]');
      if (main) main.focus({ preventScroll: true });
    },
    savePrefs() { storage.write(KEYS.prefs, app.prefs); },
    /** ライブラリ（マイライブラリ）を開く。開けないときの状態は常設の表示で示す（library.status）。
     *  allowTemporary は「一時保存で続ける」を利用者が選んだときだけ true にする */
    library: { status: 'opening', repo: null, messageJa: null },
    /** ライブラリの一覧の写し（保存先から読み直したもの）と、保存の状態 */
    lib: { loaded: false, entries: [], error: null, info: {} },
    async openLibrary({ allowTemporary = false } = {}) {
      const prev = app.library && app.library.repo;
      try {
        const lib = await openLibrary({ storage, allowTemporary });
        if (prev) { try { prev.close(); } catch { /* 閉じられなくても続ける */ } }
        app.library = lib;
        if (lib.repo) lib.repo.subscribe(() => scheduleLibraryRefresh());
      } catch (e) {
        app.library = { status: 'unavailable', repo: null, messageJa: 'ライブラリを開けませんでした（' + (e && e.message) + '）。ページを再読み込みしてください。' };
      }
      renderBanner();
      await app.refreshLibrary();
      return app.library;
    },
    /** 保存先から一覧を読み直す（別のタブの変更も含む） */
    async refreshLibrary() {
      const lib = app.library;
      const seq = (app._libSeq = (app._libSeq || 0) + 1);
      if (!lib || !lib.repo || (lib.status !== 'persistent' && lib.status !== 'temporary')) {
        app.lib = { loaded: true, entries: [], error: null, info: {} }; render(); return;
      }
      try {
        const list = await lib.repo.list({ trash: 'include' });
        const backup = await lib.repo.backupStatus();
        const scan = await lib.repo.scan(); // 読めない保存品（壊れている・新しい版）は一覧に出さず、件数だけ知らせる
        if (seq !== app._libSeq) return;
        app.lib = { ...app.lib, loaded: true, entries: list, error: null, info: { ...app.lib.info, backup, invalid: scan.invalid.length, bytes: list.reduce((n, e) => n + entryBytes(e), 0) } };
      } catch (e) {
        if (seq !== app._libSeq) return;
        app.lib = { ...app.lib, loaded: true, error: (e && e.messageJa) || 'ライブラリを読み込めませんでした。' };
      }
      render();
      const [persist, estimate] = await Promise.all([persistenceState(), originEstimate()]);
      if (seq !== app._libSeq) return;
      app.lib.info = { ...app.lib.info, persist: app.lib.info.persist === 'denied' && persist !== 'granted' ? 'denied' : persist, estimate };
      if (app.ui.route === 'library') render();
    },
    /** 永続化を求める。初めて保存品を作ったとき（自動）と、ライブラリ画面のボタン（明示）から呼ぶ */
    async requestPersistence(explicit = false) {
      if (!app.library || app.library.status !== 'persistent') return null;
      const r = await requestPersistence();
      app.lib.info = { ...app.lib.info, persist: r };
      if (explicit) app.toast(r === 'granted' ? '消えにくい保存が許可されました' : r === 'denied' ? '消えにくい保存は許可されませんでした。ときどきバックアップを書き出してください。' : 'このブラウザは消えにくい保存の設定に対応していません。');
      render();
      return r;
    },
    afterLibrarySave() { if (!app._persistAsked) { app._persistAsked = true; app.requestPersistence(false); } }
  };

  /* 自動保存（設計データが変わったときだけ） */
  let saveTimer = null;
  store.subscribe(() => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (app.ui.saveState === 'unavailable') return;
      const r = storage.write(KEYS.draft, store.get());
      app.ui.saveState = r.ok ? 'saved' : 'error';
      app.ui.saveMessage = r.ok ? '' : r.messageJa;
      renderHeader();
    }, 300);
    render();
  });

  window.addEventListener('popstate', () => {
    if (app._skipPop) { app._skipPop = false; return; }
    if (app.ui.editor || app._sheetPushed) { app._sheetPushed = false; app.closeEditor({ fromHistory: true }); return; }
    const route = { '#pick': 'pick', '#board': 'board', '#preview': 'preview', '#library': 'library', '#guide': 'guide' }[location.hash] || (store.get().garments.length ? 'board' : 'start');
    app.ui.route = route; render();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && app.ui.editor) { e.preventDefault(); app.closeEditor(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault(); e.shiftKey ? app.redo() : app.undo();
    }
  });
  window.matchMedia(DESKTOP).addEventListener('change', () => render());
  // ソフトウェアキーボードで見える高さが変わったら、シートの最大高さを合わせる
  if (window.visualViewport) {
    const fit = () => document.documentElement.style.setProperty('--vvh', window.visualViewport.height + 'px');
    window.visualViewport.addEventListener('resize', fit);
    fit();
  }

  /* ライブラリの変更通知（同じタブ・別のタブ）をまとめて読み直す */
  let libRefreshQueued = false;
  function scheduleLibraryRefresh() {
    if (libRefreshQueued) return;
    libRefreshQueued = true;
    setTimeout(() => { libRefreshQueued = false; app.refreshLibrary(); }, 0);
  }

  /* ---------- 描画 ---------- */
  /** 子要素を入れ替える。null・false は飛ばす（replaceChildren は null を文字列「null」にしてしまうため） */
  const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  const header = h('header', { class: 'top', id: 'top' });
  const banner = h('div', { id: 'banner' });
  const layout = h('div', { class: 'layout', id: 'layout' });
  const outline = h('nav', { class: 'outline', id: 'outline', 'aria-label': '衣装セットの構成' });
  const main = h('main', { id: 'main', class: 'main' });
  const side = h('aside', { id: 'side', class: 'side', 'data-scroll-k': 'side' });
  const scrim = h('div', { class: 'scrim', id: 'scrim', onclick: () => app.closeEditor() });
  const dock = h('div', { class: 'dock', id: 'dock' });
  const toastEl = h('div', { class: 'toast', id: 'toast', role: 'status', 'aria-live': 'polite' });
  layout.append(outline, main, side);
  root.append(header, banner, layout, scrim, dock, toastEl);

  function renderHeader() {
    const o = store.get();
    const status = { idle: '', saved: '自動保存しました', error: '保存できませんでした', unavailable: '保存できない環境です' }[app.ui.saveState];
    if (app.ui.route === 'library' || app.ui.route === 'guide') {
      // ライブラリ・使い方の画面：裁断台の「元に戻す」はライブラリの操作を含まないため、ここには出さない
      const toBoard = o.garments.length > 0;
      fill(header,
        button('←', () => app.go(toBoard ? 'board' : 'start'), { class: 'btn btn--icon', 'aria-label': toBoard ? '裁断台へ戻る' : 'はじめの画面へ戻る', 'data-k': 'top:back' }),
        h('div', { class: 'top-title' }, h('span', { class: 'brand', text: app.ui.route === 'library' ? 'ライブラリ' : '使い方' })));
      return;
    }
    fill(header,
      app.ui.route === 'start' ? h('span', { class: 'brand', text: '衣装設計工房' })
        : button('←', () => app.go(app.ui.route === 'board' ? 'start' : 'board'), { class: 'btn btn--icon', 'aria-label': app.ui.route === 'board' ? 'はじめの画面へ戻る' : '裁断台へ戻る', 'data-k': 'top:back' }),
      app.ui.route === 'start' ? null : h('div', { class: 'top-title' },
        button(o.name || '名前のない衣装セット', () => app.openEditor({ kind: 'rename', draft: o.name }, 'top:name'), { class: 'title-btn', 'data-k': 'top:name', 'aria-label': `衣装セットの名前：${o.name || '未設定'}。押すと変更できます` }),
        h('small', { class: app.ui.saveState === 'error' || app.ui.saveState === 'unavailable' ? 'is-error' : '', text: status })),
      app.ui.route === 'start' ? null : h('div', { class: 'top-actions' },
        button('↶', () => app.undo(), { class: 'btn btn--icon', 'aria-label': '元に戻す', disabled: !store.canUndo(), 'data-k': 'top:undo' }),
        button('↷', () => app.redo(), { class: 'btn btn--icon', 'aria-label': 'やり直す', disabled: !store.canRedo(), 'data-k': 'top:redo' })));
  }
  function renderBanner() {
    const msgs = [app.ui.banner, app.ui.saveState !== 'saved' && app.ui.saveMessage].filter(Boolean);
    fill(banner, EDITION === 'staging' ? h('p', { class: 'banner banner--staging', 'data-k': 'banner:staging', text: '検証版です。本番とは別の保存領域を使います。ここで作った設計や保存品は、本番には表示されません。' }) : null, libraryNotice(), ...msgs.map((m) => h('p', { class: 'banner', role: 'alert', text: m })));
  }
  /** ライブラリが端末に保存されていないときの常設の表示（通常の永続保存と区別する）。閉じるボタンは置かない */
  function libraryNotice() {
    const lib = app.library;
    if (!lib || (lib.status !== 'temporary' && lib.status !== 'unavailable')) return null;
    const temporary = lib.status === 'temporary';
    return h('div', { class: 'banner banner--library' + (temporary ? '' : ' is-error'), role: 'status', 'data-k': 'banner:library' },
      h('strong', { class: 'banner-title', text: temporary ? 'ライブラリは一時保存です' : 'ライブラリを開けません' }),
      h('p', { class: 'banner-text', text: lib.messageJa }),
      temporary ? null : h('div', { class: 'banner-actions' },
        button('再読み込み', () => location.reload(), { class: 'btn btn--sm', 'data-k': 'banner:library:reload' }),
        button('一時保存で続ける', () => app.openLibrary({ allowTemporary: true }), { class: 'btn btn--sm', 'data-k': 'banner:library:temporary' })));
  }
  function renderToast() {
    const t = app.ui.toast;
    toastEl.classList.toggle('is-shown', !!t);
    toastEl.classList.toggle('is-error', !!(t && t.error));
    fill(toastEl, ...(t ? [h('span', { text: t.message }),
      t.undo ? button('元に戻す', () => { app.ui.toast = null; renderToast(); app.undo(); }, { class: 'toast-undo', 'data-k': 'toast:undo' }) : null,
      t.action ? button(t.action.label, () => { app.ui.toast = null; renderToast(); t.action.run(); }, { class: 'toast-undo', 'data-k': t.action.k || 'toast:action' }) : null] : []));
  }
  function render() {
    const snap = snapshotFocus(document.body);
    const route = app.ui.route;
    document.body.dataset.route = route;
    // 編集対象が消えていたら、描画の前に編集画面を閉じる（シートと inert の状態を内容と食い違わせない）
    if (app.ui.editor && !editorAlive(app)) {
      app.ui.editor = null;
      if (app._sheetPushed && history.state && history.state.sheet) { app._skipPop = true; history.back(); }
      app._sheetPushed = false;
      queueMicrotask(returnFocus);
    }
    const sheetOpen = !!app.ui.editor && !app.isDesktop();
    document.body.classList.toggle('sheet-open', sheetOpen);
    renderHeader();
    renderBanner();
    fill(outline, ...(route === 'board' ? renderOutline(app) : []));
    main.replaceChildren(...({ start: renderStart, pick: renderPick, board: renderBoard, preview: renderPreview, library: renderLibrary, guide: renderGuide }[route] || renderStart)(app).filter(Boolean));
    // 右パネル（PC）／ボトムシート（スマホ）
    if (app.ui.editor) {
      side.setAttribute('role', sheetOpen ? 'dialog' : 'region');
      if (sheetOpen) side.setAttribute('aria-modal', 'true'); else side.removeAttribute('aria-modal');
      side.setAttribute('aria-label', '編集');
      side.replaceChildren(...(app.ui.editor.kind.startsWith('lib') ? renderLibrarySheet(app, app.ui.editor) : renderEditor(app)).filter(Boolean));
      if (!app.ui.editor) { render(); return; } // 念のため：描画中に閉じた場合は描き直す
    } else if (route === 'board' && app.isDesktop()) {
      side.setAttribute('role', 'region'); side.removeAttribute('aria-modal');
      side.setAttribute('aria-label', 'プロンプトのプレビュー');
      side.replaceChildren(...renderPreview(app, { compact: true }).filter(Boolean));
    } else side.replaceChildren();
    side.classList.toggle('is-open', !!app.ui.editor);
    scrim.classList.toggle('is-shown', sheetOpen);
    // 内容の後ろを操作できないようにする（シート表示中）
    for (const el of [header, main, outline, dock]) { if (sheetOpen) el.setAttribute('inert', ''); else el.removeAttribute('inert'); }
    const o = store.get();
    dock.hidden = route !== 'board' || sheetOpen;
    dock.replaceChildren(h('span', { class: 'dock-hint', text: `衣装 ${o.garments.length}` }),
      app.isDesktop() ? button('出力画面を開く', () => app.go('preview'), { class: 'btn btn--ink', 'data-k': 'dock:preview' })
        : button('プロンプトを確認', () => app.go('preview'), { class: 'btn btn--ink', 'data-k': 'dock:preview' }));
    restoreFocus(document.body, snap);
  }
  app.render = render;

  /** 閉じたあとのフォーカス。開いたボタンが消えていれば（衣装の削除など）裁断台の見出しへ */
  function returnFocus() {
    const back = app._returnFocus && document.querySelector(`[data-k="${CSS.escape(app._returnFocus)}"]`);
    if (back) { back.focus({ preventScroll: false }); return; }
    const a = document.activeElement;
    if (a && a !== document.body && document.body.contains(a)) return;
    const fallback = document.querySelector('#main h1, #main [data-autofocus]');
    if (fallback) { if (!fallback.hasAttribute('tabindex')) fallback.setAttribute('tabindex', '-1'); fallback.focus({ preventScroll: true }); }
  }
  render();
  app.openLibrary(); // 非同期。開けた結果は常設の表示（renderBanner）に反映する
  return app;
}
