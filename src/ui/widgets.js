/* 編集画面の部品：選択チップ・切替・色・素材・柄 */
import { h, button } from './dom.js';
import { catalog, getColor } from '../catalog/index.js';
import { normalizeHex, toHsv, fromHsv, mismatch, isRedLikeHex } from '../core/color.js';
import { isRedLikeColor } from '../model/resolve.js';

/** 選択チップ。single のとき、選択中をもう一度押すと未設定へ戻る */
export function chipGroup({ k, label, options, value, multi = false, onChange, limit = 0, expanded = false, onExpand, disabled = false, note }) {
  const selected = new Set(Array.isArray(value) ? value : value ? [value] : []);
  const visible = limit && !expanded ? options.filter((o, i) => i < limit || selected.has(o.id)) : options;
  const group = h('div', { class: 'chips', role: 'group', 'aria-label': label });
  for (const o of visible) {
    const on = selected.has(o.id);
    group.appendChild(button(o.labelJa, () => {
      if (multi) onChange(on ? [...selected].filter((x) => x !== o.id) : [...selected, o.id]);
      else onChange(on ? null : o.id);
    }, { class: 'chip', 'aria-pressed': String(on), 'data-k': `${k}:${o.id}`, disabled }));
  }
  const hidden = options.length - visible.length;
  return h('div', { class: 'field' },
    h('h3', { class: 'field-label' }, label, multi ? h('small', { text: '（複数可）' }) : null),
    note ? h('p', { class: 'field-note', text: note }) : null,
    group,
    hidden > 0 ? button(`ほかの候補を表示（${hidden}）`, onExpand, { class: 'more-link', 'data-k': k + ':more' }) : null);
}

/** 横並びの切替（ラジオの代わり）。項目は少数に限る */
export function segmented({ k, label, options, value, onChange }) {
  return h('div', { class: 'field' },
    label ? h('h3', { class: 'field-label', text: label }) : null,
    h('div', { class: 'seg', role: 'group', 'aria-label': label || '' },
      options.map((o) => button(o.labelJa, () => onChange(o.id), { 'aria-pressed': String(value === o.id), 'data-k': `${k}:${o.id}` }))));
}

export const swatchStyle = (hex) => ({ background: hex || 'transparent' });

/* 色の連動先の候補。host … 取り付け先（パーツ・小物）の名前。garment … 所属衣装の色を選べるか */
export function linkTargets({ allowGarment, host = null, prefer = null }) {
  const set = catalog.colorRoles.map((r) => ({ id: 'set:' + r.id, labelJa: 'セットの' + r.labelJa, scope: 'set', role: r.id }));
  const garment = allowGarment ? [{ id: 'garment:main', labelJa: '衣装の主色', scope: 'garment', role: 'main' }, { id: 'garment:sub', labelJa: '衣装の副色', scope: 'garment', role: 'sub' }] : [];
  const hostT = host ? [{ id: 'host:color', labelJa: `取り付け先（${host}）の色`, scope: 'host', role: 'color' }] : [];
  const list = [...hostT, ...garment, ...set];
  if (prefer) list.sort((a, b) => (b.id === prefer) - (a.id === prefer));
  return list;
}

/**
 * 色の三態：指定なし／連動／個別（色名とHEXを独立に保存）
 * resolved … 現在の解決結果（見本表示用）
 * host     … 取り付け先の名前（装飾のときだけ）。連動の既定にもなる
 * metal    … 金属色の候補と「セットの金属色」を優先する
 */
