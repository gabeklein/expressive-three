import { area, drawn, expect, test, type Pixel } from '../../../e2e';

const linen = ([r, g, b]: Pixel) => r > 180 && g > 170 && b > 150;
const rust = ([r, g, b]: Pixel) => r > 120 && g < 100 && b < 80;

test('will finish a clicked piece, keep it across models, and price it', async ({ page, open }) => {
  await open('recipes/configurator');

  const stage = page.locator('canvas.stage');
  const chosen = page.locator('.chosen');
  const price = page.locator('.price');
  const press = (name: string) => page.getByRole('button', { name }).click();
  const painted = () => area(stage, rust);

  await drawn(stage, linen, 0.53, 0.3);
  await expect(chosen).toHaveText('Seat');
  await expect(price).toHaveText('$480');

  const box = (await stage.boundingBox())!;

  await stage.click({ position: { x: box.width * 0.53, y: box.height * 0.3 } });
  await expect(chosen).toHaveText('Back');
  expect(await painted()).toBeLessThan(200);

  await press('Rust');
  await expect(price).toHaveText('$520');
  await expect.poll(painted).toBeGreaterThan(3000);

  const before = await painted();

  await press('Sofa');
  await expect(price).toHaveText('$1190');
  await expect.poll(painted, { timeout: 10_000 }).toBeGreaterThan(before * 1.4);

  const armed = await area(stage, linen);

  await press('Remove arms');
  await expect.poll(() => area(stage, linen)).toBeLessThan(armed * 0.8);
});
