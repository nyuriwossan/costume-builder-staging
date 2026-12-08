/* 旧語彙の「修飾語形」。旧工房の英語は単独で並べる句（"mini length", "relaxed fit"）なので、
 * 衣服名の前に置く形（"mini", "relaxed"）を新規に定義する。キーは旧ID（値のIDは変えない）。
 * suffix は名詞の後ろに置く句。 */

export const lengthModifiers = {
  micro: { mod: 'micro' },
  mini: { mod: 'mini' },
  above_knee: { mod: 'above-knee' },
  knee: { mod: 'knee-length' },
  below_knee: { mod: 'below-knee' },
  midi: { mod: 'midi' },
  calf_length: { mod: 'calf-length' },
  ankle_length: { mod: 'ankle-length' },
  maxi: { mod: 'maxi' },
  floor: { mod: 'floor-length' },
  high_low: { mod: 'high-low' },
  train: { suffix: 'with a trailing hem' },
  long_train: { suffix: 'with a long train' },
  ultra_cropped: { mod: 'ultra-cropped' },
  cropped: { mod: 'cropped' },
  waist_length: { mod: 'waist-length' },
  hip_length: { mod: 'hip-length' },
  upper_thigh: { mod: 'upper-thigh-length' }
};

export const fitModifiers = {
  tailored: 'tailored',
  fitted: 'body-hugging',
  relaxed: 'relaxed',
  oversized: 'oversized',
  draped: 'draped',
  slim_fit: 'slim-fit',
  regular_fit: 'regular-fit',
  loose_fit: 'loose',
  boxy: 'boxy',
  cocoon_fit: 'cocoon',
  tapered_fit: 'tapered',
  structured_fit: 'structured',
  soft_unstructured_fit: 'soft unstructured',
  compression_fit: 'compression',
  contoured_fit: 'contoured'
};

/* 素材の修飾語形。書かれていないものは shortPrompt から " fabric" を除いた形。
 * suffix:true の素材（装飾的な素材・金属）は名詞の前に置かず "made of …" で後ろに付ける。 */
export const materialForms = {
  metallic_thread: { suffix: true },
  crystal_details: { suffix: true },
  plate_armor: { suffix: true },
  chainmail: { suffix: true },
  scale_armor: { suffix: true },
  polished_metal: { suffix: true },
  translucent_film: { suffix: true }
};
