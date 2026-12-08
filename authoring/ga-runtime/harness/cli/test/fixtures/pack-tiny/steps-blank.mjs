export default async function (page) { await page.waitForTimeout(1000); await page.evaluate(() => window.blank()); await page.waitForTimeout(3300); }
