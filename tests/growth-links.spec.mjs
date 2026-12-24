import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildGrowthLink, buildGrowthPlan, parseGrowthArgs, formatGrowthPlan } from '../scripts/growth-links.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test.describe('growth distribution tooling', () => {
  test('builds channel-specific links with consistent UTM values', () => {
    const url = new URL(buildGrowthLink({
      channel: 'qiita', campaign: 'saa-c03-roadmap-2026-12', content: 'article-a', path: '/exams/saa-c03/',
    }));
    expect(url.pathname).toBe('/Kenta-Matsuda.github.io-aws-study/exams/saa-c03/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      utm_source: 'qiita',
      utm_medium: 'referral',
      utm_campaign: 'saa-c03-roadmap-2026-12',
      utm_content: 'article-a',
    });
  });

  test('creates a plan for every owned channel and formats it as markdown', () => {
    const rows = buildGrowthPlan({ campaign: 'launch', content: 'article-a', path: '/' });
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.every((row) => row.url.includes('utm_source='))).toBe(true);
    const markdown = formatGrowthPlan(rows);
    expect(markdown).toContain('| Channel | Medium | Language | Cadence | URL |');
    expect(markdown).toContain('qiita');
    expect(markdown).toContain('devto');
  });

  test('parses CLI arguments without accepting unknown options silently', () => {
    expect(parseGrowthArgs(['--channel', 'x', '--campaign', 'launch', '--content', 'post-a', '--path', '/'])).toMatchObject({
      channel: 'x', campaign: 'launch', content: 'post-a', path: '/',
    });
    expect(() => parseGrowthArgs(['--unknown', 'value'])).toThrow('Unknown option');
  });

  test('CLI emits a usable URL', () => {
    const output = execFileSync(process.execPath, [
      path.join(ROOT, 'scripts', 'growth-links.mjs'),
      '--channel', 'devto', '--campaign', 'global-launch', '--content', 'article-a', '--path', '/en/exams/clf-c02/',
    ], { cwd: ROOT, encoding: 'utf8' });
    expect(output.trim()).toContain('utm_source=devto');
    expect(output.trim()).toContain('/en/exams/clf-c02/');
  });

  test('playbook contains the measured baseline and operating cadence', () => {
    const playbook = fs.readFileSync(path.join(ROOT, 'docs', 'growth', 'distribution-playbook.md'), 'utf8');
    expect(playbook).toContain('4,590');
    expect(playbook).toContain('3,783');
    expect(playbook).toContain('Organic Search');
    expect(playbook).toContain('utm_campaign');
    expect(playbook).toContain('オーナー');
    expect(playbook).toContain('月次');
  });
});