// Plays the fixture for 4 seconds of real time.
export default async function (page) { await page.mouse.click(240, 150); await page.waitForTimeout(4200); }
