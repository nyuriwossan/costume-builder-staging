/* 部位タイプと編集軸。
 *
 * 旧工房の部位スロットは「半袖」「パフスリーブ」が同じ選択肢に並ぶ排他リストだった。
 * ここでは衣装設計上の意味で軸に分け、独立して設定できるようにする（形状・長さ・幅・構造…）。
 * 値のIDは旧IDをそのまま使う。旧IDの英語（shortPrompt）は名詞句なので、
 * 修飾語として前に置く必要がある軸だけ mod（新規の英語）を添える。
 *
 * 軸の role
 *   noun    … 部位名を含む名詞句を1つ選ぶ（"puff sleeves"）。部位の芯になる
 *   mod     … 芯の前に置く修飾語（"short", "fitted"）。mod が新規の英語
 *   feature … 独立した名詞句（"princess seams"）。芯がなくても成立する
 *   sub     … 芯に "with" で付く下位の部位（袖口）
 *   suffix  … 芯の後ろに付く句（"with three tiers"）。suffix が新規の英語
 * option
 *   ref       … '旧辞書/旧ID'。日本語名と英語は旧辞書から引く
 *   exclusive … 「なし」を表す値。選ぶと他の軸は休止（値は消さない）
 *   noun      … 詳細版で名詞句として並べるときの形（"no sleeves"）
 *   showWhen  … 軸を表示する条件（{ axis, in }）。条件外の値は保持したまま出力しない
 */

const ref = (dict, ids, extra = {}) => ids.map((id) => ({ ref: dict + '/' + id, ...(extra[id] || {}) }));

const TIERS = [
  { id: 'cb_tiers_2', labelJa: '2段', suffix: 'with two tiers' },
  { id: 'cb_tiers_3', labelJa: '3段', suffix: 'with three tiers' },
  { id: 'cb_tiers_4', labelJa: '4段', suffix: 'with four tiers' },
  { id: 'cb_tiers_5', labelJa: '5段', suffix: 'with five tiers' },
  { id: 'cb_tiers_many', labelJa: '多段', suffix: 'with many tiers' }
];

