// Called by the reviewer host inside the same session that will play the game.
import { writeFile } from 'node:fs/promises';
import { openBrowser } from './runtime.mjs';

const [url, receipt, id] = process.argv.slice(2);
if (!url || !receipt || !id) throw new Error('Usage: session-browser.mjs <entry-url> <receipt-path> <session-id>');
const browser = await openBrowser();
try {
  const page = await browser.newPage();
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
  if (response?.status() !== 200) throw new Error(`Browser could not reach the review entry (HTTP ${response?.status() ?? 0})`);
  await page.locator('body').waitFor({ state: 'attached', timeout: 10000 });
  await page.screenshot({ timeout: 10000 });
  if (page.url() !== url) throw new Error(`Browser reached a different URL: ${page.url()}`);
  await writeFile(receipt, JSON.stringify({ id, url, httpStatus: response.status() }), { flag: 'wx' });
} finally {
  await browser.close();
}
