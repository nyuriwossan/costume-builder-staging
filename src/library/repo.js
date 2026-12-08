/* ライブラリの保存の窓口。保存先（backend：IndexedDB 版／メモリ版）の上に、保存品の規則を一か所で実装する。
 *
 * 約束
 *   - 書き込む前に必ず validateEntry を通す。不正な保存品は書かない。
 *   - 書き込みの結果は { ok:true, … } か { ok:false, reason, messageJa, errors }。
 *     ok:true は保存先の書き込み完了（IndexedDB の complete）を確かめてから返す。
 *   - 読むだけでは保存品を変えない（古い版は読み出し時に移行するが、書き戻さない）。
 *   - 壊れた保存品は一覧から外し、scan() で報告する（一覧全体を止めない）。
 *   - ゴミ箱の中身は同じ場所に置き（trashedAt）、通常の一覧には出さない。完全な削除はゴミ箱の中からだけ。
 *   - 変更のたびに revision を1つ進める。バックアップを書き出したときの revision と比べて「書き出し後の変更」を示す。
 *   - 変更は subscribe した関数と、BroadcastChannel（別のタブ）へ知らせる。
 *
 * backend の形
 *   kind, getAll(), get(id), getState(), commit({ add, put, del, bump, backupAt }), close()
 */
import { migrateEntry, validateEntry, entryBytes, normalizeName, normalizeNote, normalizeTags, newLibraryId, REUSE_FORMS, KINDS } from './entry.js';
import { failure, LibraryError, classifyError } from './errors.js';
import { VOCAB_STAMP } from '../catalog/index.js';

const isoNow = () => new Date().toISOString();
const INFO_FIELDS = ['name', 'tags', 'note', 'reuseForm'];
const CONTENT_FIELDS = ['meta', 'payload', 'resolved', 'swatches', 'searchText'];

