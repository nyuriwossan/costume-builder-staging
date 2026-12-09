/* 表示用の追加（衣装を見せるための出力補助）。
 *
 * - 衣装プロンプト本体（compose.js の出力）は一切変えない。追加は本体の前か後ろに、区切りを挟んでつなぐだけ。
 * - 設定は端末の表示設定（prefs.display）に置く。設計データ・保存品・JSON には入れない。
 * - 出力目的に欠かせない指定（lock）は、保存値が何であっても出力に反映される（不正な値は初期値に戻して読む）。
 * - 人魚系のセット衣装があるときは、足と立ち姿の語を尾びれ向けの語に置き換える。 */
import { getGarment } from '../catalog/index.js';
import { capitalize } from './english.js';

export const BACKGROUNDS = [
  { id: 'none', labelJa: '指定しない' },
  { id: 'simple', labelJa: 'シンプル', longJa: 'シンプル背景', tag: 'simple background', clause: 'against a simple background' },
  { id: 'white', labelJa: '白', longJa: '白背景', tag: 'white background', clause: 'on a plain white background' }
];
export const POSES = [
  { id: 'none', labelJa: '指定しない' },
  { id: 'natural', labelJa: '自然な直立' },
  { id: 'open', labelJa: '腕を少し開く' }
];
export const POSITIONS = [
  { id: 'end', labelJa: '末尾に追加', noteJa: '衣装優先' },
  { id: 'start', labelJa: '先頭に追加', noteJa: '構図優先' }
];

/* lock … その目的で外せない指定。full：全身は常にオン／poseRequired：ポーズの「指定しない」は選べない／
 *         bgRequired：背景の「指定しない」は選べない／noCenter：中央配置は使わない（3体を並べるため） */
export const PURPOSES = [
  { id: 'normal', labelJa: '通常のイラスト', noteJa: '表示用の指定は加えません。必要なものだけ「表示の補助」で選べます。',
    defaults: { bg: 'none', pose: 'none', full: false, center: false }, lock: {} },
  { id: 'fullbody', labelJa: '全身表示', noteJa: '衣装の全体が見えるよう、頭から足先まで切れずに、直立で描かせます。',
    defaults: { bg: 'simple', pose: 'open', full: true, center: true }, lock: { full: true, poseRequired: true } },
  { id: 'sheet', labelJa: '三面図', noteJa: '正面・側面・背面の3方向を、1枚の画像に横並びで描かせる設定資料用の指定です。',
    defaults: { bg: 'white', pose: 'open', full: true, center: false }, lock: { full: true, poseRequired: true, bgRequired: true, noCenter: true } },
  { id: 'tachie', labelJa: '立ち絵', noteJa: '一人で正面を向いて立つ、背景のない人物画を意図した指定です。',
    defaults: { bg: 'white', pose: 'natural', full: true, center: true }, lock: { poseRequired: true } }
];
export const DEFAULT_DISPLAY = Object.freeze({ purpose: 'normal', ...PURPOSES[0].defaults, position: 'end' });

export const getPurpose = (id) => PURPOSES.find((p) => p.id === id) || PURPOSES[0];
const has = (list, id) => list.some((x) => x.id === id);

/** 保存値を読み、目的の lock を当てはめた実効値を返す。保存値そのものは変えない */
export function displaySettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const p = getPurpose(r.purpose);
  const d = p.defaults;
  const s = {
    purpose: p.id,
    bg: has(BACKGROUNDS, r.bg) ? r.bg : d.bg,
    pose: has(POSES, r.pose) ? r.pose : d.pose,
    full: typeof r.full === 'boolean' ? r.full : d.full,
    center: typeof r.center === 'boolean' ? r.center : d.center,
    position: has(POSITIONS, r.position) ? r.position : 'end'
  };
  if (p.lock.full) s.full = true;
  if (p.lock.noCenter) s.center = false;
  if (p.lock.poseRequired && s.pose === 'none') s.pose = d.pose;
  if (p.lock.bgRequired && s.bg === 'none') s.bg = d.bg;
  return s;
}

/** 目的を選んだときの保存値。同じ目的なら今の値をそのまま返す（リセットしない）。追加位置は目的と独立に保つ */
export function choosePurpose(raw, purposeId) {
  const cur = displaySettings(raw);
  if (cur.purpose === purposeId) return { ...cur };
  const p = getPurpose(purposeId);
  return { purpose: p.id, ...p.defaults, position: cur.position };
}

/** 人魚系のセット衣装を含むか */
export function hasMerfolk(outfit) {
  return (outfit.garments || []).some((g) => { const e = getGarment(g.catalogId); return !!(e && e.legacyCategory === 'merfolk'); });
}

/* ---------- 語の組み立て ---------- */
function poseWords(pose, { sheet, tail }) {
  if (pose === 'none') return { tags: [], clause: '' };
  const stand = tail ? 'upright pose' : 'standing';
  const neutral = tail ? 'neutral upright pose' : 'neutral standing pose';
  if (sheet) {
    return pose === 'open'
      ? { tags: [neutral, 'arms slightly away from the body'], clause: `in a ${neutral} with the arms held slightly away from the body` }
      : { tags: [neutral, 'arms at sides'], clause: `in a ${neutral} with the arms at the sides` };
  }
  const lead = tail ? 'upright' : 'standing';
  return pose === 'open'
    ? { tags: [stand, 'arms slightly away from the body'], clause: `${lead} with the arms held slightly away from the body` }
    : { tags: [stand, 'relaxed natural pose', 'arms at sides'], clause: `${tail ? 'upright' : 'standing upright'} in a relaxed natural pose with the arms at the sides` };
}

