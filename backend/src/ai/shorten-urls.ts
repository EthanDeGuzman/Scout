const URL_PATTERN = /https?:\/\/[^\s<>)\]"']+/g;

/** Links this long or shorter are kept whole: they usually mean something. */
const MAX_KEPT_LENGTH = 80;

/**
 * Cuts long links down to their site, so "https://click.example.com/ls/aB3..."
 * becomes "https://click.example.com/…". Marketing emails are mostly tracking
 * links of 400+ characters that the model has to read and learn nothing from.
 * The domain stays, because it often matters. For the AI input only: the stored
 * email keeps its full links.
 */
export function shortenUrls(text: string): string {
  return text.replace(URL_PATTERN, (url) => {
    if (url.length <= MAX_KEPT_LENGTH) return url;
    const slash = url.indexOf('/', url.indexOf('//') + 2);
    return slash === -1 ? url : `${url.slice(0, slash)}/…`;
  });
}
