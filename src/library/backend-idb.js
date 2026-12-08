/* ライブラリの保存先（IndexedDB 版）。
 * - 開くデータベースは costumeBuilder. で始まる名前だけ（既定 costumeBuilder.library）。
 *   ほかのデータベースは開かない・列挙しない・削除しない（deleteDatabase / databases() は使わない）。
 * - 書き込みは1つのトランザクションで確定し、complete を受け取ってから成功を返す（durability: 'strict'）。
 *   失敗・中断のときは、トランザクションごと取り消されるので途中の状態は残らない。
 * ストア
 *   entries  keyPath 'id'。索引 kind・updatedAt・tags（multiEntry）
 *   meta     キー 'state' → { revision, backup: { at, revision } | null } */
import { NAMESPACE } from '../core/storage.js';
import { classifyError, failure, LibraryError } from './errors.js';

export const LIBRARY_DB = NAMESPACE + 'library';
export const LIBRARY_DB_VERSION = 1;
const STATE_KEY = 'state';
const OPEN_TIMEOUT_MS = 8000;
/* 書き込みが終わらないまま待たせ続けないための上限。超えたらトランザクションを取り消し、
 * 取り消しが成立した（abort が届いた）ときだけ timeout として返す。取り消しが成立すれば、後から確定することはない。
 * すでに確定処理に入っていて取り消せない場合は、complete か abort を待って、その結果を返す。 */
export const WRITE_TIMEOUT_MS = 20000;

export function guardDbName(name) {
  if (typeof name !== 'string' || !name.startsWith(NAMESPACE)) throw new Error('名前空間外のデータベースは開きません: ' + name);
}

function upgrade(db) {
  if (!db.objectStoreNames.contains('entries')) {
    const s = db.createObjectStore('entries', { keyPath: 'id' });
    s.createIndex('kind', 'kind');
    s.createIndex('updatedAt', 'updatedAt');
    s.createIndex('tags', 'tags', { multiEntry: true });
  }
  if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
}

/** @returns {Promise<object>} backend。開けないときは LibraryError（reason: unavailable など）で拒否する */
export function openIdbBackend(factory, { name = LIBRARY_DB, writeTimeoutMs = WRITE_TIMEOUT_MS } = {}) {
  guardDbName(name);
  return new Promise((resolve, reject) => {
    if (!factory || typeof factory.open !== 'function') { reject(new LibraryError('unavailable')); return; }
    let req;
    try { req = factory.open(name, LIBRARY_DB_VERSION); } catch (e) { reject(new LibraryError('unavailable', e)); return; }
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; reject(new LibraryError('unavailable')); }, OPEN_TIMEOUT_MS);
    req.onupgradeneeded = () => { try { upgrade(req.result); } catch { req.transaction.abort(); /* onerror へ進む */ } };
    req.onerror = () => { clearTimeout(timer); reject(new LibraryError(classifyError(req.error) === 'quota' ? 'quota' : 'unavailable', req.error)); };
    req.onsuccess = () => {
      clearTimeout(timer);
      if (timedOut) { req.result.close(); return; } // 待ちきれずに諦めた後で開けた場合は使わない（開き直しは利用者の操作で）
      resolve(wrap(req.result, writeTimeoutMs));
    };
  });
}

function wrap(db, writeTimeoutMs) {
  let closed = false;
  // 別のタブが新しい版で開こうとしたら、こちらは閉じて道を譲る（以後の書き込みは closed で失敗させる）
  db.onversionchange = () => { closed = true; db.close(); };
  db.onclose = () => { closed = true; };

  const read = (fn) => new Promise((resolve, reject) => {
    if (closed) { reject(new LibraryError('closed')); return; }
    let tx;
    try { tx = db.transaction(['entries', 'meta'], 'readonly'); } catch (e) { reject(new LibraryError(classifyError(e), e)); return; }
    let result;
    try { fn(tx, (v) => { result = v; }); } catch (e) { reject(new LibraryError(classifyError(e), e)); return; }
    tx.oncomplete = () => resolve(result);
    tx.onabort = tx.onerror = () => reject(new LibraryError(classifyError(tx.error), tx.error));
  });

  return {
    kind: 'indexeddb',
    name: db.name,
    getAll: () => read((tx, set) => { const r = tx.objectStore('entries').getAll(); r.onsuccess = () => set(r.result); }),
    get: (id) => read((tx, set) => { const r = tx.objectStore('entries').get(id); r.onsuccess = () => set(r.result ?? null); }),
    getState: () => read((tx, set) => { const r = tx.objectStore('meta').get(STATE_KEY); r.onsuccess = () => set(r.result || { revision: 0, backup: null }); }),
    commit({ add = [], put = [], del = [], bump = true, backupAt = null } = {}) {
      return new Promise((resolve) => {
        if (closed) { resolve(failure('closed')); return; }
        let tx;
        try { tx = db.transaction(['entries', 'meta'], 'readwrite', { durability: 'strict' }); } catch (e) { resolve(failure(classifyError(e))); return; }
        let lastError = null;
        let nextState = null;
        let settled = false;
        let timer = null;
        let timedOut = false;
        const done = (r) => { if (!settled) { settled = true; clearTimeout(timer); resolve(r); } };
        timer = setTimeout(() => { try { tx.abort(); timedOut = true; } catch { /* 確定処理中。結果を待つ */ } }, writeTimeoutMs);
        tx.onerror = (ev) => { lastError = (ev && ev.target && ev.target.error) || tx.error || lastError; };
        tx.onabort = () => done(failure(timedOut ? 'timeout' : classifyError(tx.error || lastError)));
        tx.oncomplete = () => done({ ok: true, state: nextState });
        try {
          const es = tx.objectStore('entries');
          const ms = tx.objectStore('meta');
          for (const e of add) es.add(e);
          for (const e of put) es.put(e);
          for (const id of del) es.delete(id);
          const r = ms.get(STATE_KEY);
          r.onsuccess = () => {
            const cur = r.result || { revision: 0, backup: null };
            nextState = { revision: cur.revision + (bump ? 1 : 0), backup: cur.backup || null };
            if (backupAt) nextState.backup = { at: backupAt, revision: nextState.revision };
            ms.put(nextState, STATE_KEY);
          };
        } catch (e) {
          // 構造化複製できない値など、同期的な失敗。トランザクションごと取り消す
          lastError = e;
          try { tx.abort(); } catch { /* すでに終わっている */ }
          done(failure(classifyError(e)));
        }
      });
    },
    close() { closed = true; db.close(); }
  };
}
