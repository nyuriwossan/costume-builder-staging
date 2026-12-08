/* インスタンスID。同じ辞書IDの衣装・パーツ・装飾でも、個別に編集・削除できるよう一つずつ発行する。 */
let counter = 0;
export function newId(prefix) {
  counter = (counter + 1) % 1679616;
  const rand = (typeof crypto !== 'undefined' && crypto.getRandomValues)
    ? Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join('').slice(0, 10)
    : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${rand}${counter.toString(36)}`;
}
