import { test, expect } from '@playwright/test';

async function startDraft(page) {
  if (process.env.API_PORT) await page.route('**/assets/config.js', route => route.fulfill({
    contentType: 'text/javascript', body: `export const API_BASE = 'http://127.0.0.1:${Number(process.env.API_PORT)}/yehry3';`,
  }));
  await page.goto('/distonyc/');
  await page.getByLabel('Password', { exact: true }).fill('wishbone');
  await page.getByRole('button', { name: 'Let’s make something' }).click();
  await page.getByLabel('Your prompt').fill('A warm railway song about a lantern in the window');
  await page.getByRole('button', { name: 'Find the direction' }).click();
}

test('V9 epoch is defaulted, retained, scoped to V9 and confirmed publicly', async ({ page }) => {
  await startDraft(page);
  const voice = page.getByLabel('Tony voice model', { exact: true });
  await expect(voice).toHaveValue('v9.1');
  await expect(page.locator('#voice-epoch-field')).toBeHidden();
  await voice.selectOption('v9');
  const epoch = page.getByLabel('V9 training epoch');
  await expect(epoch).toHaveValue('300');
  await expect(epoch.locator('option')).toHaveCount(7);
  await expect(epoch.locator('option')).toHaveText(['10 · Earliest saved checkpoint', '50 · Early training', '100 · Earlier checkpoint', '150 · Mid-training', '200 · Later checkpoint', '250 · Near-final checkpoint', '300 · Final V9 checkpoint']);
  await expect(page.locator('#voice-epoch-help')).toContainText('An epoch is one pass through the training recordings.');
  await epoch.selectOption('10');
  await page.reload();
  await expect(voice).toHaveValue('v9');
  await expect(epoch).toHaveValue('10');
  // A draft made before the shorter menu keeps its existing checkpoint.
  await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(key => key.startsWith('yehry3:voice-epoch-draft:'));
    sessionStorage.setItem(key, '110');
  });
  await page.reload();
  await expect(epoch).toHaveValue('110');
  await expect(epoch.locator('option:checked')).toHaveText('110 · Saved checkpoint');
  await epoch.selectOption('10');
  await page.reload();
  await expect(epoch.locator('option')).toHaveCount(7);
  await voice.selectOption('v9.1');
  await page.reload();
  await expect(voice).toHaveValue('v9.1');
  await expect(epoch).toBeHidden();
  await expect(epoch).toBeDisabled();
  await voice.selectOption('v7');
  await expect(epoch).toBeHidden();
  await expect(epoch).toBeDisabled();
  await voice.selectOption('v9');
  await expect(epoch).toHaveValue('10');
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(epoch).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Review the request' }).click();
  await expect(page.locator('main')).toContainText('epoch 10');
  await page.reload();
  await expect(page.locator('main')).toContainText('epoch 10');
  await page.getByRole('button', { name: 'Fine-tune it' }).click();
  await expect(epoch).toHaveValue('10');
  await page.getByRole('button', { name: 'Review the request' }).click();
  await page.getByRole('button', { name: 'Send to the queue' }).click();
  await expect(page.getByText('Your idea is on the list.')).toBeVisible();
  await page.goto('/queue/');
  await expect(page.locator('.voice-model-badge[title="Tony’s voice: V9 · epoch 10"]')).toHaveCount(1);
});

test('V9.1 replaces the old browser choice and submits no checkpoint or range', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await startDraft(page);
  const voice = page.locator('#voice-model');
  await expect(voice).toHaveValue('v9.1');
  await expect(voice.locator('option:checked')).toHaveText('Tony V9.1 · expressive');
  await expect(page.locator('.voice-model-note')).toContainText('Easy laugh');
  await voice.selectOption('v9');
  await page.evaluate(() => {
    const key = Object.keys(sessionStorage).find(key => key.startsWith('yehry3:voice-epoch-draft:'));
    sessionStorage.setItem(key, '9.1');
    sessionStorage.setItem(key.replace('epoch-draft', 'epoch-range-draft'),
      JSON.stringify({ enabled: true, start: 20, end: 200 }));
    localStorage.setItem('yehry3:voice-epoch-v1', '9.1');
  });
  await page.reload();
  await expect(voice).toHaveValue('v9.1');
  await expect(page.locator('#voice-epoch-field')).toBeHidden();
  await expect(page.locator('#epoch-range-enabled')).toBeDisabled();
  await voice.selectOption('v9');
  await expect(page.locator('#epoch-range-enabled')).toBeChecked();
  await expect(page.locator('#voice-epoch')).toHaveValue('300');
  await page.reload();
  await expect(voice).toHaveValue('v9');
  await voice.selectOption('v9.1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const submitted = page.waitForRequest(request => request.method() === 'PATCH' && request.url().includes('/prompts/'));
  await page.getByRole('button', { name: 'Review the request' }).click();
  const body = (await submitted).postDataJSON();
  expect(body.voiceModel).toBe('v9.1');
  expect(body).not.toHaveProperty('voiceEpoch');
  expect(body).not.toHaveProperty('voiceEpochRange');
  await expect(page.locator('main')).toContainText('Tony V9.1 · expressive');
  await page.reload();
  await expect(page.locator('main')).toContainText('Tony V9.1 · expressive');
  await page.getByRole('button', { name: 'Send to the queue' }).click();
  await expect(page.getByText('Your idea is on the list.')).toBeVisible();
  await page.goto('/queue/');
  await expect(page.locator('.voice-model-badge[title="Tony’s voice: V9.1"]')).toHaveCount(1);
});
