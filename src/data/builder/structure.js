/* 衣装設計工房の新規語彙：層・被覆範囲・衣服種別。
 * 旧語彙を参照するものは ref（'辞書/ID'）で示し、ここでは日本語名・英語を重複して書かない。
 * 新規IDは必ず cb_ で始める。 */

/* 重ね着の層。rank が小さいほど肌に近い。
 * 旧工房の layers（base/inner/main/outer）を再利用し、ベストやカーディガンのための中間着だけ新設した。
 * ここに書くのは「カタログ由来の初期値」の語彙。ユーザーが確定した重ね着関係は Outfit.layering に別に持つ。 */
export const layers = [
  { ref: 'layers/base', rank: 0 },
  { ref: 'layers/inner', rank: 1 },
  { ref: 'layers/main', rank: 2 },
  { id: 'cb_mid', labelJa: '中間着', rank: 3, noteJa: 'ベスト・カーディガン・コルセットなど、主層の上で外衣の下' },
  { ref: 'layers/outer', rank: 4 }
];

/* 被覆範囲。重ね着の関係は、範囲が重なる衣装同士でしか成立しない。 */
export const coverageZones = [
  { id: 'cb_zone_upper', labelJa: '上半身', noteJa: '胴の上部と腕' },
  { id: 'cb_zone_lower', labelJa: '下半身', noteJa: '腰から脚' }
];

/* ベース選択の分類タブ */
export const garmentGroups = [
  { id: 'cb_group_full', labelJa: '全身' },
  { id: 'cb_group_upper', labelJa: '上半身' },
  { id: 'cb_group_lower', labelJa: '下半身' },
  { id: 'cb_group_outer', labelJa: 'アウター' },
  { id: 'cb_group_inner', labelJa: 'インナー' },
  { id: 'cb_group_ensemble', labelJa: 'セット衣装' }
];

/* 様式の絞り込み（検索の補助。出力には使わない） */
export const garmentStyles = [
  { id: 'cb_style_modern', labelJa: '現代' },
  { id: 'cb_style_historical', labelJa: '歴史' },
  { id: 'cb_style_ethnic', labelJa: '和装・民族' },
  { id: 'cb_style_fantasy', labelJa: 'ファンタジー' },
  { id: 'cb_style_stage', labelJa: '舞台・仮装' }
];

/* 丈の候補セット。値は旧 silhouette.length のID。英語の修飾語形は modifiers.js。 */
export const lengthSets = {
  cb_len_skirt: ['micro', 'mini', 'above_knee', 'knee', 'below_knee', 'midi', 'calf_length', 'ankle_length', 'maxi', 'floor', 'high_low', 'train', 'long_train'],
  cb_len_top: ['ultra_cropped', 'cropped', 'waist_length', 'hip_length', 'upper_thigh'],
  cb_len_coat: ['cropped', 'waist_length', 'hip_length', 'upper_thigh', 'above_knee', 'knee', 'below_knee', 'calf_length', 'ankle_length', 'floor', 'high_low', 'train'],
  cb_len_pants: ['upper_thigh', 'above_knee', 'knee', 'calf_length', 'cropped', 'ankle_length', 'floor']
};

/* 衣服種別：どの部位を出すか（core＝最初から待ち針を表示、more＝「ほかの部位」から展開）。
 * 部位タイプのIDは part-types.js。 */
