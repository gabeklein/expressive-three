import { area, expect, green, red, test } from '../../../e2e';

test('will draw every block in one call, and paint the one selected', async ({ page, open }) => {
  await open('scene/crowd');

  const stage = page.locator('canvas.stage');

  await expect(page.locator('.blocks')).toHaveText('250 blocks');
  await expect.poll(() => area(stage, green)).toBeGreaterThan(500);

  const before = await area(stage, green);

  await page.getByRole('button', { name: 'Add 250' }).click();

  await expect(page.locator('.blocks')).toHaveText('500 blocks');
  await expect(page.locator('.calls')).toHaveText('1 draw call');
  await expect.poll(() => area(stage, green)).toBeGreaterThan(before * 1.3);

  expect(await area(stage, red)).toBe(0);

  const { width, height } = (await stage.boundingBox())!;

  await stage.click({ position: { x: width / 2 + 12, y: height / 2 } });
  await expect.poll(() => area(stage, red)).toBeGreaterThan(20);
});
