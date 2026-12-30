/**
 * Titles (js/milestones.js) are given for cumulative XP. The scale got longer and harder in
 * 2026-12; a title earned on the old one stays.
 */
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { MILESTONES, getMilestoneStatus, getNewlyUnlockedMilestones, legacyTitleId } from '../js/milestones.js';

const locale = (code) => JSON.parse(readFileSync(new URL(`../js/locales/${code}.json`, import.meta.url), 'utf8'));
const ja = locale('ja');
const en = locale('en');

test.describe('titles', () => {
  test('there are 20 in rising order, each named in both languages', () => {
    expect(MILESTONES).toHaveLength(20);
    expect(new Set(MILESTONES.map((m) => m.id)).size).toBe(20);
    MILESTONES.forEach((m, i) => {
      if (i) expect(m.xp, m.id).toBeGreaterThan(MILESTONES[i - 1].xp);
      expect(ja.milestones[m.id], m.id).toBe(m.title);
      expect(en.milestones[m.id], m.id).toBeTruthy();
    });
  });

  test('the title follows the cumulative XP', () => {
    expect(getMilestoneStatus(0).current.id).toBe('beginner');
    expect(getMilestoneStatus(11999).current.id).toBe('artisan');
    expect(getMilestoneStatus(12000).current.id).toBe('specialist');
    expect(getMilestoneStatus(160000).current.id).toBe('sage');
    const top = getMilestoneStatus(300000);
    expect([top.current.id, top.next, top.progress01]).toEqual(['beyond', null, 1]);
  });

  test('a title earned on the old scale stays until the XP passes the next one', () => {
    expect(legacyTitleId(1240)).toBe('specialist');
    expect(legacyTitleId(0)).toBe('');
    const kept = getMilestoneStatus(1240, 'specialist');
    expect([kept.current.id, kept.next.id, kept.remainingXp]).toEqual(['specialist', 'navigator', 18000 - 1240]);
    expect(kept.progress01).toBeCloseTo(1240 / 18000);
    // Lower titles are not announced again on the way.
    expect(getNewlyUnlockedMilestones(1240, 6000, 'specialist')).toEqual([]);
    expect(getNewlyUnlockedMilestones(17990, 18010, 'specialist').map((m) => m.id)).toEqual(['navigator']);
  });
});

test('the dashboard keeps a title from before the change', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('asn_locale', 'ja');
    localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: 'test' }, xp: { total: 1240 } }));
  });
  await page.goto('/#saa');
  await expect(page.locator('#xpTitleBadge')).toHaveText('AWSスペシャリスト');
  await expect(page.locator('#xpNextTitle')).toHaveText('合格ナビゲーター');
  await expect(page.locator('#xpRemaining')).toHaveText('16,760 XP');
  await expect(page.locator('#xpTotal')).toHaveText('1,240');
});
