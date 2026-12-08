/* プロンプトの確認（スマホは専用画面、PCは右パネル）。形式とHEX表示は端末に記憶する。 */
import { h, button } from './dom.js';
import { detailedSentences, short, markdown, japaneseStructure } from '../gen/compose.js';
import { activeWarnings } from '../model/warnings.js';

const FORMATS = [
  { id: 'detailed', labelJa: '詳細版', lang: 'en' },
  { id: 'short', labelJa: '短縮版', lang: 'en' },
  { id: 'markdown', labelJa: 'Markdown', lang: 'en' },
  { id: 'ja', labelJa: '日本語構造', lang: 'ja' }
];

export function outputText(outfit, format, includeHex) {
  if (format === 'short') return short(outfit, { includeHex });
  if (format === 'markdown') return markdown(outfit, { includeHex });
  if (format === 'ja') return japaneseStructure(outfit);
  return detailedSentences(outfit, { includeHex }).sentences.join('\n');
}

async function copy(app, text) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove();
      if (!ok) throw new Error('copy');
    }
    app.toast('コピーしました');
  } catch {
    app.toast('コピーできませんでした。文章を長押し（または選択）してコピーしてください。', { error: true });
  }
}

export function renderPreview(app, { compact = false } = {}) {
  const o = app.store.get();
  const fmt = FORMATS.some((f) => f.id === app.prefs.format) ? app.prefs.format : 'detailed';
  const hex = !!app.prefs.hex;
  const text = outputText(o, fmt, hex);
  const issues = detailedSentences(o).issues;
  const lang = FORMATS.find((f) => f.id === fmt).lang;
  const setPref = (patch) => { Object.assign(app.prefs, patch); app.savePrefs(); app.render(); };
  return [
    h('section', { class: 'preview' + (compact ? ' preview--compact' : '') },
      compact ? h('h2', { class: 'preview-title', text: 'プロンプト' }) : h('h1', { class: 'page-title', tabindex: '-1', text: 'プロンプトを確認' }),
      h('div', { class: 'seg seg--tabs', role: 'group', 'aria-label': '出力形式' }, FORMATS.map((f) =>
        button(f.labelJa, () => setPref({ format: f.id }), { 'aria-pressed': String(fmt === f.id), 'data-k': 'pv:fmt:' + f.id + (compact ? ':c' : '') }))),
      fmt === 'ja' ? null : h('div', { class: 'seg seg--small', role: 'group', 'aria-label': '色の表記' },
        button('色名のみ', () => setPref({ hex: false }), { 'aria-pressed': String(!hex), 'data-k': 'pv:hex:off' + (compact ? ':c' : '') }),
        button('色名＋HEX', () => setPref({ hex: true }), { 'aria-pressed': String(hex), 'data-k': 'pv:hex:on' + (compact ? ':c' : '') })),
      text ? h('pre', { class: 'output', lang, tabindex: '0', 'aria-label': '生成されたプロンプト', text }) :
        h('p', { class: 'empty', text: 'まだ出力できる内容がありません。衣装を追加して、色や部位を設定してください。' }),
      button('この形式でコピー', () => copy(app, text), { class: 'btn btn--ink btn--wide', disabled: !text, 'data-k': 'pv:copy' + (compact ? ':c' : '') }),
      issues.length ? h('div', { class: 'issues' }, h('h3', { class: 'field-label', text: '出力していない指定' }),
        h('ul', {}, issues.map((i) => h('li', { text: i.messageJa })))) : null,
      (() => { const ws = activeWarnings(o); return ws.length ? button(`確認事項 ${ws.length}件を見る`, () => app.openEditor({ kind: 'warnings' }, 'pv:warn' + (compact ? ':c' : '')), { class: 'btn btn--wide', 'data-k': 'pv:warn' + (compact ? ':c' : '') }) : null; })(),
      compact ? null : button('裁断台へ戻る', () => app.go('board'), { class: 'btn btn--wide', 'data-k': 'pv:back' }))
  ];
}
