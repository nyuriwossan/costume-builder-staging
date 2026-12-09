/* 小物の種類と編集軸。部位タイプ（part-types.js）と同じ仕組みで、軸の役割は次のとおり。
 *   noun     … 種類。小物の芯になる名詞句（"lace-up boots"）
 *   mod      … 芯の前に置く修飾語（"knee-high", "stiletto-heeled"）
 *   suffix   … 芯の後ろに置く句（"with a wide brim"）
 *   position … 身に着ける位置。{side} に「left 」「right 」または空が入る（"on the {side}ring finger"）
 *   gem      … 宝石。"set with a ruby" の形にする。宝石の色（color2）を前に置ける
 *   mark     … 印（ナースキャップの十字）。mod は芯の前、suffix は芯の後ろ。suffix の {color} に印の色（color2）が入る
 * 小物の設定（type 定義）
 *   group     … 小物選択の分類（首・頭まわり／手・腕／足元…）
 *   head      … 種類を選ばないときの名詞。plural は複数形の名詞
 *   side      … { mode: 'pair'（左右一組。既定は両方）| 'single'（片方に着ける。既定は指定なし）, noun: 左右を言うときの部位名 }
 *   color     … 主の色の見出し。metal:true なら金属色の候補を先に出し、連動の既定をセットの金属色にする
 *   color2    … 2つ目の色（宝石の色・レンズの色など）。役割 apply: 'gem' | 'lens' | 'mark'（ナースキャップの十字）。
 *               noRed:true なら赤系（赤・ピンク系統、赤みの強いHEX）を選べず、出力もしない。showWhen で表示する条件を付けられる
 *   material  … false なら素材欄を出さない（軸で素材を持つ手袋など）
 *   attach    … 衣装に取り付けられる小物。{ en: 'pinned to the {where}', locations: true（取り付け先の位置を選べる） }
 *               {where} は「位置 of the 衣装名」または「衣装名」
 * 値のIDは旧語彙があればそのまま使う（ref）。新規は cb_。 */

const ref = (dict, ids, extra = {}) => ids.map((id) => ({ ref: dict + '/' + id, ...(extra[id] || {}) }));
const cb = (id, labelJa, en, extra = {}) => ({ id, labelJa, en, ...extra });
const mod = (id, labelJa, m, extra = {}) => ({ id, labelJa, mod: m, ...extra });
const suf = (id, labelJa, s) => ({ id, labelJa, suffix: s });
const pos = (id, labelJa, at) => ({ id, labelJa, at });

/* 宝石（ネックレス・耳飾り・指輪・腕飾り・ブローチ・髪飾りで共通） */
const GEMS = [
  cb('cb_gem_pearl', '真珠', 'pearl'), cb('cb_gem_diamond', 'ダイヤモンド', 'diamond'), cb('cb_gem_ruby', 'ルビー', 'ruby'),
  cb('cb_gem_sapphire', 'サファイア', 'sapphire'), cb('cb_gem_emerald', 'エメラルド', 'emerald'), cb('cb_gem_amethyst', 'アメジスト', 'amethyst'),
  cb('cb_gem_topaz', 'トパーズ', 'topaz'), cb('cb_gem_garnet', 'ガーネット', 'garnet'), cb('cb_gem_opal', 'オパール', 'opal'),
  cb('cb_gem_moonstone', 'ムーンストーン', 'moonstone'), cb('cb_gem_jade', '翡翠', 'jade stone'), cb('cb_gem_onyx', 'オニキス', 'onyx'),
  cb('cb_gem_turquoise', 'ターコイズ', 'turquoise'), cb('cb_gem_amber', '琥珀', 'amber'), cb('cb_gem_coral', '珊瑚', 'coral bead'),
  cb('cb_gem_crystal', '水晶・クリスタル', 'crystal')
];
const gemAxis = { key: 'gem', labelJa: '宝石', role: 'gem', options: GEMS };
const METAL = { labelJa: '金属の色', metal: true };
const GEM_COLOR = { labelJa: '宝石の色', apply: 'gem' };

export const accessoryGroups = [
  { id: 'cb_accg_head', labelJa: '頭・顔' },
  { id: 'cb_accg_neck', labelJa: '首・胸元' },
  { id: 'cb_accg_hand', labelJa: '手・腕' },
  { id: 'cb_accg_waist', labelJa: '腰・身体' },
  { id: 'cb_accg_feet', labelJa: '脚・足元' },
  { id: 'cb_accg_carry', labelJa: '持ち物' }
];

