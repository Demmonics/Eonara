/** Linguistic units only. UTF-16 offsets refer to the unchanged source string.
 * No timing is inferred here. Intl preserves combining/ZWJ clusters and uses
 * dictionary segmentation for scripts without spaces.
 */
export interface LinguisticUnit { text: string; from: number; to: number }
const words = new Intl.Segmenter(undefined, { granularity: 'word' })
const clusters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

export function segmentWords(text: string): LinguisticUnit[] {
  const out: LinguisticUnit[] = []
  let pending = ''
  let pendingFrom = 0
  for (const { segment, index, isWordLike } of words.segment(text)) {
    if (/^\s+$/u.test(segment)) continue
    const pictograph = /\p{Extended_Pictographic}/u.test(segment)
    if (isWordLike || pictograph) {
      out.push({ text: pending ? text.slice(pendingFrom, index + segment.length) : segment,
        from: pending ? pendingFrom : index, to: index + segment.length })
      pending = ''
    } else if (out.length) {
      const previous = out.at(-1)!
      previous.to = index + segment.length
      previous.text = text.slice(previous.from, previous.to)
    } else {
      if (!pending) pendingFrom = index
      pending += segment
    }
  }
  if (pending) out.push({ text: pending, from: pendingFrom, to: text.length })
  return out.length ? out : text.trim() ? [{ text, from: 0, to: text.length }] : []
}

export function graphemeCount(text: string): number {
  return Array.from(clusters.segment(text)).length
}

/** Bounded, inexpensive pronunciation proxy, not an audio alignment claim.
 * Latin vowel groups help romanized Hindi as well as English; other scripts
 * use grapheme mass. Punctuation gets a small phrase-breath allowance.
 */
export function wordWeight(text: string): number {
  const n = graphemeCount(text.replace(/[\p{P}\s]/gu, ''))
  const vowels = text.match(/[aeiouyāīūṛâêîôû]+/giu)?.length
  const syllables = vowels || Math.max(1, n * .42)
  const punctuation = /[.!?।。！？]$/u.test(text) ? .9 : /[,;:،，]$/u.test(text) ? .55 : 0
  return Math.min(5, Math.max(1, .55 * syllables + .18 * n + punctuation))
}
