// Freezes the scene; only a 4 × 4 px dot keeps blinking.
export default async function (page) { await page.evaluate(() => window.stopMoving()); await page.waitForTimeout(4300); }