export const accessoryTypes = [
  /* ---------- 頭・顔 ---------- */
  {
    id: 'cb_acc_headwear', labelJa: '帽子・頭飾り', group: 'cb_accg_head', head: 'headpiece', color: { labelJa: '色' }, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_hat_beret', 'ベレー帽', 'beret'), cb('cb_hat_cloche', 'クロッシュ', 'cloche hat'), cb('cb_hat_boater', 'カンカン帽', 'straw boater hat'),
        cb('cb_hat_top', 'シルクハット', 'top hat'), cb('cb_hat_bowler', '山高帽', 'bowler hat'), cb('cb_hat_fedora', '中折れ帽', 'fedora'),
        cb('cb_hat_newsboy', 'キャスケット', 'newsboy cap'), cb('cb_hat_wide', '女優帽・つば広帽', 'wide-brimmed hat'), cb('cb_hat_mini', 'ミニハット', 'small tilted hat'),
        cb('cb_hat_beanie', 'ニット帽', 'knit beanie'), cb('cb_hat_headdress', 'ヘッドドレス', 'lace headdress'), cb('cb_hat_veil', 'ヴェール', 'veil'),
        cb('cb_hat_tiara', 'ティアラ', 'tiara'), cb('cb_hat_headband', 'カチューシャ', 'headband'),
        ...ref('parts.headwear', ['bonnet', 'oversized_bonnet', 'circlet', 'tall_crown', 'flower_crown', 'hood', 'officer_cap', 'tricorn_hat', 'witch_hat',
          'elf_cap', 'santa_hat', 'hachimaki', 'animal_ear_headband', 'bunny_ear_headband', 'cat_ear_beanie', 'bear_ear_beret', 'reindeer_antler_headband'])
      ] },
      { key: 'brim', labelJa: 'つば', role: 'suffix', options: [
        suf('cb_brim_none', 'つばなし', 'without a brim'), suf('cb_brim_narrow', '狭いつば', 'with a narrow brim'),
        suf('cb_brim_wide', '広いつば', 'with a wide brim'), suf('cb_brim_floppy', '波打つ柔らかなつば', 'with a floppy brim'),
        suf('cb_brim_upturned', '反り返ったつば', 'with an upturned brim') ] },
      { key: 'wear', labelJa: 'かぶり方', role: 'position', options: [
        pos('cb_hwear_tilted', '傾けて', 'tilted to one side'), pos('cb_hwear_back', '後ろ寄りに', 'worn toward the back of the head'),
        pos('cb_hwear_low', '目深に', 'pulled low over the eyes') ] }
    ]
  },
  {
    /* ナースキャップ（2026-12-09 追加）。十字は自動では付けない。「十字マーク」で無地か十字ありかを明示し、
     * 十字の色は赤系を選べない（赤十字標章と混同されるため。赤系は出力もしない）。英文に "red cross" は出さない。 */
    id: 'cb_acc_nursecap', labelJa: 'ナースキャップ', group: 'cb_accg_head', head: 'nurse cap', color: { labelJa: 'キャップの色' },
    color2: { labelJa: '十字の色', apply: 'mark', noRed: true, showWhen: { axis: 'mark', in: ['cb_ncap_cross'] } }, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '形', role: 'noun', options: [
        cb('cb_ncap_classic', '定番のナースキャップ', 'nurse cap'), cb('cb_ncap_small', '小さめのナースキャップ', 'small nurse cap'),
        cb('cb_ncap_folded', '折り返しのあるナースキャップ', 'folded-brim nurse cap') ] },
      { key: 'mark', labelJa: '十字マーク', role: 'mark', options: [
        { id: 'cb_ncap_plain', labelJa: '無地（十字なし）', mod: 'plain', suffix: 'with no cross or emblem' },
        { id: 'cb_ncap_cross', labelJa: '十字マークあり', suffix: 'with a small {color}cross mark' } ] },
      { key: 'wear', labelJa: 'かぶり方', role: 'position', options: [
        pos('cb_ncwear_back', '後ろ寄りに', 'worn toward the back of the head'), pos('cb_ncwear_tilted', '傾けて', 'tilted to one side') ] }
    ]
  },
  {
    id: 'cb_acc_hair', labelJa: '髪飾り・髪留め', group: 'cb_accg_head', head: 'hair ornament', side: { mode: 'single', noun: 'side of the head' },
    color: { labelJa: '色' }, color2: GEM_COLOR, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_hair_ribbon', 'リボン', 'hair ribbon'), cb('cb_hair_bow', '大きなリボン', 'large hair bow'), cb('cb_hair_pin', 'ヘアピン', 'hairpin'),
        cb('cb_hair_barrette', 'バレッタ', 'barrette'), cb('cb_hair_clip', 'ヘアクリップ', 'hair clip'), cb('cb_hair_comb', 'コーム・櫛', 'decorative hair comb'),
        cb('cb_hair_kanzashi', '簪', 'kanzashi hairpin'), cb('cb_hair_stick', 'かんざし（一本挿し）', 'hair stick'), cb('cb_hair_flower', '花の髪飾り', 'flower hairpin'),
        cb('cb_hair_scrunchie', 'シュシュ', 'scrunchie'), cb('cb_hair_tie', 'ヘアゴム', 'hair tie'), cb('cb_hair_cord', '組紐・装飾紐', 'braided hair cord'),
        cb('cb_hair_tassel', '房飾り', 'tassel hair ornament'), cb('cb_hair_chain', 'ヘアチェーン', 'hair chain'), cb('cb_hair_beads', 'ビーズの髪飾り', 'beaded hair ornament'),
        cb('cb_hair_feather', '羽根飾り', 'feather hair ornament') ] },
      gemAxis,
      { key: 'place', labelJa: '付ける位置', role: 'position', options: [
        pos('cb_hpos_top', '頭頂', 'on top of the head'), pos('cb_hpos_side', '横（こめかみ）', 'on the {side}side of the head'),
        pos('cb_hpos_back', '後頭部', 'at the back of the head'), pos('cb_hpos_bun', 'まとめ髪', 'in the hair bun'),
        pos('cb_hpos_ponytail', '結び目', 'at the base of the ponytail'), pos('cb_hpos_braid', '三つ編みの先', 'at the end of the braid'),
        pos('cb_hpos_bangs', '前髪', 'pinning back the bangs') ] }
    ]
  },
  {
    id: 'cb_acc_mask', labelJa: '仮面・マスク', group: 'cb_accg_head', head: 'mask', color: { labelJa: '色' }, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        ...ref('parts.headwear', ['masquerade_mask', 'venetian_full_face_mask']),
        cb('cb_mask_half', '顔の半分を覆う仮面', 'half-face mask'), cb('cb_mask_fox', '狐面', 'Japanese fox mask'), cb('cb_mask_plague', '嘴の仮面', 'plague doctor mask'),
        cb('cb_mask_veil', '口元のヴェール', 'sheer face veil'), cb('cb_mask_cloth', '布マスク', 'cloth face mask'), cb('cb_mask_gas', 'ガスマスク', 'gas mask') ] },
      { key: 'wear', labelJa: '着け方', role: 'position', options: [
        pos('cb_mwear_on', '顔に着ける', 'worn over the face'), pos('cb_mwear_side', '頭の横に掛ける', 'worn on the side of the head'),
        pos('cb_mwear_up', '頭の上に上げる', 'pushed up onto the head') ] }
    ]
  },
  {
    id: 'cb_acc_eyewear', labelJa: '眼鏡・モノクル', group: 'cb_accg_head', head: 'glasses', plural: true, side: { mode: 'single', noun: 'eye' },
    color: { labelJa: 'フレームの色' }, color2: { labelJa: 'レンズの色', apply: 'lens' }, material: true, decorations: false,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_eye_glasses', '眼鏡', 'glasses'), cb('cb_eye_sunglasses', 'サングラス', 'sunglasses'), cb('cb_eye_monocle', 'モノクル', 'monocle'),
        cb('cb_eye_pince', '鼻眼鏡', 'pince-nez'), cb('cb_eye_goggles', 'ゴーグル', 'goggles'), cb('cb_eye_visor', 'バイザー', 'visor') ] },
      { key: 'shape', labelJa: 'フレームの形', role: 'mod', options: [
        mod('cb_frame_round', '丸', 'round'), mod('cb_frame_oval', '楕円', 'oval'), mod('cb_frame_square', '四角', 'square'),
        mod('cb_frame_cat', 'キャットアイ', 'cat-eye'), mod('cb_frame_half', 'ハーフリム', 'half-rim'), mod('cb_frame_rimless', 'ふちなし', 'rimless') ] },
      { key: 'wear', labelJa: '掛け方', role: 'position', options: [
        pos('cb_ewear_on', '目に掛ける', 'worn over the eyes'), pos('cb_ewear_head', '頭に上げる', 'pushed up on the head'),
        pos('cb_ewear_chain', 'チェーンで下げる', 'hanging from a chain') ] }
    ]
  },
  /* ---------- 首・胸元 ---------- */
  {
    id: 'cb_acc_necklace', labelJa: 'ネックレス・チョーカー', group: 'cb_accg_neck', head: 'necklace', color: METAL, color2: GEM_COLOR, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_neck_choker', 'チョーカー', 'choker'), cb('cb_neck_ribbon_choker', 'リボンのチョーカー', 'ribbon choker'), cb('cb_neck_pendant', 'ペンダント', 'pendant necklace'),
        cb('cb_neck_chain', 'チェーン', 'chain necklace'), cb('cb_neck_pearl', 'パールの連', 'pearl strand necklace'), cb('cb_neck_locket', 'ロケット', 'locket necklace'),
        cb('cb_neck_collar', '襟型ネックレス', 'collar necklace'), cb('cb_neck_bib', 'ビブネックレス', 'bib necklace'), cb('cb_neck_beads', 'ビーズの連', 'beaded necklace'),
        cb('cb_neck_cord', '紐のネックレス', 'cord necklace'), cb('cb_neck_torc', 'トルク（首環）', 'torc'), cb('cb_neck_layered', '重ね付けのチェーン', 'layered chain necklaces') ] },
      { key: 'length', labelJa: '長さ', role: 'mod', options: [
        mod('cb_nlen_short', '首に沿う', 'close-fitting'), mod('cb_nlen_collarbone', '鎖骨まで', 'collarbone-length'),
        mod('cb_nlen_chest', '胸元まで', 'chest-length'), mod('cb_nlen_long', '長い', 'long') ] },
      gemAxis
    ]
  },
  {
    id: 'cb_acc_tie', labelJa: 'ネクタイ・リボンタイ', group: 'cb_accg_neck', head: 'necktie', color: { labelJa: '色' }, material: true, pattern: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_tie_necktie', 'ネクタイ', 'necktie'), cb('cb_tie_skinny', '細いネクタイ', 'skinny tie'), cb('cb_tie_bow', '蝶ネクタイ', 'bow tie'),
        cb('cb_tie_ribbon', 'リボンタイ', 'ribbon tie'), cb('cb_tie_sailor', 'セーラースカーフ', 'sailor neckerchief tie'), cb('cb_tie_cravat', 'クラバット', 'cravat'),
        cb('cb_tie_ascot', 'アスコットタイ', 'ascot tie'), cb('cb_tie_jabot', 'ジャボ', 'lace jabot'), cb('cb_tie_bolo', 'ループタイ', 'bolo tie'),
        cb('cb_tie_string', '紐タイ', 'string tie') ] },
      { key: 'knot', labelJa: '結び方', role: 'mod', options: [
        mod('cb_knot_neat', 'きちんと', 'neatly knotted'), mod('cb_knot_loose', 'ゆるめて', 'loosened'), mod('cb_knot_untied', 'ほどいて', 'untied') ] }
    ]
  },
  {
    id: 'cb_acc_scarf', labelJa: 'スカーフ・ストール', group: 'cb_accg_neck', head: 'scarf', color: { labelJa: '色' }, material: true, pattern: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        ...ref('parts.cover_up', ['neck_scarf']),
        cb('cb_scarf_neckerchief', 'ネッカチーフ', 'neckerchief'), cb('cb_scarf_stole', 'ストール', 'stole'), cb('cb_scarf_shawl', 'ショール', 'shawl'),
        cb('cb_scarf_muffler', 'マフラー', 'knit muffler'), cb('cb_scarf_fur', 'ファーの襟巻き', 'fur stole'), cb('cb_scarf_bandana', 'バンダナ', 'bandana') ] },
      { key: 'wear', labelJa: '巻き方', role: 'position', options: [
        pos('cb_swear_neck', '首に巻く', 'wrapped around the neck'), pos('cb_swear_shoulder', '肩に掛ける', 'draped over the shoulders'),
        pos('cb_swear_side', '横で結ぶ', 'tied at the side of the neck'), pos('cb_swear_loose', 'ゆるく垂らす', 'hanging loosely') ] }
    ]
  },
  {
    id: 'cb_acc_brooch', labelJa: 'ブローチ・チャーム・房飾り', group: 'cb_accg_neck', head: 'brooch', color: METAL, color2: GEM_COLOR, material: true, decorations: true,
    attach: { en: 'pinned to the {where}', locations: true },
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_brooch_brooch', 'ブローチ', 'brooch'), cb('cb_brooch_cameo', 'カメオ', 'cameo brooch'), cb('cb_brooch_pin', 'ピンバッジ', 'pin badge'),
        cb('cb_brooch_corsage', 'コサージュ', 'corsage'), cb('cb_brooch_ribbon', 'リボンブローチ', 'ribbon brooch'), cb('cb_brooch_chain', '飾り鎖', 'lapel chain'),
        cb('cb_brooch_charm', 'チャーム', 'charm'), cb('cb_brooch_tassel', '房飾り', 'tassel ornament'), cb('cb_brooch_netsuke', '根付', 'netsuke charm'),
        cb('cb_brooch_cord', '組紐の飾り', 'braided cord ornament') ] },
      gemAxis
    ]
  },
  /* ---------- 手・腕 ---------- */
  {
    id: 'cb_acc_gloves', labelJa: '手袋・アームカバー', group: 'cb_accg_hand', head: 'gloves', plural: true, side: { mode: 'pair', noun: 'hand' },
    color: { labelJa: '色' }, material: false, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: ref('parts.handwear.type', ['hand_gloves', 'hand_gauntlets', 'hand_mittens', 'hand_arm_warmers', 'hand_arm_covers']) },
      { key: 'length', labelJa: '長さ', role: 'mod', options: ref('parts.handwear.length', ['wrist_length', 'forearm_length', 'elbow_length', 'opera_length'], {
        wrist_length: { mod: 'wrist-length' }, forearm_length: { mod: 'forearm-length' }, elbow_length: { mod: 'elbow-length' }, opera_length: { mod: 'opera-length' } }) },
      { key: 'fingertips', labelJa: '指先', role: 'mod', showWhen: { axis: 'type', in: ['hand_gloves', 'hand_gauntlets'] },
        options: ref('parts.handwear.fingertips', ['full_fingered', 'fingerless', 'open_finger'], {
          full_fingered: { mod: 'full-fingered' }, fingerless: { mod: 'fingerless' }, open_finger: { mod: 'open-finger' } }) },
      { key: 'material', labelJa: '素材', role: 'mod', options: ref('parts.handwear.material', ['lace_hand', 'leather_hand', 'satin_hand', 'sheer_hand', 'cotton_hand', 'knit_hand', 'metal_hand'], {
        lace_hand: { mod: 'lace' }, leather_hand: { mod: 'leather' }, satin_hand: { mod: 'satin' }, sheer_hand: { mod: 'sheer' },
        cotton_hand: { mod: 'cotton' }, knit_hand: { mod: 'knit' }, metal_hand: { mod: 'metal' } }) }
    ]
  },
  {
    id: 'cb_acc_ring', labelJa: '指輪', group: 'cb_accg_hand', head: 'ring', side: { mode: 'single', noun: 'hand' }, color: METAL, color2: GEM_COLOR, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '形状', role: 'noun', options: [
        cb('cb_ring_band', 'シンプルな輪', 'band ring'), cb('cb_ring_signet', '印台', 'signet ring'), cb('cb_ring_solitaire', '一粒石', 'solitaire ring'),
        cb('cb_ring_cocktail', '大ぶりの石', 'cocktail ring'), cb('cb_ring_stacked', '重ね付け', 'stacked rings'), cb('cb_ring_claw', '爪の指輪', 'claw ring'),
        cb('cb_ring_snake', '蛇の指輪', 'snake ring') ] },
      gemAxis,
      { key: 'finger', labelJa: '指', role: 'position', options: [
        pos('cb_finger_thumb', '親指', 'on the {side}thumb'), pos('cb_finger_index', '人差し指', 'on the {side}index finger'),
        pos('cb_finger_middle', '中指', 'on the {side}middle finger'), pos('cb_finger_ring', '薬指', 'on the {side}ring finger'),
        pos('cb_finger_little', '小指', 'on the {side}little finger') ] }
    ]
  },
  {
    id: 'cb_acc_bracelet', labelJa: '腕輪・アームレット', group: 'cb_accg_hand', head: 'bracelet', side: { mode: 'single', noun: 'wrist' }, color: METAL, color2: GEM_COLOR, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_brace_chain', 'チェーンブレスレット', 'chain bracelet'), cb('cb_brace_bangle', 'バングル', 'bangle'), cb('cb_brace_cuff', 'カフ', 'cuff bracelet'),
        cb('cb_brace_charm', 'チャームブレスレット', 'charm bracelet'), cb('cb_brace_beads', '数珠・ビーズ', 'beaded bracelet'), cb('cb_brace_cord', '組紐のブレスレット', 'braided cord bracelet'),
        cb('cb_brace_armlet', 'アームレット', 'armlet'), cb('cb_brace_wrist_ribbon', '手首のリボン', 'wrist ribbon') ] },
      gemAxis,
      { key: 'place', labelJa: '位置', role: 'position', options: [
        pos('cb_bpos_wrist', '手首', 'on the {side}wrist'), pos('cb_bpos_forearm', '前腕', 'on the {side}forearm'), pos('cb_bpos_upper', '二の腕', 'on the {side}upper arm') ] }
    ]
  },
  {
    id: 'cb_acc_watch', labelJa: '時計', group: 'cb_accg_hand', head: 'watch', side: { mode: 'single', noun: 'wrist' }, color: METAL, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_watch_wrist', '腕時計', 'wristwatch'), cb('cb_watch_pocket', '懐中時計', 'pocket watch'), cb('cb_watch_pendant', 'ペンダント時計', 'pendant watch') ] },
      { key: 'face', labelJa: '文字盤', role: 'mod', options: [mod('cb_face_round', '丸', 'round-faced'), mod('cb_face_square', '四角', 'square-faced')] },
      { key: 'place', labelJa: '着け方', role: 'position', options: [
        pos('cb_wpos_wrist', '手首', 'on the {side}wrist'), pos('cb_wpos_chain', '鎖で下げる', 'on a watch chain'),
        pos('cb_wpos_hand', '手に持つ', 'held in hand'), pos('cb_wpos_neck', '首から下げる', 'hanging from the neck') ] }
    ]
  },
  /* ---------- 腰・身体 ---------- */
  {
    id: 'cb_acc_belt', labelJa: 'ベルト', group: 'cb_accg_waist', head: 'belt', color: { labelJa: '色' }, material: true, decorations: true,
    attach: { en: 'over the {where}', locations: false },
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_belt_plain', 'ベルト', 'belt'), cb('cb_belt_corset', 'コルセットベルト', 'corset belt'), cb('cb_belt_obi', '帯風ベルト', 'obi-style belt'),
        cb('cb_belt_sash', 'サッシュベルト', 'sash belt'), cb('cb_belt_harness', 'ハーネスベルト', 'harness belt'), cb('cb_belt_pouch', 'ポーチ付きベルト', 'belt with pouches'),
        cb('cb_belt_sword', '剣帯', 'sword belt'), cb('cb_belt_cartridge', '弾帯', 'bandolier belt'),
        ...ref('parts.waist', ['chain_belt', 'utility_belt', 'double_belt']) ] },
      { key: 'width', labelJa: '幅', role: 'mod', options: ref('parts.waist', ['narrow_belt', 'wide_belt'], { narrow_belt: { mod: 'narrow' }, wide_belt: { mod: 'wide' } }) },
      { key: 'buckle', labelJa: 'バックル', role: 'suffix', options: [
        suf('cb_buckle_square', '四角', 'with a square buckle'), suf('cb_buckle_round', '丸', 'with a round buckle'),
        suf('cb_buckle_ornate', '装飾的', 'with an ornate buckle'), suf('cb_buckle_double', '二本ピン', 'with a double-prong buckle'),
        suf('cb_buckle_ring', 'リング', 'with a ring buckle'), suf('cb_buckle_none', 'なし（結ぶ）', 'tied without a buckle') ] },
      { key: 'wear', labelJa: '締める位置', role: 'position', options: [
        pos('cb_beltpos_waist', 'ウエスト', 'cinched at the waist'), pos('cb_beltpos_hip', '腰骨', 'slung low on the hips'),
        pos('cb_beltpos_high', '胸下', 'worn high under the bust') ] }
    ]
  },
  {
    id: 'cb_acc_body', labelJa: '身体装身具', group: 'cb_accg_waist', head: 'body chain', side: { mode: 'single', noun: 'side' }, color: METAL, color2: GEM_COLOR, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_body_anklet', 'アンクレット', 'anklet'), cb('cb_body_chain', 'ボディチェーン', 'body chain'), cb('cb_body_waist_chain', 'ウエストチェーン', 'waist chain'),
        cb('cb_body_thigh', '太もものチェーン', 'thigh chain'), cb('cb_body_harness', 'ハーネス', 'body harness'), cb('cb_body_toe_ring', '足指の指輪', 'toe ring'),
        cb('cb_body_hand_chain', 'ハンドチェーン', 'hand chain bracelet') ] },
      gemAxis,
      { key: 'place', labelJa: '位置', role: 'position', options: [
        pos('cb_bodypos_ankle', '足首', 'on the {side}ankle'), pos('cb_bodypos_thigh', '太もも', 'around the {side}thigh'),
        pos('cb_bodypos_waist', '腰', 'around the waist'), pos('cb_bodypos_torso', '胴', 'across the torso'),
        pos('cb_bodypos_hand', '手の甲', 'on the back of the {side}hand') ] }
    ]
  },
  /* ---------- 脚・足元 ---------- */
  {
    id: 'cb_acc_earrings', labelJa: '耳飾り', group: 'cb_accg_head', head: 'earrings', plural: true, side: { mode: 'pair', noun: 'ear' }, color: METAL, color2: GEM_COLOR, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_ear_stud', 'スタッド', 'stud earrings'), cb('cb_ear_hoop', 'フープ', 'hoop earrings'), cb('cb_ear_drop', 'しずく型', 'drop earrings'),
        cb('cb_ear_chandelier', 'シャンデリア', 'chandelier earrings'), cb('cb_ear_tassel', '房飾り', 'tassel earrings'), cb('cb_ear_long_chain', 'ロングチェーン', 'long chain earrings'),
        cb('cb_ear_cuff', 'イヤーカフ', 'ear cuffs'), cb('cb_ear_clip', 'クリップ', 'clip-on earrings') ] },
      { key: 'size', labelJa: '大きさ', role: 'mod', options: [mod('cb_ear_small', '小ぶり', 'small'), mod('cb_ear_large', '大ぶり', 'large')] },
      gemAxis
    ]
  },
  {
    id: 'cb_acc_shoes', labelJa: '靴', group: 'cb_accg_feet', head: 'shoes', plural: true, side: { mode: 'pair', noun: 'foot' }, color: { labelJa: '色' }, material: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_shoe_boots', 'ブーツ', 'boots'), cb('cb_shoe_ankle_boots', 'ショートブーツ', 'ankle boots'),
        ...ref('parts.footwear', ['knee_high_boots', 'lace_up_boots', 'fur_trimmed_boots', 'rain_boots', 'snow_boots', 'heeled_pumps']),
        cb('cb_shoe_loafers', 'ローファー', 'loafers'), cb('cb_shoe_oxfords', 'オックスフォード', 'oxford shoes'), cb('cb_shoe_mary_janes', 'ストラップシューズ', 'Mary Jane shoes'),
        cb('cb_shoe_sandals', 'サンダル', 'sandals'), cb('cb_shoe_gladiator', 'グラディエーター', 'gladiator sandals'), cb('cb_shoe_platform', '厚底靴', 'platform shoes'),
        cb('cb_shoe_slippers', 'ルームシューズ', 'slippers'), cb('cb_shoe_zori', '草履', 'zori sandals'), cb('cb_shoe_tabi', '足袋', 'tabi socks'),
        ...ref('parts.footwear', ['sneakers', 'ballet_slippers', 'geta', 'curled_toe_shoes']) ] },
      { key: 'shaft', labelJa: '丈', role: 'mod', options: [
        mod('cb_shaft_ankle', '足首', 'ankle-high'), mod('cb_shaft_calf', 'ふくらはぎ', 'mid-calf'), mod('cb_shaft_knee', '膝下', 'knee-high'), mod('cb_shaft_thigh', '太もも', 'thigh-high') ] },
      { key: 'heel', labelJa: 'ヒール', role: 'mod', options: [
        mod('cb_heel_flat', 'フラット', 'flat'), mod('cb_heel_low', '低い', 'low-heeled'), mod('cb_heel_block', '太い', 'block-heeled'),
        mod('cb_heel_high', '高い', 'high-heeled'), mod('cb_heel_stiletto', 'ピンヒール', 'stiletto-heeled'), mod('cb_heel_platform', '厚底', 'platform'),
        mod('cb_heel_wedge', 'ウェッジ', 'wedge-heeled') ] },
      { key: 'toe', labelJa: 'つま先', role: 'mod', options: [
        mod('cb_toe_round', '丸', 'round-toe'), mod('cb_toe_pointed', '尖った', 'pointed-toe'), mod('cb_toe_square', '四角', 'square-toe'), mod('cb_toe_open', '開いた', 'open-toe') ] },
      { key: 'fastening', labelJa: '開閉', role: 'mod', options: [
        mod('cb_fasten_lace', '紐', 'lace-up'), mod('cb_fasten_buckle', 'バックル', 'buckled'), mod('cb_fasten_strap', 'ストラップ', 'strapped'),
        mod('cb_fasten_zip', 'ファスナー', 'zip-up'), mod('cb_fasten_slip', 'スリッポン', 'slip-on') ] }
    ]
  },
  {
    id: 'cb_acc_legwear', labelJa: 'レッグウェア', group: 'cb_accg_feet', head: 'stockings', plural: true, side: { mode: 'pair', noun: 'leg' },
    color: { labelJa: '色' }, material: true, pattern: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        ...ref('parts.legwear', ['thigh_high_stockings', 'garter_stockings', 'sheer_tights', 'knee_socks', 'lace_socks']),
        cb('cb_leg_tights', 'タイツ', 'opaque tights'), cb('cb_leg_ankle_socks', 'くるぶし丈の靴下', 'ankle socks'), cb('cb_leg_crew_socks', '靴下', 'crew socks'),
        cb('cb_leg_over_knee', 'オーバーニー', 'over-the-knee socks'), cb('cb_leg_fishnet', '網タイツ', 'fishnet stockings'), cb('cb_leg_warmers', 'レッグウォーマー', 'leg warmers'),
        cb('cb_leg_garter_belt', 'ガーターベルト', 'garter belt'), cb('cb_leg_garter', '脚のガーター', 'leg garter') ] }
    ]
  },
  /* ---------- 持ち物 ---------- */
  {
    id: 'cb_acc_bag', labelJa: 'バッグ', group: 'cb_accg_carry', head: 'bag', color: { labelJa: '色' }, material: true, pattern: true, decorations: true,
    axes: [
      { key: 'type', labelJa: '種類', role: 'noun', options: [
        cb('cb_bag_hand', 'ハンドバッグ', 'handbag'), cb('cb_bag_shoulder', 'ショルダーバッグ', 'shoulder bag'), cb('cb_bag_crossbody', '斜め掛けバッグ', 'crossbody bag'),
        cb('cb_bag_clutch', 'クラッチ', 'clutch bag'), cb('cb_bag_tote', 'トート', 'tote bag'), cb('cb_bag_backpack', 'リュック', 'backpack'),
        cb('cb_bag_satchel', 'サッチェル', 'satchel'), cb('cb_bag_drawstring', '巾着', 'drawstring pouch'), cb('cb_bag_belt_pouch', 'ベルトポーチ', 'belt pouch'),
        cb('cb_bag_basket', 'かご', 'basket bag'), cb('cb_bag_trunk', 'トランク', 'small travel trunk'), cb('cb_bag_book', '本型のポーチ', 'book-shaped pouch') ] },
      { key: 'shape', labelJa: '形状', role: 'mod', options: [
        mod('cb_bagshape_box', '箱型', 'boxy'), mod('cb_bagshape_half', '半月', 'half-moon'), mod('cb_bagshape_round', '丸', 'round'),
        mod('cb_bagshape_soft', '柔らかい', 'slouchy'), mod('cb_bagshape_small', '小ぶり', 'small') ] },
      { key: 'carry', labelJa: '持ち方', role: 'position', options: [
        pos('cb_carry_hand', '手に持つ', 'held in hand'), pos('cb_carry_shoulder', '肩に掛ける', 'carried on the shoulder'),
        pos('cb_carry_cross', '斜めに掛ける', 'worn across the body'), pos('cb_carry_back', '背負う', 'worn on the back'),
        pos('cb_carry_hip', '腰に下げる', 'hanging at the hip'), pos('cb_carry_arm', '腕に掛ける', 'hooked over the arm') ] }
    ]
  }
];

/* 旧語彙のうち小物へ移さなかったもの */
export const accessoryNotPromoted = [
  { refs: ['parts.footwear/barefoot'], reasonJa: '靴ではなく着用状態（素足）。後続で「着こなし」と合わせて扱う' },
  { refs: ['parts.headwear/no_headwear'], reasonJa: '「なし」を表す値。小物を追加しないことで表す' },
  { refs: ['parts.waist/leather_belt'], reasonJa: '「ベルト」＋素材（革）で表す' }
];