export function colorField({ k, label = '色', value, onChange, allowGarment, host = null, metal = false, resolved, ui, setUi, noRed = false }) {
  const mode = value ? value.mode : 'none';
  const prefer = metal ? 'set:metal' : null;
  const targets = linkTargets({ allowGarment, host, prefer });
  const parts = [segmented({ k: k + ':mode', label, value: mode,
    options: [{ id: 'none', labelJa: '指定なし' }, { id: 'inherit', labelJa: '連動' }, { id: 'custom', labelJa: '個別指定' }],
    onChange: (m) => {
      if (m === 'none') onChange(undefined);
      else if (m === 'inherit') { const t = targets[0]; onChange({ mode: 'inherit', scope: t.scope, role: t.role }); }
      else onChange({ mode: 'custom' });
    } })];
  if (mode === 'none') parts.push(h('p', { class: 'field-note', text: '色を出力しません。' }));
  if (mode === 'inherit') {
    const cur = value.scope + ':' + value.role;
    parts.push(h('div', { class: 'chips', role: 'group', 'aria-label': '連動先' }, targets.map((t) =>
      button(t.labelJa, () => onChange({ mode: 'inherit', scope: t.scope, role: t.role }), { class: 'chip', 'aria-pressed': String(cur === t.id), 'data-k': `${k}:link:${t.id}` }))));
    parts.push(h('p', { class: 'resolved' },
      h('i', { class: 'dot', style: swatchStyle(resolved && (resolved.hex || (resolved.color && resolved.color.hex))), 'aria-hidden': 'true' }),
      resolved ? `いまの色：${[resolved.color && resolved.color.labelJa, resolved.hex].filter(Boolean).join(' ')}` : '連動先の色が未設定のため、色は出力されません（ほかの色で補いません）。'));
  }
  if (noRed && mode !== 'none' && isRedLikeColor(resolved)) parts.push(h('p', { class: 'field-note field-note--strong', 'data-k': k + ':rednote', text: '赤系の色は、赤十字標章と混同されるため出力しません。赤系以外の色を選んでください。' }));
  if (mode === 'custom') parts.push(colorPicker({ k, value, metal, noRed, onChange: (v) => onChange({ mode: 'custom', ...v }), ui, setUi }));
  return h('div', { class: 'field color-field' }, parts);
}

/** 色名の見本（系統ごと）＋HEX。色名とHEXは独立 */
export function colorPicker({ k, value = {}, onChange, ui, setUi, metal = false, noRed = false }) {
  // noRed：赤系（赤・ピンクの系統と、赤みの強い宝石色・金属色）を候補から外し、赤系のHEXは設定させない
  const blocked = (c) => noRed && isRedLikeColor({ color: c, hex: null });
  const families = catalog.colorFamilies.filter((f) => !noRed || (f.id !== 'red' && f.id !== 'pink'));
  const fam0 = ui[k + ':fam'] || (value.colorId && getColor(value.colorId) ? getColor(value.colorId).family : metal ? 'metal' : 'white');
  const fam = families.some((f) => f.id === fam0) ? fam0 : families[0].id;
  const sel = value.colorId;
  const named = sel ? getColor(sel) : null;
  const strip = (v) => { const x = { ...v }; delete x.mode; return x; };
  const hexOpen = !!ui[k + ':hexopen'];
  const far = value.hex && named && mismatch(value.hex, named.hex);
  return h('div', { class: 'picker' },
    noRed ? h('p', { class: 'field-note', text: '赤十字標章と混同されないよう、赤・ピンクなど赤系の色は選べません。' }) : null,
    h('div', { class: 'chips chips--tight', role: 'group', 'aria-label': '色の系統' }, families.map((f) =>
      button(f.labelJa, () => setUi({ [k + ':fam']: f.id }), { class: 'chip chip--small', 'aria-pressed': String(fam === f.id), 'data-k': `${k}:fam:${f.id}` }))),
    h('div', { class: 'swatches', role: 'group', 'aria-label': '色名' }, catalog.colors.filter((c) => c.family === fam && !blocked(c)).map((c) =>
      button([h('i', { class: 'dot', style: swatchStyle(c.hex), 'aria-hidden': 'true' }), c.labelJa], () => {
        const v = strip(value);
        if (sel === c.id) delete v.colorId; else v.colorId = c.id;
        onChange(v);
      }, { class: 'swatch', 'aria-pressed': String(sel === c.id), 'data-k': `${k}:c:${c.id}` }))),
    h('div', { class: 'hex-summary' },
      h('i', { class: 'dot dot--big', style: swatchStyle(value.hex || (named && named.hex)), 'aria-hidden': 'true' }),
      h('span', { text: value.hex ? `HEX ${value.hex}` : 'HEXは未設定（色名だけを出力）' }),
      button(hexOpen ? 'HEXの調整を閉じる' : 'HEXを調整', () => setUi({ [k + ':hexopen']: !hexOpen }), { class: 'btn btn--sm', 'aria-expanded': String(hexOpen), 'data-k': k + ':hexopen' })),
    far ? h('p', { class: 'field-note field-note--strong', text: `色名「${named.labelJa}」とHEXが大きく離れています。「色名＋HEX」で出力すると、画像生成AIが迷う場合があります。` }) : null,
    hexOpen ? hsvPanel({ k, hex: value.hex, reference: named && named.hex, referenceName: named && named.labelJa,
      validate: noRed ? (hex) => (isRedLikeHex(hex) ? '赤系の色は選べません（赤十字標章と混同されるため）。色相や彩度を変えてください。' : null) : null,
      onSet: (hex) => { const v = strip(value); v.hex = hex; setUi({ [k + ':hexopen']: false }); onChange(v); },
      onClear: () => { const v = strip(value); delete v.hex; setUi({ [k + ':hexopen']: false }); onChange(v); } }) : null,
    h('p', { class: 'field-note', text: '色名とHEXは別々に保存します。HEXは「色名＋HEX」表示のときだけ出力されます。' }));
}

