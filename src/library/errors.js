/* ライブラリの保存・読み込みの失敗の分類と、利用者に見せる文言。
 * 書き込みは、完了を確かめるまで成功として扱わない（成功の表示は ok:true を受け取ってから出す）。 */
export const MESSAGES = Object.freeze({
  quota: 'ブラウザの保存容量が不足しているため、保存できませんでした。ライブラリをJSONで書き出して控えを取り、不要な保存品やゴミ箱を整理してください。',
  conflict: '同じIDの保存品がすでにあるため、保存しませんでした。',
  invalid: '保存品の形が正しくないため、保存しませんでした。',
  unavailable: 'ライブラリの保存領域を開けませんでした。プライベートブラウズや、ブラウザの保存の設定を確認してください。',
  closed: 'ライブラリの保存領域が閉じられました（別のタブで更新された可能性があります）。ページを再読み込みしてください。',
  timeout: '保存が時間内に終わらなかったため、取り消しました。この保存はされていません。もう一度試してください。',
  failed: '保存に失敗しました。もう一度試しても失敗する場合は、ライブラリをJSONで書き出して控えを取ってください。',
  notFound: '保存品が見つかりません。別のタブで削除された可能性があります。',
  notTrashed: 'ゴミ箱に入っていない保存品は、完全に削除できません。'
});

/** IndexedDB などの例外を、理由の分類へ */
export function classifyError(err) {
  const name = err && err.name;
  if (name === 'QuotaExceededError' || (err && (err.code === 22 || err.code === 1014))) return 'quota';
  if (name === 'ConstraintError') return 'conflict';
  if (name === 'DataCloneError' || name === 'DataError') return 'invalid';
  if (name === 'InvalidStateError' || name === 'SecurityError' || name === 'NotFoundError' || name === 'VersionError') return 'unavailable';
  return 'failed';
}

/** 失敗の結果（書き込み系の戻り値） */
export const failure = (reason, errors = []) => ({ ok: false, reason, messageJa: MESSAGES[reason] || MESSAGES.failed, errors });

/** 読み込みの失敗は例外で知らせる */
export class LibraryError extends Error {
  constructor(reason, cause) {
    super(MESSAGES[reason] || MESSAGES.failed);
    this.name = 'LibraryError';
    this.reason = reason;
    this.messageJa = this.message;
    if (cause) this.cause = cause;
  }
}
