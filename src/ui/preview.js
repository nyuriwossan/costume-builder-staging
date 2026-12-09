/* プロンプトの確認（スマホは専用画面、PCは右パネル）。形式とHEX表示、出力目的と表示の補助は端末に記憶する。
 * 表示の補助は衣装プロンプト本体の前か後ろにつなぐだけで、本体と設計データは変えない。 */
import { h, button } from './dom.js';
import { detailedSentences, short, markdown, japaneseStructure } from '../gen/compose.js';
import { PURPOSES, BACKGROUNDS, POSES, POSITIONS, getPurpose, displaySettings, choosePurpose, displayAddition, combineOutput, hasMerfolk } from '../gen/presentation.js';
import { activeWarnings } from '../model/warnings.js';

const FORMATS = [
  { id: 'detailed', labelJa: '詳細版', lang: 'en' },
  { id: 'short', labelJa: '短縮版', lang: 'en' },
  { id: 'markdown', labelJa: 'Markdown', lang: 'en' },
  { id: 'ja', labelJa: '日本語構造', lang: 'ja' }
];

/** 衣装プロンプト本体（従来どおりの出力） */
export function outputText(outfit, format, includeHex) {
  if (format === 'short') return short(outfit, { includeHex });
  if (format === 'markdown') return markdown(outfit, { includeHex });
  if (format === 'ja') return japaneseStructure(outfit);
  return detailedSentences(outfit, { includeHex }).sentences.join('\n');
}

/** 本体と表示用の追加をつないだ出力。text が「この形式でコピー」、body が「衣装だけコピー」の内容 */
export function composedOutput(outfit, format, includeHex, display) {
  const body = outputText(outfit, format, includeHex);
  const s = displaySettings(display);
  return combineOutput(body, displayAddition(outfit, s, format), format, s.position);
}

async function copy(app, text, okMessage = 'コピーしました') {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
    else {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove();
      if (!ok) throw new Error('copy');
    }
    app.toast(okMessage);
  } catch {
    app.toast('コピーできませんでした。文章を長押し（または選択）してコピーしてください。', { error: true });
  }
}

/** 出力欄。追加部分は色と罫線で区別する（コピーの内容は文字列から作るので、見た目の区別は入らない） */
function outputBox(out, lang) {
  const props = { class: 'output', lang, tabindex: '0', 'aria-label': '生成されたプロンプト', 'data-k': 'pv:out' };
  if (!out.addition) return h('pre', props, out.text);
  const add = h('span', { class: 'output-add', title: '表示用の追加' }, out.addition);
  const body = h('span', { class: 'output-body' }, out.body);
  return h('pre', props, ...(out.position === 'start' ? [add, out.separator, body] : [body, out.separator, add]));
}

/* ---------- 出力目的と表示の補助 ---------- */
function choiceRow({ k, label, options, value, onChange, lockedIds = [], note = null }) {
  return h('div', { class: 'field field--tight' },
    h('h3', { class: 'field-label', text: label }),
    h('div', { class: 'seg', role: 'group', 'aria-label': label }, options.map((o) => {
      const locked = lockedIds.includes(o.id);
      return button(o.labelJa, locked ? null : () => onChange(o.id), { 'aria-pressed': String(value === o.id), disabled: locked, 'data-k': `${k}:${o.id}` });
    })),
    note ? h('p', { class: 'field-note', text: note }) : null);
}

function displayPanel(app, s, setDisplay, setPref) {
  const p = getPurpose(s.purpose);
  const open = !!app.prefs.displayOpen;
  const bg = BACKGROUNDS.find((b) => b.id === s.bg);
  const comp = [s.full ? '全身' : '', s.center ? '中央' : ''].filter(Boolean).join('・') || '指定しない';
  const pos = POSITIONS.find((x) => x.id === s.position);
  const summary = `背景 ${bg.labelJa}／ポーズ ${POSES.find((x) => x.id === s.pose).labelJa}／構図 ${comp}／${pos.labelJa}`;
  const notes = [];
  if (p.lock.full) notes.push(`${p.labelJa}では、全身が必ず入ります。`);
  if (p.lock.noCenter) notes.push('三面図は3体を横に並べるため、中央配置は使いません。');
  if (p.lock.poseRequired) notes.push(`${p.labelJa}では、ポーズを「自然な直立」か「腕を少し開く」から選びます。`);
  if (p.lock.bgRequired) notes.push('三面図では、背景を「シンプル」か「白」から選びます。');
  const toggle = (key, label, locked) => button(label, locked ? null : () => setDisplay({ [key]: !s[key] }),
    { class: 'chip', 'aria-pressed': String(!!s[key]), disabled: locked, 'data-k': 'pv:dsp:' + key });
  return h('div', { class: 'display-panel' },
    button([h('span', { class: 'display-panel__title', text: '表示の補助' }), h('span', { class: 'display-panel__summary', text: summary })],
      () => setPref({ displayOpen: !open }), { class: 'display-panel__toggle', 'aria-expanded': String(open), 'data-k': 'pv:dsp:open' }),
    open ? h('div', { class: 'display-panel__body' },
      choiceRow({ k: 'pv:dsp:bg', label: '背景', options: BACKGROUNDS, value: s.bg, onChange: (v) => setDisplay({ bg: v }), lockedIds: p.lock.bgRequired ? ['none'] : [] }),
      choiceRow({ k: 'pv:dsp:pose', label: 'ポーズ', options: POSES, value: s.pose, onChange: (v) => setDisplay({ pose: v }), lockedIds: p.lock.poseRequired ? ['none'] : [] }),
      h('div', { class: 'field field--tight' },
        h('h3', { class: 'field-label', text: '構図' }),
        h('div', { class: 'chips', role: 'group', 'aria-label': '構図' },
          toggle('full', '全身が入る', !!p.lock.full), toggle('center', '中央配置', !!p.lock.noCenter)),
        h('p', { class: 'field-note', text: 'どちらもオフなら、構図は指定しません。' })),
      choiceRow({ k: 'pv:dsp:pos', label: '追加する位置', options: POSITIONS.map((x) => ({ ...x, labelJa: `${x.labelJa}（${x.noteJa}）` })), value: s.position,
        onChange: (v) => setDisplay({ position: v }), note: '衣装プロンプト本体は変えず、表示用の指定を置く位置だけが変わります。' }),
      notes.length ? h('ul', { class: 'display-panel__notes' }, notes.map((n) => h('li', { text: n }))) : null) : null);
}