export const garmentKinds = [
  { id: 'cb_kind_top', labelJa: 'トップス', lengthSet: 'cb_len_top',
    core: ['collar', 'neckline', 'sleeves', 'cb_bodice', 'hem'], more: ['shoulders', 'closure', 'waist', 'back', 'cutout', 'cb_hood'] },
  { id: 'cb_kind_dress', labelJa: 'ワンピース・ドレス', lengthSet: 'cb_len_skirt',
    core: ['collar', 'neckline', 'sleeves', 'cb_bodice', 'waist', 'skirt_shape', 'hem'], more: ['shoulders', 'straps', 'closure', 'back', 'cutout'] },
  { id: 'cb_kind_jumpsuit', labelJa: 'つなぎ・ジャンプスーツ', lengthSet: 'cb_len_pants',
    core: ['collar', 'neckline', 'sleeves', 'waist', 'cb_leg'], more: ['shoulders', 'straps', 'cb_bodice', 'closure', 'back', 'cutout', 'hem'] },
  { id: 'cb_kind_leotard', labelJa: 'ボディスーツ・水着', lengthSet: null,
    core: ['neckline', 'sleeves', 'straps', 'back'], more: ['collar', 'cb_bodice', 'closure', 'cutout', 'shoulders'] },
  { id: 'cb_kind_skirt', labelJa: 'スカート', lengthSet: 'cb_len_skirt',
    core: ['waist', 'skirt_shape', 'hem'], more: ['closure', 'cutout'] },
  { id: 'cb_kind_pants', labelJa: 'パンツ', lengthSet: 'cb_len_pants',
    core: ['waist', 'cb_leg', 'hem'], more: ['closure', 'cutout'] },
  { id: 'cb_kind_vest', labelJa: 'ベスト・コルセット', lengthSet: 'cb_len_top',
    core: ['collar', 'neckline', 'cb_bodice', 'closure', 'hem'], more: ['straps', 'back', 'waist'] },
  { id: 'cb_kind_jacket', labelJa: 'ジャケット', lengthSet: 'cb_len_top',
    core: ['collar', 'sleeves', 'closure', 'hem'], more: ['shoulders', 'cb_bodice', 'waist', 'back', 'cb_hood'] },
  { id: 'cb_kind_coat', labelJa: 'コート・ローブ', lengthSet: 'cb_len_coat',
    core: ['collar', 'sleeves', 'closure', 'waist', 'hem'], more: ['shoulders', 'cb_bodice', 'back', 'cb_hood'] },
  { id: 'cb_kind_cape', labelJa: 'ケープ・外套', lengthSet: 'cb_len_coat',
    core: ['collar', 'closure', 'hem', 'cb_hood'], more: ['shoulders'] },
  { id: 'cb_kind_kimono', labelJa: '和装', lengthSet: 'cb_len_coat',
    core: ['collar', 'sleeves', 'waist', 'hem'], more: ['cb_bodice'] },
  { id: 'cb_kind_overlay', labelJa: 'エプロン・タバード', lengthSet: 'cb_len_coat',
    core: ['neckline', 'waist', 'hem'], more: ['cb_bodice', 'closure', 'straps'] },
  { id: 'cb_kind_slip', labelJa: 'キャミソール・スリップ', lengthSet: 'cb_len_skirt',
    core: ['neckline', 'straps', 'hem'], more: ['cb_bodice', 'back'] },
  { id: 'cb_kind_underskirt', labelJa: 'ペチコート', lengthSet: 'cb_len_skirt',
    core: ['waist', 'skirt_shape', 'hem'], more: [] },
  { id: 'cb_kind_armor', labelJa: '鎧・胴衣', lengthSet: 'cb_len_top',
    core: ['cb_bodice', 'shoulders', 'closure'], more: ['hem', 'collar', 'sleeves'] },
  /* 旧工房のセット衣装。部位は旧大分類のスロット一覧から part-types の対応表で導く。 */
  { id: 'cb_kind_ensemble', labelJa: 'セット衣装', lengthSet: 'cb_len_coat', core: [], more: [] }
];

/* セット衣装（旧 garmentCategories.slots）→ 新しい部位タイプ。対応のない旧スロットは初版では出さない。 */
export const legacySlotToPartType = {
  neckline: 'neckline', collar: 'collar', shoulders: 'shoulders', sleeves: 'sleeves', cuffs: 'sleeves',
  waist: 'waist', skirt_shape: 'skirt_shape', hem: 'hem', closure: 'closure', cutout: 'cutout',
  construction_detail: 'cb_bodice', asymmetry_detail: 'cb_bodice', back: 'back', straps: 'straps'
};
