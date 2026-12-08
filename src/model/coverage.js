/* 被覆範囲。重ね着の相手として成り立つか（範囲が重なるか）の判定に使う。
 * いまはカタログの値（上半身／下半身）だけで決める。将来、丈（クロップド丈で腰に届かない）や
 * 構造（ボレロ・ケープは腕を覆わない など）で変えるときは COVERAGE_RULES に関数を足す。
 * 関数は (garment, catalogEntry, zones) を受け取り、新しい zones を返す。 */
import { getGarment } from '../catalog/index.js';

export const COVERAGE_RULES = [];

export function coverageOf(garment) {
  const e = getGarment(garment.catalogId);
  if (!e) return [];
  let zones = [...e.cover];
  for (const rule of COVERAGE_RULES) zones = rule(garment, e, zones) || zones;
  return zones;
}
/** 重なる範囲（一部でも重なれば空でない） */
export function coverageOverlap(a, b) {
  const zb = coverageOf(b);
  return coverageOf(a).filter((z) => zb.includes(z));
}
