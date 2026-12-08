/* ライブラリの保存先（メモリ版）。単体テストと、IndexedDB が使えない環境の代替に使う。
 * IndexedDB 版と同じ約束を守る：
 *   - commit は全部成功か全部失敗か（途中の状態を残さない）
 *   - add は同じIDがあれば失敗（上書きしない）
 *   - 読み出しは毎回新しいオブジェクト（呼び出し側の変更が保存品へ波及しない）
 * quotaBytes を渡すと、合計の大きさがそれを超える書き込みを「容量不足」で失敗させる。 */
import { failure } from './errors.js';

const bytes = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length);

export function createMemoryBackend({ quotaBytes = Infinity } = {}) {
  let entries = new Map(); // id → JSON文字列
  let state = { revision: 0, backup: null };
  let injected = null;
  let closed = false;
  return {
    kind: 'memory',
    async getAll() { return [...entries.values()].map((s) => JSON.parse(s)); },
    async get(id) { const s = entries.get(id); return s === undefined ? null : JSON.parse(s); },
    async getState() { return JSON.parse(JSON.stringify(state)); },
    /** @param {{add?:object[], put?:object[], del?:string[], bump?:boolean, backupAt?:string}} ops */
    async commit({ add = [], put = [], del = [], bump = true, backupAt = null } = {}) {
      await Promise.resolve();
      if (closed) return failure('closed');
      if (injected) { const r = injected; injected = null; return failure(r); }
      const next = new Map(entries);
      try {
        for (const e of add) { if (next.has(e.id)) return failure('conflict'); next.set(e.id, JSON.stringify(e)); }
        for (const e of put) next.set(e.id, JSON.stringify(e));
        for (const id of del) next.delete(id);
      } catch { return failure('invalid'); }
      if (quotaBytes !== Infinity) {
        let total = 0;
        for (const s of next.values()) total += bytes(s);
        if (total > quotaBytes) return failure('quota');
      }
      const nextState = { revision: state.revision + (bump ? 1 : 0), backup: state.backup };
      if (backupAt) nextState.backup = { at: backupAt, revision: nextState.revision };
      entries = next;
      state = nextState;
      return { ok: true, state: JSON.parse(JSON.stringify(state)) };
    },
    /** テスト用：次の書き込みを指定の理由で失敗させる（quota / failed など） */
    failNextWrite(reason = 'failed') { injected = reason; },
    /** テスト用：生のデータを差し込む（壊れた保存品の扱いを確かめる） */
    _rawPut(id, value) { entries.set(id, JSON.stringify(value)); },
    close() { closed = true; }
  };
}
