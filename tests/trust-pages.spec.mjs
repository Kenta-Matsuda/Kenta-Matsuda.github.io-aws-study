import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test.describe('trust and privacy pages', () => {
  for (const pagePath of ['trust/index.html', 'privacy/index.html', 'en/trust/index.html', 'en/privacy/index.html']) {
    test(`${pagePath} is complete and crawlable`, () => {
      const file = path.join(ROOT, pagePath);
      expect(fs.existsSync(file), `${pagePath} exists`).toBe(true);
      const html = fs.readFileSync(file, 'utf8');
      expect(html).toContain('<meta name="description"');
      expect(html).toContain('rel="canonical"');
      expect(html).toContain('application/ld+json');
      expect(html).not.toContain('TODO');
      expect(html).not.toContain('placeholder');
    });
  }

  test('trust pages explain sources, AI limits and corrections', () => {
    const ja = fs.readFileSync(path.join(ROOT, 'trust', 'index.html'), 'utf8');
    expect(ja).toContain('非公式');
    expect(ja).toContain('AI');
    expect(ja).toContain('最終確認');
    expect(ja).toContain('issues/new');
    expect(ja).toContain('SAP-C03');
    expect(ja).toContain('DVA-C03');
  });

  test('privacy pages disclose local storage, GA4 and API keys', () => {
    const ja = fs.readFileSync(path.join(ROOT, 'privacy', 'index.html'), 'utf8');
    expect(ja).toContain('localStorage');
    expect(ja).toContain('Google Analytics');
    expect(ja).toContain('API');
    expect(ja).toContain('G-HGYPRYH7Q1');
  });

  test('home page links to trust and privacy', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('href="trust/"');
    expect(html).toContain('href="privacy/"');
  });

  test('pages are usable on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/trust/');
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});