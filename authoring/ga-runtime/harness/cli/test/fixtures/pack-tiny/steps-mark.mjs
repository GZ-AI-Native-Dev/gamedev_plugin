// Marks the clip start one second in, then plays on.
export default async function (page, { mark }) { await page.waitForTimeout(1000); mark(); await page.waitForTimeout(3000); }
