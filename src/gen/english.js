/* 英語の小道具。
 * 由来：nyuriwossan/outfit-prompt-workshop@068b1892 generator.js の純粋関数
 * （words / article / withArticle / joinAnd / containsWords / singularizeLastWord / pluralizeLastWord /
 *  withArticleIfCountable / tidy）を、依存を外してESモジュールへ移植。挙動は同じ。
 * 新規：startsWithDeterminer, capitalize。 */

export function words(s) {
  return String(s || '').toLowerCase().replace(/crewneck/g, 'crew neck').replace(/[^a-z0-9\s-]/g, '').split(/[\s-]+/).filter(Boolean);
}

/* a / an。母音字ではなく音で決める必要があるものだけ例外表に置く（旧工房と同じ表） */
const AN_EXCEPTIONS = ['hour', 'honest', 'heir'];
const A_EXCEPTIONS = ['one', 'uniform', 'unique', 'european', 'university', 'used'];
export function article(phrase) {
  const first = words(phrase)[0];
  if (!first) return 'a';
  if (A_EXCEPTIONS.includes(first)) return 'a';
  if (AN_EXCEPTIONS.includes(first)) return 'an';
  return /^[aeiou]/.test(first) ? 'an' : 'a';
}
export const withArticle = (p) => (p ? article(p) + ' ' + p : '');

export function joinAnd(list) {
  const l = list.filter(Boolean);
  if (l.length <= 1) return l[0] || '';
  if (l.length === 2) return l[0] + ' and ' + l[1];
  return l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
}

export function containsWords(hay, needle) {
  if (!needle.length || needle.length > hay.length) return false;
  for (let i = 0; i + needle.length <= hay.length; i++) {
    let hit = true;
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) { hit = false; break; }
    if (hit) return true;
  }
  return false;
}

export function singularizeLastWord(phrase) {
  return phrase.replace(/([A-Za-z-]+)$/, (w) => {
    if (/ies$/i.test(w)) return w.replace(/ies$/i, 'y');
    if (/(ches|shes|xes|zes|sses)$/i.test(w)) return w.slice(0, -2);
    if (/s$/i.test(w) && !/ss$/i.test(w)) return w.slice(0, -1);
    return w;
  });
}
export function pluralizeLastWord(phrase) {
  return phrase.replace(/([A-Za-z-]+)$/, (w) => {
    if (/s$/i.test(w) && !/ss$/i.test(w)) return w;
    if (/[^aeiou]y$/i.test(w)) return w.replace(/y$/i, 'ies');
    if (/(ch|sh|x|z|ss)$/i.test(w)) return w + 'es';
    return w + 's';
  });
}

/* 冠詞・否定・所有で始まる句には冠詞を足さない */
export const startsWithDeterminer = (p) => /^(a|an|the|no|one|two|three|four|five|numerous|several)\s/i.test(p);

/* 複数形の名詞句（sleeves / gloves / feet …）には冠詞を付けない。旧工房の判定を移植し、
 * 前置詞句の手前の語を名詞の末尾とみなす。 */
export function withArticleIfCountable(p) {
  if (!p || startsWithDeterminer(p)) return p;
  const head = p.split(/ (?:on|inside|with|at|around|along|in|made|decorated|set|edging|across|running|scattered|clustered|centered|covering)\b/)[0].split(' ').pop();
  return /(s|feet)$/.test(head) ? p : withArticle(p);
}

/* 句読点の正規化（旧工房と同じ規則） */
export function tidy(s) {
  return s
    .replace(/\s+([,.])/g, '$1')
    .replace(/[.,](?:\s*[.,])+/g, (m) => (m.includes('.') ? '.' : ','))
    .replace(/([,.])(?=\S)/g, '$1 ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
export const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
