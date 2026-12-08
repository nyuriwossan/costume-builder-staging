/* 配信ごとの設定。
 * 本番はこのまま使う。検証版のビルド（tools/build-site.mjs --edition staging）は、このファイルだけを書き換えて、
 * 本番と同じ origin でも保存領域（localStorage のキー・IndexedDB・BroadcastChannel の名前）が重ならないようにする。 */
export const NAMESPACE = 'costumeBuilderStaging.';
export const EDITION = 'staging'; // 'production' | 'staging'
