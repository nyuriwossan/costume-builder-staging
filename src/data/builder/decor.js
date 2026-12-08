/* 装飾の位置と配置。
 * 位置は旧 decorationPlacements（14件）を再利用し、胴部・前身頃など不足分だけ cb_ で足す。
 * 配置（斜め・縁取り…）は旧辞書に軸がないため新設。{loc} に位置の名詞句が入る。 */

export const extraLocations = [
  { id: 'cb_bodice', labelJa: '胴部', promptEn: 'bodice' },
  { id: 'cb_front', labelJa: '前身頃', promptEn: 'front' },
  { id: 'cb_neckline', labelJa: '首元', promptEn: 'neckline' },
  { id: 'cb_upper_sleeves', labelJa: '袖の上部', promptEn: 'upper sleeves' },
  { id: 'cb_placket', labelJa: '前立て', promptEn: 'front placket' },
  { id: 'cb_sides', labelJa: '脇', promptEn: 'sides' }
];

/* 衣装直下の装飾で選べる位置：衣装に出せる部位から導く（その部位を付けていなくても選べる）。
 * overall（全体）は常に選べる。 */
export const locationsByPartType = {
  collar: ['collar'],
  neckline: ['cb_neckline'],
  shoulders: ['shoulders'],
  sleeves: ['sleeves', 'cuffs'],
  cb_bodice: ['cb_bodice', 'chest', 'cb_front'],
  closure: ['cb_placket'],
  waist: ['waist'],
  skirt_shape: ['skirt'],
  cb_leg: ['legs'],
  hem: ['hem'],
  back: ['back'],
  cutout: [],
  straps: [],
  cb_hood: []
};
export const locationsByKind = {
  cb_kind_cape: ['cape_edges'],
  cb_kind_skirt: ['skirt'],
  cb_kind_underskirt: ['skirt'],
  cb_kind_pants: ['legs']
};

/* パーツ直下の装飾で選べる位置。空ならパーツ全体（英語ではパーツの名詞を使う）。 */
export const partDecorationLocations = {
  sleeves: ['cuffs', 'cb_upper_sleeves'],
  collar: [],
  cb_bodice: ['chest', 'cb_front', 'cb_sides'],
  skirt_shape: ['hem'],
  waist: [],
  hem: []
};

export const arrangements = [
  { id: 'cb_arr_diagonal', labelJa: '斜め', at: 'set diagonally across the {loc}', bare: 'set diagonally' },
  { id: 'cb_arr_edging', labelJa: '縁取り', at: 'edging the {loc}', bare: 'as edging' },
  { id: 'cb_arr_row', labelJa: '一列に並べる', at: 'in a row along the {loc}', bare: 'in a row' },
  { id: 'cb_arr_vertical', labelJa: '縦に通す', at: 'running vertically down the {loc}', bare: 'running vertically' },
  { id: 'cb_arr_scattered', labelJa: '散らす', at: 'scattered across the {loc}', bare: 'scattered' },
  { id: 'cb_arr_cluster', labelJa: '一か所に集める', at: 'clustered at the {loc}', bare: 'in a cluster' },
  { id: 'cb_arr_center', labelJa: '中央に置く', at: 'centered on the {loc}', bare: 'at the center' },
  { id: 'cb_arr_allover', labelJa: '全面', at: 'covering the {loc}', bare: 'all over' }
];