/**
 * 色相・彩度・明度のピッカー（旧工房の palette-picker.js の操作を移植）。
 * ドラッグ中はこの部品の中だけを書き換え、「このHEXを設定」で初めて値を確定する。
 */
export function hsvPanel({ k, hex, reference, referenceName, onSet, onClear, validate = null }) {
  const start = normalizeHex(hex) || normalizeHex(reference) || '#808080';
  const hsv = toHsv(start);
  const sv = h('div', { class: 'hsv-sv', tabindex: '0', role: 'application', 'aria-label': '彩度と明るさ。ドラッグ、または矢印キーで調整', 'data-k': k + ':sv' },
    h('div', { class: 'hsv-thumb', 'aria-hidden': 'true' }));
  const hue = h('input', { type: 'range', min: '0', max: '359', step: '1', class: 'hsv-range hsv-range--hue', 'aria-label': '色相', 'data-k': k + ':hue' });
  const sat = h('input', { type: 'range', min: '0', max: '100', step: '1', class: 'hsv-range', 'aria-label': '彩度', 'data-k': k + ':sat' });
  const val = h('input', { type: 'range', min: '0', max: '100', step: '1', class: 'hsv-range', 'aria-label': '明るさ', 'data-k': k + ':val' });
  const text = h('input', { type: 'text', inputmode: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '9',
    placeholder: '#RRGGBB', 'aria-label': 'HEXコード', 'data-k': k + ':hex' });
  const native = h('input', { type: 'color', class: 'hsv-native', 'aria-label': '端末のカラーピッカーを開く', 'data-k': k + ':native' });
  const swatch = h('i', { class: 'dot dot--big', 'aria-hidden': 'true' });
  const code = h('strong', { class: 'hsv-code', 'aria-live': 'polite' });
  const err = h('p', { class: 'field-error', role: 'alert', hidden: true });
  function paint(from) {
    const cur = fromHsv(hsv);
    sv.style.backgroundColor = fromHsv({ h: hsv.h, s: 1, v: 1 });
    const t = sv.firstChild; t.style.left = (hsv.s * 100) + '%'; t.style.top = ((1 - hsv.v) * 100) + '%'; t.style.background = cur;
    if (from !== 'hue') hue.value = String(Math.round(hsv.h));
    if (from !== 'sat') sat.value = String(Math.round(hsv.s * 100));
    if (from !== 'val') val.value = String(Math.round(hsv.v * 100));
    if (from !== 'text') text.value = cur;
    native.value = cur.toLowerCase();
    swatch.style.background = cur; code.textContent = cur;
    err.hidden = true;
  }
  function fromPoint(e) {
    const r = sv.getBoundingClientRect();
    hsv.s = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    hsv.v = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
    paint();
  }
  sv.addEventListener('pointerdown', (e) => { sv.setPointerCapture(e.pointerId); fromPoint(e); e.preventDefault(); });
  sv.addEventListener('pointermove', (e) => { if (sv.hasPointerCapture(e.pointerId)) fromPoint(e); });
  sv.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 0.1 : 0.02;
    if (e.key === 'ArrowLeft') hsv.s = Math.max(0, hsv.s - d); else if (e.key === 'ArrowRight') hsv.s = Math.min(1, hsv.s + d);
    else if (e.key === 'ArrowUp') hsv.v = Math.min(1, hsv.v + d); else if (e.key === 'ArrowDown') hsv.v = Math.max(0, hsv.v - d); else return;
    e.preventDefault(); paint();
  });
  hue.addEventListener('input', () => { hsv.h = Number(hue.value); paint('hue'); });
  sat.addEventListener('input', () => { hsv.s = Number(sat.value) / 100; paint('sat'); });
  val.addEventListener('input', () => { hsv.v = Number(val.value) / 100; paint('val'); });
  native.addEventListener('input', () => { Object.assign(hsv, toHsv(native.value)); paint(); });
  text.addEventListener('input', () => { const n = normalizeHex(text.value); if (n) { Object.assign(hsv, toHsv(n)); paint('text'); } });
  const commit = () => {
    const n = normalizeHex(text.value);
    if (!n) { err.textContent = '#RRGGBB の形で入力してください（例：#2A3A63）。'; err.hidden = false; text.focus(); return; }
    const why = validate && validate(n);
    if (why) { err.textContent = why; err.hidden = false; return; }
    onSet(n);
  };
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
  paint();
  return h('div', { class: 'hsv' },
    h('div', { class: 'hsv-preview' }, swatch, code),
    sv,
    h('label', { class: 'hsv-label' }, '色相', hue),
    h('label', { class: 'hsv-label' }, '彩度', sat),
    h('label', { class: 'hsv-label' }, '明るさ', val),
    h('div', { class: 'hex-row' }, h('label', { class: 'hex-label' }, 'HEXコード', text), h('label', { class: 'hsv-native-wrap' }, native, h('span', { text: '端末のピッカー' }))),
    err,
    reference ? button([h('i', { class: 'dot', style: swatchStyle(reference), 'aria-hidden': 'true' }), `色名「${referenceName}」の見本に合わせる`],
      () => { Object.assign(hsv, toHsv(reference)); paint(); }, { class: 'btn btn--sm', 'data-k': k + ':ref' }) : null,
    h('div', { class: 'hsv-actions' },
      hex ? button('HEXを解除', onClear, { class: 'btn btn--sm btn--danger', 'data-k': k + ':hexclear' }) : null,
      button('このHEXを設定', commit, { class: 'btn btn--ink btn--sm', 'data-k': k + ':hexset' })));
}