export function createLibraryRepo(backend, { now = isoNow, channel = null } = {}) {
  const subs = new Set();
  const emit = (event) => { for (const fn of subs) { try { fn(event); } catch { /* 購読側の失敗で保存処理を止めない */ } } };
  if (channel) {
    channel.onmessage = (ev) => { if (ev && ev.data && ev.data.type === 'changed') emit({ type: 'remote', revision: ev.data.revision }); };
  }

  /** 読み出した生のデータを、今の版の検査済み保存品へ。だめなら null と理由 */
  function accept(raw) {
    const m = migrateEntry(raw);
    if (!m.ok) return { entry: null, errors: m.errors };
    const v = validateEntry(m.entry);
    return v.ok ? { entry: m.entry, errors: [] } : { entry: null, errors: v.errors };
  }
  async function readAll() {
    try { return await backend.getAll(); } catch (e) { throw e instanceof LibraryError ? e : new LibraryError(classifyError(e), e); }
  }
  async function readOne(id) {
    let raw;
    try { raw = await backend.get(id); } catch (e) { throw e instanceof LibraryError ? e : new LibraryError(classifyError(e), e); }
    return raw ? accept(raw).entry : null;
  }
  /** 書き込みの共通部：検査 → 確定 → 通知 */
  async function write(ops, event) {
    for (const e of [...(ops.add || []), ...(ops.put || [])]) {
      const v = validateEntry(e);
      if (!v.ok) return failure('invalid', v.errors);
    }
    let r;
    try { r = await backend.commit(ops); } catch (e) { r = failure(classifyError(e)); }
    if (!r || !r.ok) return r && r.reason ? r : failure('failed');
    emit({ ...event, revision: r.state.revision });
    if (channel) { try { channel.postMessage({ type: 'changed', revision: r.state.revision }); } catch { /* 通知できなくても保存は成立している */ } }
    return { ok: true, revision: r.state.revision };
  }
  /** 1件を読み、変更して書き戻す */
  async function modify(id, change, event) {
    const cur = await readOne(id);
    if (!cur) return failure('notFound');
    const next = change(cur);
    if (next && next.ok === false) return next;
    const r = await write({ put: [next] }, { ...event, ids: [id] });
    return r.ok ? { ...r, entry: next } : r;
  }
  const trashFilter = (trash) => (e) => (trash === 'include' ? true : trash === 'only' ? e.trashedAt !== null : e.trashedAt === null);

  return {
    get backend() { return backend.kind; },

    /** 一覧。trash: 'exclude'（既定）| 'only' | 'include'。kind で種類を絞る。並びは更新日の新しい順 */
    async list({ kind = null, trash = 'exclude' } = {}) {
      const out = [];
      for (const raw of await readAll()) {
        const { entry } = accept(raw);
        if (!entry || (kind && entry.kind !== kind) || !trashFilter(trash)(entry)) continue;
        out.push(entry);
      }
      return out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? -1 : 1));
    },
    /** 1件。見つからない・壊れているときは null */
    get: (id) => readOne(id),
    /** 保存品の健全性：読める件数と、読めない保存品の理由 */
    async scan() {
      const invalid = [];
      let valid = 0;
      for (const raw of await readAll()) {
        const { entry, errors } = accept(raw);
        if (entry) valid++; else invalid.push({ id: raw && typeof raw.id === 'string' ? raw.id : null, errors });
      }
      return { valid, invalid };
    },

    /** 新規作成。同じIDがあれば上書きせず conflict */
    async create(entry) {
      const r = await write({ add: [entry] }, { type: 'create', ids: [entry && entry.id] });
      return r.ok ? { ...r, entry } : r;
    },
    /** まとめて書く（取り込み・復元用）。add は既存IDがあれば全体を取り消す。put は置き換え。
     *  1つでも不正・失敗なら何も書かない */
    async writeBatch({ add = [], put = [] } = {}) {
      const ids = [...add, ...put].map((e) => e && e.id);
      if (new Set(ids).size !== ids.length) return failure('invalid', ['同じIDの保存品が重複しています']);
      return write({ add, put }, { type: 'batch', ids });
    },
    /** 名前・タグ・メモ・再利用の既定を変える（中身は変えない） */
    updateInfo(id, patch = {}) {
      return modify(id, (e) => {
        const bad = Object.keys(patch).filter((k) => !INFO_FIELDS.includes(k));
        if (bad.length) return failure('invalid', ['変更できない項目です: ' + bad.join(', ')]);
        const n = { ...e };
        if ('name' in patch) n.name = normalizeName(patch.name);
        if ('tags' in patch) n.tags = normalizeTags(patch.tags);
        if ('note' in patch) { const note = normalizeNote(patch.note); if (note) n.note = note; else delete n.note; }
        if ('reuseForm' in patch) {
          if (!REUSE_FORMS.includes(patch.reuseForm)) return failure('invalid', ['再利用の既定が不正です']);
          n.reuseForm = patch.reuseForm;
        }
        n.updatedAt = now();
        return n;
      }, { type: 'update' });
    },
    /** 「保存品を更新」：中身を差し替える（明示的な操作のときだけ）。語彙の版も今のものにする */
    replaceContent(id, content = {}) {
      return modify(id, (e) => {
        const bad = Object.keys(content).filter((k) => !CONTENT_FIELDS.includes(k));
        if (bad.length) return failure('invalid', ['差し替えできない項目です: ' + bad.join(', ')]);
        return { ...e, ...content, vocab: { ...VOCAB_STAMP }, updatedAt: now() };
      }, { type: 'update' });
    },
    /** 使った記録（並べ替え「よく使う」用）。更新日は変えない */
    markUsed(id) {
      return modify(id, (e) => ({ ...e, useCount: e.useCount + 1, usedAt: now() }), { type: 'use' });
    },
    /** 複製（新しいIDの別の保存品。使用回数は0から） */
    async duplicate(id, { name } = {}) {
      const cur = await readOne(id);
      if (!cur) return failure('notFound');
      const t = now();
      const copy = { ...cur, id: newLibraryId(), name: normalizeName(name ?? cur.name + 'のコピー'), createdAt: t, updatedAt: t, useCount: 0, trashedAt: null };
      delete copy.usedAt;
      const r = await write({ add: [copy] }, { type: 'create', ids: [copy.id] });
      return r.ok ? { ...r, entry: copy } : r;
    },

    /* ---------- ゴミ箱 ---------- */
    trash(id) { return modify(id, (e) => (e.trashedAt ? e : { ...e, trashedAt: now() }), { type: 'trash' }); },
    restore(id) { return modify(id, (e) => ({ ...e, trashedAt: null }), { type: 'restore' }); },
    /** 完全に削除（ゴミ箱の中のものだけ）。確認は画面側で行う */
    async purge(id) {
      const cur = await readOne(id);
      if (!cur) return failure('notFound');
      if (cur.trashedAt === null) return failure('notTrashed');
      return write({ del: [id] }, { type: 'purge', ids: [id] });
    },
    /** ゴミ箱を空にする。壊れて読めない保存品は消さない（scan() で別に示す） */
    async emptyTrash() {
      const ids = [];
      for (const raw of await readAll()) { const { entry } = accept(raw); if (entry && entry.trashedAt !== null) ids.push(entry.id); }
      if (!ids.length) return { ok: true, revision: (await backend.getState()).revision, count: 0 };
      const r = await write({ del: ids }, { type: 'purge', ids });
      return r.ok ? { ...r, count: ids.length } : r;
    },

    /* ---------- バックアップの状態と使用量 ---------- */
    /** 最後に書き出した日時と、その後に変更があるか */
    async backupStatus() {
      const s = await backend.getState();
      const changed = s.backup ? s.revision !== s.backup.revision : s.revision > 0;
      return { revision: s.revision, lastBackupAt: s.backup ? s.backup.at : null, changedSinceBackup: changed };
    },
    /** バックアップを書き出したことを記録する（ファイルの保存が終わってから呼ぶ） */
    async markBackedUp(at = now()) {
      let r;
      try { r = await backend.commit({ bump: false, backupAt: at }); } catch (e) { r = failure(classifyError(e)); }
      if (r && r.ok) emit({ type: 'backup', revision: r.state.revision });
      return r && r.ok ? { ok: true, at } : r;
    },
    /** 衣装設計工房自身のデータ量（保存品のJSONのUTF-8バイト数。ゴミ箱を含む）。origin 全体の推定使用量とは別 */
    async usage() {
      let count = 0, trashed = 0, bytes = 0;
      const byKind = Object.fromEntries(KINDS.map((k) => [k, 0]));
      for (const raw of await readAll()) {
        bytes += entryBytes(raw);
        const { entry } = accept(raw);
        if (!entry) continue;
        if (entry.trashedAt !== null) trashed++; else { count++; byKind[entry.kind]++; }
      }
      return { count, trashed, bytes, byKind };
    },

    /** 変更の通知を受け取る。event.type: create | batch | update | use | trash | restore | purge | backup | remote */
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    close() { try { channel && channel.close(); } catch { /* なし */ } backend.close(); }
  };
}
