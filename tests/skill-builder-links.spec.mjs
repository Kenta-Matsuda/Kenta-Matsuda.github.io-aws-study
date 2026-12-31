import { readFileSync, readdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';

/**
 * AWS Skill Builder links in the exam data.
 *
 * Skill Builder answers 200 for every path, so a dead link can't be found by
 * its status. This spec rejects the two shapes that were seen to be dead in a
 * browser: a search for an old course slug ("0 results") and the old
 * /exam-prep/<name> path ("Page not found" for SOA-C03). It also makes sure
 * that a practice question set points at the edition of its own exam.
 */

const DATA_DIR = new URL('../js/data/', import.meta.url);
const EXAM_FILES = readdirSync(DATA_DIR).filter((name) => /^[a-z]{3}-c\d{2}\.js$/.test(name));

/** @returns {Array<{ exam: string, url: string }>} every Skill Builder URL, with the exam that lists it */
function skillBuilderUrls() {
  return EXAM_FILES.flatMap((name) => {
    const source = readFileSync(new URL(name, DATA_DIR), 'utf8');
    return [...source.matchAll(/https:\/\/(?:explore\.)?skillbuilder\.aws\/[^'"\s]*/g)].map((m) => ({
      exam: name.replace('.js', ''),
      url: m[0],
    }));
  });
}

test('exam data has no Skill Builder link of a kind known to be dead', () => {
  const urls = skillBuilderUrls();
  expect(EXAM_FILES.length).toBeGreaterThan(10);
  expect(urls.length).toBeGreaterThan(20);
  const dead = urls.filter(
    ({ url }) =>
      url.includes('//explore.skillbuilder.aws/') ||
      url.startsWith('https://skillbuilder.aws/exam-prep/') ||
      /searchText=[^&]*(practice-question-set|exam-prep)/.test(url),
  );
  expect(dead).toEqual([]);
});

test('exam prep pages and practice question sets are the ones of the exam that lists them', () => {
  const wrong = skillBuilderUrls().filter(({ exam, url }) => {
    if (url.includes('/category/exam-prep/')) return !url.endsWith(`-${exam.toUpperCase()}`);
    if (url.includes('official-practice-question-set')) return !url.includes(`-${exam.replace('-', '')}--`);
    return false;
  });
  expect(wrong).toEqual([]);
});