export const partTypes = [
  {
    id: 'collar', labelJa: '襟', head: 'collar', noun: 'collar', group: 'cb_area_neck',
    axes: [
      { key: 'shape', labelJa: '形状', role: 'noun', options: [
        ...ref('parts.collar', ['high_standing_collar', 'stand_collar', 'detachable_standing_collar', 'sailor_collar', 'ruffled_collar',
          'point_collar', 'spread_collar', 'button_down_collar', 'band_collar', 'mandarin_collar', 'wing_collar', 'open_collar',
          'peter_pan_collar', 'rounded_collar', 'shawl_collar', 'wide_lapel', 'narrow_lapels', 'notched_lapels', 'peak_lapels', 'shawl_lapels',
          'lace_collar', 'fur_trimmed_collar', 'split_collar']),
        ...ref('parts.asymmetry_detail', ['asymmetric_lapels', 'offset_collar']),
        ...ref('parts.collar', ['no_collar'], { no_collar: { exclusive: true, en: 'collarless', noun: 'no collar' } })
      ] },
      { key: 'size', labelJa: '大きさ', role: 'mod', options: [
        { id: 'cb_collar_small', labelJa: '小さめ', mod: 'small' },
        { id: 'cb_collar_large', labelJa: '大きめ', mod: 'large' },
        { ref: 'parts.collar/oversized_collar', mod: 'oversized' }
      ] }
    ]
  },
  {
    id: 'neckline', labelJa: '首元', head: 'neckline', noun: 'neckline', group: 'cb_area_neck',
    axes: [
      { key: 'shape', labelJa: '形状', role: 'noun', options: ref('parts.neckline', ['crew_neck', 'round_neck', 'v_neck', 'deep_v_neck', 'scoop_neck',
        'boat_neck', 'square_neckline', 'sweetheart_neckline', 'high_neckline', 'mock_neck', 'funnel_neck', 'wide_neckline', 'keyhole_neckline',
        'illusion_neckline', 'plunging_neckline', 'halter_neckline', 'one_shoulder_neckline', 'asymmetric_neckline', 'off_center_neckline',
        'wrap_neckline', 'surplice_neckline', 'cowl_neckline', 'split_neckline', 'notch_neckline', 'open_neckline']) }
    ]
  },
  {
    id: 'shoulders', labelJa: '肩', head: 'shoulders', noun: 'shoulders', plural: true, sideCapable: true, group: 'cb_area_upper',
    axes: [
      { key: 'shape', labelJa: '形状', role: 'noun', options: ref('parts.shoulders', ['natural_shoulders', 'fitted_shoulders', 'structured_shoulders',
        'padded_shoulders', 'broad_shoulders', 'puff_shoulders', 'gathered_shoulders', 'dropped_shoulders', 'raglan_shoulders', 'cape_shoulders', 'epaulettes']) },
      { key: 'cut', labelJa: '肩の出し方', role: 'feature', options: ref('parts.shoulders', ['off_shoulder', 'one_shoulder', 'cold_shoulder'], {
        off_shoulder: { noun: 'an off-shoulder cut' } }) }
    ]
  },
  {
    id: 'sleeves', labelJa: '袖', head: 'sleeves', noun: 'sleeves', plural: true, sideCapable: true, group: 'cb_area_upper',
    axes: [
      { key: 'length', labelJa: '長さ', role: 'mod', options: [
        { ref: 'parts.sleeves/sleeveless', exclusive: true, noun: 'no sleeves' },
        { ref: 'parts.sleeves/short_sleeves', mod: 'short' },
        { ref: 'parts.sleeves/elbow_sleeves', mod: 'elbow-length' },
        { ref: 'parts.sleeves/three_quarter_sleeves', mod: 'three-quarter-length' },
        { ref: 'parts.sleeves/long_sleeves', mod: 'long' },
        { ref: 'parts.sleeves/extra_long_sleeves', mod: 'extra-long' },
        { ref: 'parts.sleeves/hand_covering_sleeves', mod: 'hand-covering' }
      ] },
      { key: 'shape', labelJa: '形状', role: 'noun', options: ref('parts.sleeves', ['puff_sleeves', 'balloon_sleeves', 'bishop_sleeves',
        'lantern_sleeves', 'leg_of_mutton_sleeves', 'bell_sleeves', 'trumpet_sleeves', 'flared_sleeves', 'kimono_sleeves', 'raglan_sleeves',
        'dolman_sleeves', 'batwing_sleeves', 'cap_sleeves']) },
      { key: 'width', labelJa: '幅・ボリューム', role: 'mod', options: [
        { ref: 'parts.sleeves/fitted_sleeves', mod: 'fitted' },
        { ref: 'parts.sleeves/straight_sleeves', mod: 'straight' },
        { ref: 'parts.sleeves/tapered_sleeves', mod: 'tapered' },
        { ref: 'parts.sleeves/wide_sleeves', mod: 'wide' }
      ] },
      { key: 'structure', labelJa: '構造', role: 'mod', multi: true, options: [
        { ref: 'parts.sleeves/slit_sleeves', mod: 'slit' },
        { ref: 'parts.sleeves/split_sleeves', mod: 'split' },
        { ref: 'parts.sleeves/layered_sleeves', mod: 'layered' },
        { ref: 'parts.sleeves/detached_sleeves', mod: 'detached' },
        { ref: 'parts.sleeves/overlay_sleeves', mod: 'sheer-overlay' }
      ] },
      { key: 'cuff', labelJa: '袖口', role: 'sub', options: ref('parts.cuffs', ['plain_cuffs', 'lace_cuffs', 'ruffled_cuffs', 'buttoned_cuffs',
        'french_cuffs', 'folded_cuffs', 'rolled_cuffs', 'wide_cuffs', 'narrow_cuffs', 'flared_cuffs', 'ornate_cuffs', 'buckled_cuffs',
        'elastic_cuffs', 'ribbed_cuffs', 'split_cuffs']) }
    ]
  },
  {
    id: 'cb_bodice', labelJa: '胴部', head: 'bodice', noun: 'bodice', group: 'cb_area_upper', featureLoc: 'on the bodice',
    axes: [
      { key: 'construction', labelJa: '構造', role: 'feature', multi: true, options: ref('parts.construction_detail', ['princess_seams',
        'panel_construction', 'shaped_seams', 'contrast_seams', 'decorative_seams', 'topstitched', 'quilted_panels', 'pleated_panels',
        'gathered_panels', 'ruched_construction', 'shirred_construction', 'draped_panels', 'wrapped_panels', 'layered_panels',
        'overlapping_panels', 'corseted_structure', 'boned_structure', 'reinforced_structure', 'unstructured', 'modular_panels', 'detachable_panels']) },
      { key: 'asymmetry', labelJa: '左右差', role: 'feature', multi: true, options: ref('parts.asymmetry_detail', ['diagonal_draping',
        'one_sided_pleating', 'one_sided_ruffles', 'one_sided_ornamentation', 'side_focused_design']) }
    ]
  },
  {
    id: 'closure', labelJa: '開閉', head: 'closure', noun: 'closure', group: 'cb_area_upper',
    axes: [
      { key: 'type', labelJa: '留め方', role: 'feature', options: [
        ...ref('parts.closure', ['button_front', 'hidden_placket', 'single_breasted', 'double_breasted', 'zip_front', 'asymmetric_zipper',
          'side_zipper', 'back_zipper', 'concealed_zipper', 'snap_buttons', 'hook_and_eye', 'buckle_fastening', 'multiple_buckles',
          'clasp_closure', 'fictional_clasp', 'lace_up_front', 'lace_up_back', 'corset_lacing', 'wrap_closure', 'tie_front',
          'frog_closures', 'knot_buttons']),
        { ref: 'parts.asymmetry_detail/diagonal_closure' }
      ] }
    ]
  },
  {
    id: 'waist', labelJa: 'ウエスト', head: 'waist', noun: 'waist', group: 'cb_area_middle', colorAxis: 'sash',
    axes: [
      { key: 'line', labelJa: '位置・締め具合', role: 'feature', options: ref('silhouette.waist', ['natural_waist', 'high_waist', 'empire_waist',
        'dropped_waist', 'low_waist', 'fitted_waist', 'cinched_waist', 'loose_waist', 'elongated_waist', 'corseted_silhouette']) },
      { key: 'structure', labelJa: '構造', role: 'feature', options: ref('parts.waist', ['corset_waist', 'peplum_waist', 'drawstring_waist',
        'elastic_waistband', 'waist_panel', 'waist_harness']) },
      { key: 'sash', labelJa: '帯・ベルト（衣装付属）', role: 'feature', options: ref('parts.waist', ['sash', 'royal_sash', 'obi', 'ribbon_tie',
        'bow_belt', 'leather_belt', 'narrow_belt', 'wide_belt', 'double_belt', 'utility_belt', 'chain_belt']) }
    ]
  },
  {
    id: 'skirt_shape', labelJa: 'スカート形状', head: 'skirt', noun: 'skirt', group: 'cb_area_lower', mergeIntoHead: 'skirt',
    axes: [
      { key: 'shape', labelJa: '形状', role: 'noun', options: ref('parts.skirt_shape', ['a_line_skirt', 'straight_skirt', 'pencil_skirt',
        'pleated_skirt', 'circle_skirt', 'full_skirt', 'gathered_skirt', 'tiered_skirt', 'mermaid_skirt', 'micro_mini_skirt', 'bubble_skirt',
        'tulip_skirt', 'wrap_skirt', 'handkerchief_skirt', 'asymmetric_skirt', 'fishtail_skirt']) },
      { key: 'volume', labelJa: '幅・ボリューム', role: 'mod', options: [
        { ref: 'silhouette.lowerVolume/slim', mod: 'slim' },
        { ref: 'silhouette.lowerVolume/flared', mod: 'flared' },
        { ref: 'silhouette.lowerVolume/voluminous', mod: 'voluminous' },
        { ref: 'silhouette.lowerVolume/bell_volume', mod: 'bell-shaped' }
      ] },
      { key: 'tiers', labelJa: '段数', role: 'suffix', showWhen: { axis: 'shape', in: ['tiered_skirt'] }, options: TIERS },
      { key: 'panel', labelJa: '構造', role: 'feature', options: ref('parts.asymmetry_detail', ['asymmetric_skirt_panel']) }
    ]
  },
  {
    id: 'cb_leg', labelJa: 'パンツの形', head: null, noun: 'leg', group: 'cb_area_lower', mergeIntoGarment: true,
    axes: [
      { key: 'shape', labelJa: '脚の形', role: 'mod', options: [
        { ref: 'parts.bottoms/fitted_trousers', mod: 'fitted' },
        { ref: 'parts.bottoms/straight_trousers', mod: 'straight-leg' },
        { ref: 'parts.bottoms/tapered_trousers', mod: 'tapered' },
        { ref: 'parts.bottoms/flared_trousers', mod: 'flared' },
        { ref: 'parts.bottoms/wide_trousers', mod: 'wide-leg' },
        { id: 'cb_leg_balloon', labelJa: 'バルーン', mod: 'balloon-leg' }
      ] }
    ]
  },
  {
    id: 'hem', labelJa: '裾', head: 'hem', noun: 'hem', group: 'cb_area_lower',
    axes: [
      { key: 'shape', labelJa: '形状', role: 'mod', options: [
        { ref: 'parts.hem/straight_hem', mod: 'straight' },
        { ref: 'parts.hem/curved_hem', mod: 'curved' },
        { ref: 'parts.hem/rounded_hem', mod: 'rounded' },
        { ref: 'parts.hem/scalloped_hem', mod: 'scalloped' },
        { ref: 'parts.hem/asymmetric_hem', mod: 'asymmetric' },
        { ref: 'parts.asymmetry_detail/uneven_hem', mod: 'uneven' },
        { ref: 'parts.hem/handkerchief_hem', mod: 'handkerchief' },
        { ref: 'parts.hem/high_low_hem', mod: 'high-low' },
        { ref: 'parts.hem/fishtail_hem', mod: 'fishtail' },
        { ref: 'parts.hem/stepped_hem', mod: 'stepped' },
        { ref: 'parts.hem/trailing_hem', mod: 'trailing' },
        { ref: 'parts.hem/floor_sweeping_hem', mod: 'floor-sweeping' }
      ] },
      { key: 'finish', labelJa: '仕上げ', role: 'mod', options: [
        { ref: 'parts.hem/ruffled_hem', mod: 'ruffled' },
        { ref: 'parts.hem/layered_hem', mod: 'layered' },
        { ref: 'parts.hem/lace_hem', mod: 'lace-trimmed' },
        { ref: 'parts.hem/raw_hem', mod: 'raw' },
        { ref: 'parts.hem/torn_hem', mod: 'frayed' }
      ] },
      { key: 'tiers', labelJa: '段数', role: 'suffix', showWhen: { axis: 'finish', in: ['ruffled_hem', 'layered_hem'] }, options: TIERS },
      { key: 'slit', labelJa: 'スリット', role: 'suffix', options: [
        { ref: 'parts.hem/split_hem', suffix: 'with a split' },
        { ref: 'parts.hem/side_slit_hem', suffix: 'with a side slit' },
        { ref: 'parts.hem/double_slit_hem', suffix: 'with slits on both sides' },
        { ref: 'parts.hem/high_slit_hem', suffix: 'with a high side slit' },
        { ref: 'parts.hem/modest_slit_hem', suffix: 'with a modest side slit' }
      ] }
    ]
  },
  {
    id: 'straps', labelJa: '肩紐', head: 'straps', noun: 'straps', plural: true, group: 'cb_area_upper',
    axes: [
      { key: 'type', labelJa: '種類', role: 'feature', options: ref('parts.straps', ['thin_straps', 'halter_strap', 'cross_back_straps', 'strapless'], {
        strapless: { exclusive: true, noun: 'a strapless cut' } }) }
    ]
  },
  {
    id: 'back', labelJa: '背中', head: 'back', noun: 'back', group: 'cb_area_middle',
    axes: [
      { key: 'shape', labelJa: '開き', role: 'feature', options: [
        ...ref('parts.back', ['covered_back', 'open_back']),
        ...ref('parts.cutout', ['low_back', 'upper_back_cutout', 'backless'])
      ] }
    ]
  },
  {
    id: 'cutout', labelJa: '開口', head: 'cutouts', noun: 'cutouts', plural: true, group: 'cb_area_middle',
    axes: [
      { key: 'type', labelJa: '種類', role: 'feature', multi: true, options: ref('parts.cutout', ['small_keyhole', 'chest_keyhole',
        'shoulder_cutouts', 'cold_shoulder_cutouts', 'side_cutouts', 'deep_side_openings', 'underarm_cutouts', 'waist_cutouts',
        'midriff_cutout', 'geometric_cutouts', 'diamond_cutout', 'circular_cutout', 'asymmetric_cutout', 'side_open_panels', 'open_sides',
        'layered_cutout_panels', 'mesh_inset_cutout']) }
    ]
  },
  {
    id: 'cb_hood', labelJa: 'フード', head: 'hood', noun: 'hood', group: 'cb_area_neck',
    axes: [
      { key: 'shape', labelJa: '形状', role: 'noun', options: [
        { id: 'cb_hood_plain', labelJa: '標準のフード', en: 'hood' },
        { id: 'cb_hood_pointed', labelJa: '先の尖ったフード', en: 'pointed hood' },
        { id: 'cb_hood_deep', labelJa: '深いフード', en: 'deep hood' },
        { id: 'cb_hood_wide', labelJa: '襟ぐりの広いフード', en: 'wide draped hood' }
      ] }
    ]
  }
];

