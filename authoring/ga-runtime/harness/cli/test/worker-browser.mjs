import { after } from 'node:test';
import { openBrowser } from '../lib/runtime.mjs';

// Each test file is a Node test worker. Callers own their fresh contexts or pages.
export function workerBrowser(launch = openBrowser) {
  let opening;
  after(async () => {
    const browser = await opening?.catch(() => undefined);
    await browser?.close();
  });
  return () => opening ??= launch();
}