/** 表示用の語。tags は短縮版、sentences は詳細版・Markdown 用。何も指定がなければ空 */
export function displayWords(settings, { tail = false } = {}) {
  const s = displaySettings(settings);
  const bg = BACKGROUNDS.find((b) => b.id === s.bg);
  const sheet = s.purpose === 'sheet';
  const pose = poseWords(s.pose, { sheet, tail });
  // 人魚：尾びれの先端まで画面内に収める（2026-12-09 強化）
  const visible = tail ? ['entire tail visible', 'tail fin fully in frame'] : ['feet visible'];
  const toEnd = tail ? 'from head to the tip of the tail fin, with the entire tail and tail fin fully inside the frame' : 'from head to toe with the feet visible';
  const tags = [];
  const sentences = [];
  const center = s.center ? 'centered in the frame' : '';
  if (s.purpose === 'sheet') {
    tags.push('outfit reference sheet', 'character turnaround', 'three views side by side', 'front view', 'side view', 'back view',
      'same character in every view', 'same outfit in every view', 'consistent proportions', 'same scale', 'orthographic views',
      'full body', 'uncropped', ...visible, ...pose.tags);
    if (bg.tag) tags.push(bg.tag);
    sentences.push('Outfit reference sheet, a character turnaround with three views side by side in a single image: the front view, side view, and back view of the same character wearing the same outfit in every view.');
    const rest = [`each view is full body and uncropped ${toEnd}`,
      'drawn at the same scale with consistent proportions',
      'shown as orthographic views without perspective distortion', pose.clause, bg.clause].filter(Boolean);
    sentences.push(capitalize(rest.join(', ')) + '.');
  } else if (s.purpose === 'fullbody') {
    tags.push('full body', 'uncropped', ...visible, 'outfit clearly visible', ...pose.tags);
    if (s.center) tags.push('centered composition');
    if (bg.tag) tags.push(bg.tag);
    const bits = ['Full-body view showing the entire outfit clearly',
      'uncropped ' + toEnd,
      pose.clause, center, bg.clause].filter(Boolean);
    sentences.push(bits.join(', ') + '.');
  } else if (s.purpose === 'tachie') {
    tags.push(tail ? 'upright character illustration' : 'character standing illustration', 'solo', 'facing viewer');
    if (s.full) tags.push('full body');
    tags.push(...pose.tags);
    if (s.center) tags.push('centered composition');
    if (bg.tag) tags.push(bg.tag);
    const bits = [(tail ? 'Upright character illustration' : 'Character standing illustration') + ' of a single character facing the viewer',
      s.full ? 'full body' : '', pose.clause, center, bg.clause].filter(Boolean);
    sentences.push(bits.join(', ') + '.');
  } else {
    if (s.full) tags.push('full body');
    if (s.center) tags.push('centered composition');
    tags.push(...pose.tags);
    if (bg.tag) tags.push(bg.tag);
    const bits = [s.full ? 'full body' : '', center, pose.clause, bg.clause].filter(Boolean);
    if (bits.length) sentences.push(capitalize(bits.join(', ')) + '.');
  }
  return { tags: [...new Set(tags)], sentences };
}

/** 日本語構造一覧に添える設定内容 */
export function displaySummaryJa(settings, { tail = false } = {}) {
  const s = displaySettings(settings);
  const p = getPurpose(s.purpose);
  const comp = [s.full ? '全身が入る' : '', s.center ? '中央配置' : ''].filter(Boolean).join('・') || '指定しない';
  const pos = POSITIONS.find((x) => x.id === s.position);
  const lines = ['表示用の追加',
    `　出力目的：${p.labelJa}`,
    `　構図：${comp}`,
    `　ポーズ：${POSES.find((x) => x.id === s.pose).labelJa}`,
    `　背景：${(BACKGROUNDS.find((x) => x.id === s.bg).longJa) || '指定しない'}`,
    `　追加位置：${pos.labelJa}（${pos.noteJa}）`];
  if (tail) lines.push('　人魚の衣装があるため、足と立ち姿の指定を尾びれ向けに置き換えています');
  return lines.join('\n');
}

/** 表示用の指定が一つでもあるか（通常のイラストで、すべて指定しないなら false） */
export function hasDisplay(settings) {
  return displayWords(settings).tags.length > 0;
}

/** 形式ごとの追加部分。指定がなければ '' */
export function displayAddition(outfit, settings, format) {
  if (!hasDisplay(settings)) return '';
  const tail = hasMerfolk(outfit);
  if (format === 'ja') return displaySummaryJa(settings, { tail });
  const w = displayWords(settings, { tail });
  if (format === 'short') return w.tags.join(', ');
  if (format === 'markdown') return ['## Presentation', ...w.sentences.map((x) => '- ' + x)].join('\n');
  return w.sentences.join(' ');
}

const SEPARATOR = { detailed: '\n', short: ', ', markdown: '\n', ja: '\n' };

/**
 * 本体と追加をつなぐ。本体が空なら何も出さない（追加だけを出さない）。
 * @returns {{ text: string, body: string, addition: string, position: 'start'|'end', separator: string }}
 */
export function combineOutput(body, addition, format, position = 'end') {
  if (!body || !addition) return { text: body || '', body: body || '', addition: '', position, separator: '' };
  const sep = SEPARATOR[format] || '\n';
  return { text: position === 'start' ? addition + sep + body : body + sep + addition, body, addition, position, separator: sep };
}