/* 部位の表示グループ（裁断台の並び順を首→上半身→胴→下半身にそろえる） */
export const partAreas = [
  { id: 'cb_area_neck', labelJa: '首まわり' },
  { id: 'cb_area_upper', labelJa: '上半身' },
  { id: 'cb_area_middle', labelJa: '胴・腰' },
  { id: 'cb_area_lower', labelJa: '下半身' }
];

/* 旧語彙のうち、軸の再整理で使わなくなったもの（旧JSONの取り込み時の読み替え先を兼ねる） */
export const retiredLegacyOptions = [
  { ref: 'parts.sleeves/fitted_long_sleeves', reasonJa: '「幅：体に沿う」＋「長さ：長袖」の組み合わせで表す', mapTo: { width: 'fitted_sleeves', length: 'long_sleeves' } },
  { ref: 'parts.sleeves/one_sleeve', reasonJa: '左右の設定（片側のみ）で表す', mapTo: { side: 'left' } },
  { ref: 'parts.sleeves/asymmetric_sleeves', reasonJa: '左右の設定（左右別）で表す', mapTo: { side: 'pair' } },
  { ref: 'parts.asymmetry_detail/one_sleeve_design', reasonJa: '袖の左右設定で表す', mapTo: { side: 'left' } },
  { ref: 'parts.asymmetry_detail/mismatched_sleeves', reasonJa: '袖の左右別で表す', mapTo: { side: 'pair' } },
  { ref: 'parts.asymmetry_detail/uneven_sleeve_lengths', reasonJa: '袖の左右別で長さを変えて表す', mapTo: { side: 'pair' } },
  { ref: 'parts.asymmetry_detail/one_shoulder_design', reasonJa: '肩の「片肩」と同義', mapTo: { cut: 'one_shoulder' } },
  { ref: 'parts.asymmetry_detail/asymmetric_cutout', reasonJa: '開口の asymmetric_cutout と同義（開口側を採用）', mapTo: { type: 'asymmetric_cutout' } },
  { ref: 'parts.asymmetry_detail/single_shoulder_guard', reasonJa: '鎧の部品。初版の部位に含めない', mapTo: null },
  { ref: 'parts.asymmetry_detail/one_sided_cape', reasonJa: 'ケープ（衣装）として追加して表す', mapTo: null }
];