function purposeNotes(outfit, s, out) {
  const list = [getPurpose(s.purpose).noteJa];
  if (s.purpose === 'tachie') list.push('透明な背景の画像にはなりません。「白」は白地として描かせる指定です。');
  if (s.purpose === 'sheet') list.push('3体を横に並べるため、画像の比率は横長（4:3・16:9 など）がおすすめです。', '三面図の並び方や、3方向で衣装をそろえることは、画像生成AIによっては正確に再現されないことがあります。');
  if (out.addition && hasMerfolk(outfit)) list.push('人魚の衣装があるため、足と立ち姿の指定を尾びれ向けに置き換えています。');
  return list;
}

export function renderPreview(app, { compact = false } = {}) {
  const o = app.store.get();
  const fmt = FORMATS.some((f) => f.id === app.prefs.format) ? app.prefs.format : 'detailed';
  const hex = !!app.prefs.hex;
  const s = displaySettings(app.prefs.display);
  const out = composedOutput(o, fmt, hex, app.prefs.display);
  const issues = detailedSentences(o).issues;
  const lang = FORMATS.find((f) => f.id === fmt).lang;
  const c = compact ? ':c' : '';
  const setPref = (patch) => { Object.assign(app.prefs, patch); app.savePrefs(); app.render(); };
  const setDisplay = (patch) => setPref({ display: { ...s, ...patch } });
  const purpose = getPurpose(s.purpose);
  const posLabel = POSITIONS.find((x) => x.id === s.position).labelJa;
  return [
    h('section', { class: 'preview' + (compact ? ' preview--compact' : '') },
      compact ? h('h2', { class: 'preview-title', text: 'プロンプト' }) : h('h1', { class: 'page-title', tabindex: '-1', text: 'プロンプトを確認' }),
      h('div', { class: 'seg seg--tabs', role: 'group', 'aria-label': '出力形式' }, FORMATS.map((f) =>
        button(f.labelJa, () => setPref({ format: f.id }), { 'aria-pressed': String(fmt === f.id), 'data-k': 'pv:fmt:' + f.id + c }))),
      compact
        ? h('p', { class: 'field-note', 'data-k': 'pv:dsp:line:c', text: `出力目的：${purpose.labelJa}${out.addition ? `（${posLabel}）` : ''}。出力目的と表示の補助は、出力画面で変えられます。` })
        : h('div', { class: 'field purpose' },
          h('h2', { class: 'field-label', text: '出力目的' }),
          h('div', { class: 'seg seg--grid2', role: 'group', 'aria-label': '出力目的' }, PURPOSES.map((x) =>
            button(x.labelJa, () => setPref({ display: choosePurpose(app.prefs.display, x.id) }), { 'aria-pressed': String(s.purpose === x.id), 'data-k': 'pv:purpose:' + x.id }))),
          h('ul', { class: 'purpose-notes' }, purposeNotes(o, s, out).map((n) => h('li', { text: n }))),
          displayPanel(app, s, setDisplay, setPref)),
      fmt === 'ja' ? null : h('div', { class: 'seg seg--small', role: 'group', 'aria-label': '色の表記' },
        button('色名のみ', () => setPref({ hex: false }), { 'aria-pressed': String(!hex), 'data-k': 'pv:hex:off' + c }),
        button('色名＋HEX', () => setPref({ hex: true }), { 'aria-pressed': String(hex), 'data-k': 'pv:hex:on' + c })),
      out.text ? outputBox(out, lang) :
        h('p', { class: 'empty', text: 'まだ出力できる内容がありません。衣装を追加して、色や部位を設定してください。' }),
      out.addition ? h('p', { class: 'field-note output-legend', text: `色の付いた部分が表示用の追加です（${posLabel}）。` }) : null,
      button('この形式でコピー', () => copy(app, out.text), { class: 'btn btn--ink btn--wide', disabled: !out.text, 'data-k': 'pv:copy' + c }),
      out.addition ? button('衣装だけコピー', () => copy(app, out.body, '衣装プロンプトだけをコピーしました'), { class: 'btn btn--wide btn--sm', 'data-k': 'pv:copybody' + c }) : null,
      issues.length ? h('div', { class: 'issues' }, h('h3', { class: 'field-label', text: '出力していない指定' }),
        h('ul', {}, issues.map((i) => h('li', { text: i.messageJa })))) : null,
      (() => { const ws = activeWarnings(o); return ws.length ? button(`確認事項 ${ws.length}件を見る`, () => app.openEditor({ kind: 'warnings' }, 'pv:warn' + c), { class: 'btn btn--wide', 'data-k': 'pv:warn' + c }) : null; })(),
      compact ? null : button('裁断台へ戻る', () => app.go('board'), { class: 'btn btn--wide', 'data-k': 'pv:back' }))
  ];
}
