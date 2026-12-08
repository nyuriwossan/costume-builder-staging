/* ライブラリの入口。
 *
 * 開いた結果の状態（status）
 *   persistent   IndexedDB に保存している（通常）
 *   temporary    IndexedDB を使えないため、メモリ上の一時保存で動いている。閉じる・再読み込みで消える
 *   unavailable  以前は IndexedDB に保存していた（印がある）のに、いま開けない。
 *                既存の保存品を守るため、利用者が選ぶまで一時保存には切り替えない（読み書きは理由つきで失敗する）
 *
 * 切り替えの規則
 *   - 開いた後に保存先を切り替えることはない（書き込みの失敗・容量不足・時間切れは、その書き込みの失敗として返すだけ）。
 *   - 一度でも IndexedDB を開けたら localStorage に印（costumeBuilder.v1.libraryMarker）を残す。
 *     印があるのに開けないときは unavailable とし、allowTemporary:true（利用者の明示的な選択）のときだけ一時保存で動く。
 *   - 印がない（初めて・プライベートブラウズなど）ときは temporary で動き、その旨を返す。
 * 別のタブへの変更通知は BroadcastChannel（名前も costumeBuilder. 名前空間）で行う。 */
import { NAMESPACE, KEYS } from '../core/storage.js';
import { openIdbBackend, LIBRARY_DB, WRITE_TIMEOUT_MS } from './backend-idb.js';
import { createMemoryBackend } from './backend-memory.js';
import { createLibraryRepo } from './repo.js';
import { LibraryError, failure } from './errors.js';

export const LIBRARY_CHANNEL = NAMESPACE + 'library';

export const STATUS_MESSAGES = Object.freeze({
  temporary: 'このブラウザでは、ライブラリを端末に保存できないため、一時保存で動いています。画面を閉じたり再読み込みしたりすると、ライブラリの保存品は消えます。残したい保存品は、JSONに書き出してください。',
  unavailable: '以前の保存品があるライブラリを開けませんでした。保存品を守るため、一時保存には切り替えていません。ページを再読み込みしてください。急ぐ場合は一時保存で続けることもできますが、一時保存の内容は再読み込みで消えます（以前の保存品は消えません）。'
});

/** 開けないときの保存先：読み書きをすべて理由つきで失敗させる（勝手に別の場所へ書かない） */
export function createUnavailableBackend(reason = 'unavailable') {
  const err = () => Promise.reject(new LibraryError(reason));
  return { kind: 'unavailable', getAll: err, get: err, getState: err, commit: async () => failure(reason), close() {} };
}

/** @returns {Promise<{repo, status:'persistent'|'temporary'|'unavailable', backend:string, fallbackReason:string|null, hadLibrary:boolean, messageJa:string|null}>} */
export async function openLibrary({
  indexedDB = globalThis.indexedDB,
  BroadcastChannel: BC = globalThis.BroadcastChannel,
  dbName = LIBRARY_DB,
  storage = null, // core/storage.js の createStorage(localStorage)。印の読み書きに使う
  allowTemporary = false,
  writeTimeoutMs = WRITE_TIMEOUT_MS,
  now
} = {}) {
  let backend;
  let fallbackReason = null;
  let status = 'persistent';
  const readMarker = () => { try { return storage ? storage.read(KEYS.libraryMarker, null) : null; } catch { return null; } };
  const hadLibrary = !!readMarker();
  try {
    backend = await openIdbBackend(indexedDB, { name: dbName, writeTimeoutMs });
    if (storage && !hadLibrary) { try { storage.write(KEYS.libraryMarker, { since: new Date().toISOString(), db: dbName }); } catch { /* 印を残せなくても動作は続ける */ } }
  } catch (e) {
    if (!e || !e.reason) throw e; // 名前空間の防壁など、プログラムの誤りはそのまま知らせる
    fallbackReason = e.reason;
    if (hadLibrary && !allowTemporary) { backend = createUnavailableBackend('unavailable'); status = 'unavailable'; }
    else { backend = createMemoryBackend(); status = 'temporary'; }
  }
  let channel = null;
  if (status === 'persistent' && typeof BC === 'function' && LIBRARY_CHANNEL.startsWith(NAMESPACE)) {
    try { channel = new BC(LIBRARY_CHANNEL); } catch { channel = null; }
  }
  const repo = createLibraryRepo(backend, { channel, ...(now ? { now } : {}) });
  return {
    repo, status, backend: backend.kind, fallbackReason, hadLibrary,
    messageJa: status === 'persistent' ? null : STATUS_MESSAGES[status]
  };
}

export * from './entry.js';
export { createLibraryRepo } from './repo.js';
export { createMemoryBackend } from './backend-memory.js';
export { LIBRARY_DB, LIBRARY_DB_VERSION, WRITE_TIMEOUT_MS } from './backend-idb.js';
export { MESSAGES, LibraryError } from './errors.js';
export { persistenceState, requestPersistence, originEstimate } from './persist.js';
export * from './save.js';
export * from './reuse.js';
