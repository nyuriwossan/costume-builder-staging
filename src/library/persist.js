/* 永続化の要求と、origin 全体の推定使用量（Storage API）。
 * - persist() は許可されなくても動作を続ける（許可されないときは、画面でJSONバックアップを勧める）。
 * - estimate() の値は同じ origin（nyuriwossan.github.io）のほかの工房も含む推定値。
 *   衣装設計工房自身のデータ量は repo.usage() で別に数え、両者を混ぜて表示しない。 */
const manager = (storage) => storage ?? (typeof navigator !== 'undefined' ? navigator.storage : undefined);

/** すでに永続化されているか（要求はしない）。@returns {'granted'|'not-granted'|'unsupported'} */
export async function persistenceState(storage) {
  const m = manager(storage);
  if (!m || typeof m.persisted !== 'function') return 'unsupported';
  try { return (await m.persisted()) ? 'granted' : 'not-granted'; } catch { return 'unsupported'; }
}

/** 永続化を要求する（初めて保存品を作るときなど）。@returns {'granted'|'denied'|'unsupported'} */
export async function requestPersistence(storage) {
  const m = manager(storage);
  if (!m || typeof m.persist !== 'function') return 'unsupported';
  try {
    if (typeof m.persisted === 'function' && (await m.persisted())) return 'granted';
    return (await m.persist()) ? 'granted' : 'denied';
  } catch { return 'unsupported'; }
}

/** origin 全体の推定使用量と上限（バイト）。取れなければ null */
export async function originEstimate(storage) {
  const m = manager(storage);
  if (!m || typeof m.estimate !== 'function') return null;
  try {
    const { usage, quota } = await m.estimate();
    return Number.isFinite(usage) && Number.isFinite(quota) ? { usage, quota } : null;
  } catch { return null; }
}