/** 素材の三態：指定なし／継承（衣装と同じ・取り付け先と同じ）／個別 */
export function materialField({ k, value, onChange, allowInherit, garmentMaterialLabel, host = null, hostMaterialLabel = null, label = '素材' }) {
  const mode = !value ? 'none' : value.mode === 'inherit' ? (value.scope === 'host' ? 'host' : 'inherit') : 'custom';
  const options = [{ id: 'none', labelJa: '指定なし' }];
  if (host) options.push({ id: 'host', labelJa: '取り付け先と同じ' });
  if (allowInherit) options.push({ id: 'inherit', labelJa: '衣装と同じ' });
  options.push({ id: 'custom', labelJa: '個別指定' });
  const out = [segmented({ k: k + ':mode', label, value: mode, options, onChange: (m) => {
    if (m === 'none') onChange(undefined);
    else if (m === 'inherit') onChange({ mode: 'inherit' });
    else if (m === 'host') onChange({ mode: 'inherit', scope: 'host' });
    else onChange({ mode: 'custom', materialId: value && value.materialId ? value.materialId : catalog.materials[0].id });
  } })];
  if (mode === 'inherit') out.push(h('p', { class: 'field-note', text: garmentMaterialLabel ? `いまの素材：${garmentMaterialLabel}` : '衣装の素材が未設定のため、素材は出力されません。' }));
  if (mode === 'host') out.push(h('p', { class: 'field-note', text: hostMaterialLabel ? `いまの素材：${hostMaterialLabel}` : `取り付け先（${host}）の素材が未設定のため、素材は出力されません（ほかの素材で補いません）。` }));
  if (mode === 'custom') {
    out.push(h('label', { class: 'select-label' }, '素材を選ぶ',
      h('select', { 'data-k': k + ':sel', onchange: (e) => onChange({ mode: 'custom', materialId: e.target.value }) },
        catalog.materials.map((m) => h('option', { value: m.id, selected: m.id === value.materialId, text: m.labelJa })))));
  }
  return h('div', { class: 'field' }, out);
}

export function patternField({ k, value = [], onChange }) {
  return h('div', { class: 'field' }, h('label', { class: 'select-label' }, h('span', { class: 'field-label', text: '柄' }),
    h('select', { 'data-k': k, onchange: (e) => onChange(e.target.value ? [e.target.value] : []) },
      h('option', { value: '', text: '指定なし' }),
      catalog.patterns.map((p) => h('option', { value: p.id, selected: value[0] === p.id, text: p.labelJa })))));
}
