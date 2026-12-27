import { expect, test } from '@playwright/test';
import { openLab, VERDICT_WAIT, watchErrors } from './helpers';

/** What happens to a run when the user does not stay to watch it. */

test('a run goes on while another page is open, and its result is right and kept', async ({ page }) => {
  const errors = watchErrors(page);
  await openLab(page, 'en');
  await page.getByTestId('test-input').fill('Add two items, open the cart and check the total is 105 SAR');
  await page.getByTestId('run-button').click();
  await expect(page.getByTestId('lang-switch')).toBeDisabled();
  await page.getByTestId('nav-home').click();
  await expect(page.getByTestId('verdict')).toBeHidden();
  await expect(page.getByTestId('lang-switch')).toBeEnabled(VERDICT_WAIT);
  // Nothing of the Lab can be reached or seen from here.
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('#lab button, #lab textarea, #lab iframe')].some((one) => one.checkVisibility({ visibilityProperty: true })))).toBe(false);
  await page.getByTestId('nav-lab').click();
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed');
  expect(errors).toEqual([]);
});

test('closing the page during a run is asked about first, and not when nothing runs', async ({ page }) => {
  await openLab(page, 'en');
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.type());
    void dialog.accept();
  });
  await page.getByTestId('test-input').fill('Add two items, open the cart and check the total is 105 SAR');
  await page.reload();
  expect(asked).toEqual([]);
  await page.getByTestId('test-input').fill('Add two items, open the cart and check the total is 105 SAR');
  await page.getByTestId('run-button').click();
  await expect(page.getByTestId('lang-switch')).toBeDisabled();
  await page.reload();
  expect(asked).toEqual(['beforeunload']);
  // The page works as before, and nothing claims a result for the run that was cut off.
  await expect(page.getByTestId('verdict')).toHaveCount(0);
  await page.getByTestId('test-input').fill('Add two items, open the cart and check the total is 105 SAR');
  await page.getByTestId('run-button').click();
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-result', 'passed', VERDICT_WAIT);
});
