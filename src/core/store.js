/* 衣装セットの状態と取り消し履歴。
 * 設計データの変更は commit だけが行う（画面の開閉・遷移は状態に触れない）。 */
export function createStore(initial, { limit = 100 } = {}) {
  let present = initial;
  let past = [];
  let future = [];
  const subs = new Set();
  const emit = (event) => subs.forEach((fn) => fn(present, event));
  return {
    get: () => present,
    /** 変更を確定する。label は「元に戻す」の案内に使う */
    commit(next, label = '変更') {
      if (!next || next === present) return false;
      past.push({ outfit: present, label });
      if (past.length > limit) past.shift();
      future = [];
      present = next;
      emit({ type: 'commit', label });
      return true;
    },
    /** 履歴に残さず置き換える（読み込み時） */
    replace(next) {
      present = next; past = []; future = [];
      emit({ type: 'replace' });
    },
    undo() {
      const prev = past.pop();
      if (!prev) return null;
      future.push({ outfit: present, label: prev.label });
      present = prev.outfit;
      emit({ type: 'undo', label: prev.label });
      return prev.label;
    },
    redo() {
      const next = future.pop();
      if (!next) return null;
      past.push({ outfit: present, label: next.label });
      present = next.outfit;
      emit({ type: 'redo', label: next.label });
      return next.label;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
  };
}
