/**
 * Characters that show nothing. Marketing emails use hundreds of them to pad
 * the preview line in your inbox: zero-width spaces, soft hyphens, filler
 * characters. They cost tokens and carry no meaning.
 *
 * Left alone on purpose: U+200D (joins emoji such as family sequences),
 * U+FE00 to U+FE0F (emoji variants), and the left-to-right and right-to-left
 * marks. One known cost: U+200C also appears in Persian words, and this
 * removes it there too.
 */
/* eslint-disable no-misleading-character-class -- we list these combining
   marks on purpose: the goal is to delete them */
const INVISIBLE =
  /[\u00AD\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B\u200C\u2060-\u2064\u3164\uFEFF\uFFA0]/g;
/* eslint-enable no-misleading-character-class */
/** Tidies an email body: no padding characters, one space between words, short gaps between paragraphs. */
export function cleanBodyText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(INVISIBLE, '')
    .replace(/[^\S\n]+/g, ' ') // runs of spaces, tabs and non-breaking spaces
    .replace(/ ?\n ?/g, '\n') // no spaces at the ends of lines
    .replace(/\n{3,}/g, '\n\n') // at most one blank line in a row
    .trim();
}
