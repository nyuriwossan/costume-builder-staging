/* 保存の窓口。costumeBuilder. で始まるキー以外は読み書き・削除できない。
 * 旧工房（cpw: / cpw. のキー）と同じoriginで動いても、互いの保存領域に触れないための防壁。
 * clear() は提供しない。 */
import { NAMESPACE } from './env.js';
export { NAMESPACE };
export const KEYS = Object.freeze({
  draft: NAMESPACE + 'v1.draft',
  prefs: NAMESPACE + 'v1.prefs',
  /* ライブラリ（IndexedDB）を一度でも開けたことの印。開けなくなったときに、無断でメモリ版へ切り替えないための判断に使う */
  libraryMarker: NAMESPACE + 'v1.libraryMarker',
  probe: NAMESPACE + 'v1.__probe__'
});

function guard(key) {
  if (typeof key !== 'string' || !key.startsWith(NAMESPACE)) throw new Error('名前空間外のキーには触れません: ' + key);
}

export function createStorage(area) {
  // area: window.localStorage / window.sessionStorage（テストでは代替オブジェクト）
  return {
    available() {
      try { guard(KEYS.probe); area.setItem(KEYS.probe, '1'); area.removeItem(KEYS.probe); return true; } catch { return false; }
    },
    read(key, fallback = null) {
      guard(key);
      try { const raw = area.getItem(key); return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
    },
    /** @returns {{ok: true} | {ok: false, reason: 'quota'|'denied', messageJa: string}} */
    write(key, value) {
      guard(key);
      try { area.setItem(key, JSON.stringify(value)); return { ok: true }; } catch (e) {
        const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
        return { ok: false, reason: quota ? 'quota' : 'denied',
          messageJa: quota ? 'ブラウザの保存容量が不足しています。設計データをJSONで書き出して控えを取ってください。'
            : 'このブラウザでは保存が許可されていません。プライベートブラウズ等を確認してください。' };
      }
    },
    remove(key) { guard(key); try { area.removeItem(key); } catch { /* 保存不可の環境 */ } }
  };
}

/* 保存できない環境のための代替（メモリ上） */
export function memoryArea() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
}
