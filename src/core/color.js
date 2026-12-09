/* HEXと色相・彩度・明度の変換、色名の見本とHEXの乖離判定。
 * 由来：outfit-prompt-workshop@068b1892 palette-hex.js の normalizeHex / toRgb / fromRgb / toHsv / fromHsv / mismatch を移植（挙動は同じ）。 */
export function normalizeHex(input) {
  if (typeof input !== 'string') return null;
  let s = input.trim().replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split('').map((c) => c + c).join('');
  return /^[0-9a-fA-F]{6}$/.test(s) ? '#' + s.toUpperCase() : null;
}
export function toRgb(hex) {
  const n = normalizeHex(hex);
  return n ? { r: parseInt(n.slice(1, 3), 16), g: parseInt(n.slice(3, 5), 16), b: parseInt(n.slice(5, 7), 16) } : null;
}
export function fromRgb(c) {
  const p = (x) => ('0' + Math.min(255, Math.max(0, Math.round(x))).toString(16)).slice(-2);
  return ('#' + p(c.r) + p(c.g) + p(c.b)).toUpperCase();
}
export function toHsv(hex) {
  const c = toRgb(hex);
  if (!c) return null;
  const r = c.r / 255, g = c.g / 255, b = c.b / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}
export function fromHsv(c) {
  const h = ((c.h % 360) + 360) % 360, s = Math.min(1, Math.max(0, c.s)), v = Math.min(1, Math.max(0, c.v));
  const k = v * s, x = k * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - k;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = k; g = x; } else if (h < 120) { r = x; g = k; } else if (h < 180) { g = k; b = x; }
  else if (h < 240) { g = x; b = k; } else if (h < 300) { r = x; b = k; } else { r = k; b = x; }
  return fromRgb({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}
/** 色名の見本（ref）と指定したHEXが大きく離れているか */
export function mismatch(hex, ref) {
  if (!hex || !ref) return false;
  const a = toHsv(ref), b = toHsv(hex);
  if (!a || !b) return false;
  const ca = a.s >= 0.25 && a.v >= 0.2, cb = b.s >= 0.25 && b.v >= 0.2;
  if (ca && cb) { const d = Math.abs(a.h - b.h); if (Math.min(d, 360 - d) > 75) return true; }
  if (Math.abs(a.v - b.v) > 0.6) return true;
  return ca !== cb && Math.abs(a.s - b.s) > 0.5;
}
/** 赤みの強い色か（赤十字標章と混同されうる色の判定に使う）。ピンク・朱・ワインも含める */
export function isRedLikeHex(hex) {
  const n = normalizeHex(hex);
  const c = n ? toHsv(n) : null;
  if (!c) return false;
  if (!(c.h <= 15 || c.h >= 320) || c.v < 0.35) return false;
  return c.s >= 0.25 || (c.s >= 0.12 && c.v >= 0.6); // 淡いピンクも含める
}
