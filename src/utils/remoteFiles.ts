/** Download the fileURL="…" files of a worksheet before it is evaluated (the Worker has no network). */
import { FILE_URL_PATTERN } from '../engine/topics/table';
import { REMOTE_ERROR } from '../engine/evaluate';

const LIMIT = 5_000_000;

export async function downloadRemoteFiles(source: string, cache: Map<string, string>): Promise<Record<string, string>> {
  const live = source.split('\n').filter((line) => !/^\s*(\/\/|#)/.test(line)).join('\n');
  const urls = [...new Set([...live.matchAll(FILE_URL_PATTERN)].map((m) => m[2]))].slice(0, 8);
  const out: Record<string, string> = {};
  await Promise.all(urls.map(async (url) => {
    let text = cache.get(url);
    if (text === undefined) {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), 15000);
      try {
        const response = await fetch(url, { credentials: 'omit', signal: abort.signal });
        if (!response.ok) throw new Error(`the server answered ${response.status}`);
        text = await response.text();
        if (text.length > LIMIT) throw new Error('the file is larger than 5 MB');
        cache.set(url, text);
      } catch (error) {
        text = `${REMOTE_ERROR}Could not download ${url}: ${(error as Error).message}. The server must allow cross-origin requests (CORS), and the Android app can only open https:// links.`;
      } finally {
        clearTimeout(timer);
      }
    }
    out[url] = text;
  }));
  return out;
}
