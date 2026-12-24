import { test, expect } from '@playwright/test';
import {
  assignTaskTargets,
  assignAnswerLetters,
  buildAnswerPositionHint,
  buildGeneralQuizUserPrompt,
  rankTaskResources,
  selectTaskResources,
  selectResourcesForUnit,
  buildResourceGroundingHint,
  appendMissingResourceRefs,
} from '../js/quiz.js';
import { SAA_C03 as exam } from '../js/data/saa-c03.js';

// Pure-logic spec for the deterministic exam blueprint (issue #225, Step A):
// task-level question allocation and balanced correct-answer positions.

// Deterministic PRNG so allocations are reproducible.
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const countBy = (arr, key) => arr.reduce((m, x) => m.set(key(x), (m.get(key(x)) || 0) + 1), new Map());

test.describe('assignTaskTargets (#225)', () => {
  test('keeps domain weights and spreads each domain evenly across its tasks', () => {
    const targets = assignTaskTargets(exam.domains, 65, seeded(7));
    expect(targets).toHaveLength(65);

    // Domain totals follow the weights (30/26/24/20 of 65 → 19/17/16/13 by largest remainder).
    const perDomain = countBy(targets, (x) => x.domain.id);
    expect([...perDomain.values()].reduce((a, b) => a + b, 0)).toBe(65);
    for (const d of exam.domains) {
      const n = perDomain.get(d.id);
      expect(Math.abs(n - (65 * d.weight) / 100)).toBeLessThan(1);

      // Within a domain, task counts differ by at most 1 and every task is used
      // when the domain has at least as many slots as tasks.
      const perTask = countBy(targets.filter((x) => x.domain === d), (x) => x.task.id);
      const counts = [...perTask.values()];
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      if (n >= d.tasks.length) expect(perTask.size).toBe(d.tasks.length);
      for (const id of perTask.keys()) expect(d.tasks.map((t) => t.id)).toContain(id);
    }
  });

  test('domains without tasks yield task=null; empty domains yield nulls', () => {
    const targets = assignTaskTargets([{ id: 1, weight: 1 }], 3, seeded(1));
    expect(targets.map((x) => x.task)).toEqual([null, null, null]);
    expect(assignTaskTargets([], 2)).toEqual([null, null]);
  });
});

test.describe('assignAnswerLetters (#225)', () => {
  test('balances A-D (counts differ by at most 1)', () => {
    for (const n of [1, 4, 10, 65, 75]) {
      const letters = assignAnswerLetters(n, seeded(n));
      expect(letters).toHaveLength(n);
      const counts = ['A', 'B', 'C', 'D'].map((l) => letters.filter((x) => x === l).length);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    }
  });

  test('a single question can land on any letter', () => {
    const seen = new Set();
    for (let s = 1; s <= 50; s++) seen.add(assignAnswerLetters(1, seeded(s))[0]);
    expect([...seen].sort()).toEqual(['A', 'B', 'C', 'D']);
  });
});

test.describe('prompt building (#225)', () => {
  test('answer-position hint names the letter; invalid letters add nothing', () => {
    expect(buildAnswerPositionHint('C')).toContain('"correct": "C"');
    expect(buildAnswerPositionHint('E')).toBe('');
    expect(buildAnswerPositionHint(undefined)).toBe('');
  });

  test('general prompt names the assigned task and includes its task statement', () => {
    const domain = exam.domains[0];
    const task = domain.tasks[0];
    const prompt = buildGeneralQuizUserPrompt(exam.code, domain, task);
    expect(prompt).toContain(`Task ${task.id}`);
    expect(prompt).toContain(task.descriptionEn[0]);
    expect(prompt).not.toContain('Pick one at random');
    // Without a task the previous random-pick prompt is unchanged.
    expect(buildGeneralQuizUserPrompt(exam.code, domain)).toContain('Pick one at random');
  });
});

// End-to-end: run the real pre-generation flow (10-question speed run from the
// dashboard) against a stubbed Gemini endpoint and inspect the prompts sent.
test.describe('pre-generation sends assigned task + answer position (#225)', () => {
  test('each speed-run prompt names a task and an answer letter, letters balanced', async ({ page }) => {
    const prompts = [];
    await page.addInitScript(() => {
      localStorage.setItem('gemini_api_key', 'test-key-not-used');
      localStorage.setItem('ai_provider', 'gemini');
      localStorage.setItem('asn_locale', 'en');
      localStorage.setItem('asn_study_state_v1', JSON.stringify({
        schemaVersion: 2,
        profile: { name: 'testuser' },
        xp: { total: 0, history: [], weekRing: [] },
        quizHistory: [],
      }));
    });
    const plannerPrompts = [];
    const jsonModes = [];
    const WORDS = ['Amazon S3', 'DynamoDB', 'Lambda', 'CloudFront', 'Route 53', 'Kinesis', 'Aurora', 'EventBridge', 'Step Functions', 'Transit Gateway', 'Cognito', 'Glue', 'Athena', 'Redshift', 'SQS', 'SNS', 'ECS', 'EKS', 'Fargate', 'Bedrock'];
    await page.route('**generativelanguage.googleapis.com/**', async (route) => {
      const body = route.request().postDataJSON() || {};
      const text = (body.contents || []).flatMap((c) => c.parts || []).map((p) => p.text || '').join('\n');
      if (text.includes('[Exam Plan]')) {
        plannerPrompts.push(text);
        await route.fulfill({ json: { candidates: [{ content: { parts: [{ text: '[]' }] } }] } });
        return;
      }
      prompts.push(text);
      jsonModes.push(body.generationConfig?.responseMimeType || null);
      // Distinct answers per call: identical answers would (correctly) trigger
      // the stage-3 duplicate regeneration and inflate the call count.
      const n = prompts.length;
      const w = WORDS[n % WORDS.length];
      const quiz = JSON.stringify({ question: `Scenario ${n}: ${w}?`, choices: [`A. ${w}`, 'B. beta', 'C. gamma', 'D. delta'], correct: 'A', explanation: 'e' });
      await route.fulfill({ json: { candidates: [{ content: { parts: [{ text: quiz }] } }] } });
    });

    await page.goto('/#saa');
    await page.waitForSelector('#siteTitle');
    await page.click('#mainStudyCtaBtn');
    await page.click('.quiz-mode-card[data-quiz-mode="speed"]');
    await page.click('#quizModeStartBtn');
    await expect.poll(() => prompts.length, { timeout: 20000 }).toBe(10);
    // Every SAA task has card units, so no slot needs the planner (stage 1).
    expect(plannerPrompts).toHaveLength(0);
    // The writer asks the provider for JSON output.
    expect(new Set(jsonModes)).toEqual(new Set(['application/json']));

    const letters = [];
    for (const p of prompts) {
      expect(p).toMatch(/on Task \d+\.\d+:/);
      expect(p).toContain('[Task Statement]');
      expect(p).toContain('[Reference Resources]');
      expect(p).toMatch(/\n1\. .+ — https:\/\//);
      // The card unit is the material; a speed-run question has no scenario to dress.
      expect(p).toContain('[Case material');
      expect(p).not.toContain('Perspective:');
      const m = p.match(/Place the correct answer at choice ([A-D])/);
      expect(m).not.toBeNull();
      letters.push(m[1]);
    }
    const counts = ['A', 'B', 'C', 'D'].map((l) => letters.filter((x) => x === l).length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });
});

test.describe('small sets are spread over the domains by weight', () => {
  test('a 1-question set can come from any domain; shares follow the weights', () => {
    for (const n of [1, 5]) {
      const tally = new Map();
      const runs = 2000;
      for (let s = 1; s <= runs; s++) {
        const targets = assignTaskTargets(exam.domains, n, seeded(s));
        expect(targets).toHaveLength(n);
        for (const t of targets) tally.set(t.domain.id, (tally.get(t.domain.id) || 0) + 1);
      }
      // Handing the leftover slots to the largest fractions made a 1-question
      // set always come from the heaviest domain (and 40% of a 5-question set).
      for (const d of exam.domains) {
        const share = (tally.get(d.id) || 0) / (runs * n);
        expect(Math.abs(share - d.weight / 100)).toBeLessThan(0.04);
      }
    }
  });

  test('no domain is ever more than one question away from its exact share', () => {
    for (const n of [1, 3, 5, 10, 65, 75]) {
      for (let s = 1; s <= 50; s++) {
        const per = countBy(assignTaskTargets(exam.domains, n, seeded(s * 7 + n)), (x) => x.domain.id);
        expect([...per.values()].reduce((a, b) => a + b, 0)).toBe(n);
        for (const d of exam.domains) expect(Math.abs((per.get(d.id) || 0) - (n * d.weight) / 100)).toBeLessThan(1);
      }
    }
  });
});

test.describe('recommended-resource grounding (#225 Step B)', () => {
  const task = {
    resources: [
      { key: 'blackbelts', items: [{ title: 'BB', url: 'https://bb', recommend: true }] },
      { key: 'blogs', items: [{ title: 'Blog', url: 'https://blog', recommend: true }] },
      { key: 'docs', items: [
        { title: 'Doc1', url: 'https://doc1' },
        { title: 'Doc2', url: 'https://doc2', recommend: true },
        { title: 'NoUrl' },
      ] },
      { key: 'whitepapers', items: [{ title: 'WP', url: 'https://wp' }] },
    ],
  };

  test('ranks docs > whitepapers > blogs, recommended first, skips Black Belt and url-less items', () => {
    expect(rankTaskResources(task).map((r) => r.title)).toEqual(['Doc2', 'Doc1', 'WP', 'Blog']);
    expect(rankTaskResources({})).toEqual([]);
  });

  test('selection window rotates across occurrences of the same task', () => {
    expect(selectTaskResources(task, 0, 2).map((r) => r.title)).toEqual(['Doc2', 'Doc1']);
    expect(selectTaskResources(task, 1, 2).map((r) => r.title)).toEqual(['WP', 'Blog']);
    expect(selectTaskResources(task, 2, 2).map((r) => r.title)).toEqual(['Doc2', 'Doc1']);
    expect(selectTaskResources(task, 5, 10)).toHaveLength(4);
  });

  test('a card unit gets the resources that are about the same thing', () => {
    const t = { resources: [{ key: 'docs', items: [
      { title: 'Amazon S3 セキュリティのベストプラクティス', url: 'https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/security-best-practices.html' },
      { title: 'AWS KMS のベストプラクティス', url: 'https://docs.aws.amazon.com/ja_jp/prescriptive-guidance/latest/aws-kms-best-practices/introduction.html', note: '暗号化キー管理' },
      { title: 'シークレットのローテーション', titleEn: 'Rotate AWS Secrets Manager secrets', url: 'https://docs.aws.amazon.com/ja_jp/secretsmanager/latest/userguide/rotating-secrets.html' },
      { title: 'AWS Config とは', url: 'https://docs.aws.amazon.com/ja_jp/config/latest/developerguide/WhatIsConfig.html' },
    ] }] };
    const secrets = { label: 'データベース認証情報をどう更新するか', detail: { services: ['AWS Secrets Manager'], chosen: 'Secrets Manager の自動ローテーションを有効にする' } };
    expect(selectResourcesForUnit(t, secrets).map((r) => r.url)).toEqual([t.resources[0].items[2].url]);
    // Short names match inside a documentation URL ("s3" in "AmazonS3"), services outrank other words.
    const s3 = { label: '保存データの暗号化方式', detail: { services: ['SSE-S3', 'SSE-KMS'], chosen: 'SSE-KMS を使う' } };
    expect(selectResourcesForUnit(t, s3, 2).map((r) => r.title)).toEqual(['Amazon S3 セキュリティのベストプラクティス', 'AWS KMS のベストプラクティス']);
    // A longer name is a whole word: "config" does not match "configuration".
    const cfg = { label: 'x', detail: { services: ['AWS Config'] } };
    expect(selectResourcesForUnit({ resources: [{ key: 'docs', items: [{ title: 'Bucket configuration options', url: 'https://example.com/a' }] }] }, cfg)).toEqual([]);
    // Nothing to match on / nothing matches → [] (the caller falls back to the rotating window).
    expect(selectResourcesForUnit(t, { label: '日本語だけの項目', detail: {} })).toEqual([]);
    expect(selectResourcesForUnit(t, null)).toEqual([]);
  });

  test('every task in the real exam data yields at least one citable resource', async () => {
    const fs = await import('node:fs');
    const files = fs.readdirSync('js/data').filter((f) => /^[a-z]{3}-c0\d\.js$/.test(f));
    const empty = [];
    for (const f of files) {
      const mod = await import(`../js/data/${f}`);
      const ex = Object.values(mod)[0];
      for (const d of ex.domains || []) for (const t of d.tasks || []) {
        if (selectTaskResources(t).length === 0) empty.push(`${ex.code} ${t.id}`);
      }
    }
    expect(empty).toEqual([]);
  });

  test('hint lists resources; explanation gets links only when none are cited', () => {
    const res = [{ title: 'Doc2', url: 'https://doc2', note: 'n' }];
    const hint = buildResourceGroundingHint(res);
    expect(hint).toContain('1. Doc2 — https://doc2 (n)');
    expect(buildResourceGroundingHint([])).toBe('');
    expect(appendMissingResourceRefs('see https://doc2', res)).toBe('see https://doc2');
    expect(appendMissingResourceRefs('no cite', res)).toContain('- [Doc2](https://doc2)');
    expect(appendMissingResourceRefs('x', [])).toBe('x');
    // Next to card material the list is secondary: the card's source is the primary reference.
    const secondary = buildResourceGroundingHint(res, { supplementary: true });
    expect(secondary).toContain('1. Doc2 — https://doc2 (n)');
    expect(secondary).toMatch(/primary source|根拠の中心/);
    expect(hint).not.toMatch(/primary source|根拠の中心/);
  });
});

// End-to-end for the task-card quiz (single question): the prompt carries that
// task's recommended resources and, when the model cites none of them, the
// explanation shows them as recommended resources.
test.describe('task quiz uses the task\'s recommended resources (#225 Step B)', () => {
  test('prompt lists resources and the explanation falls back to them', async ({ page }) => {
    const { CLF_C02 } = await import('../js/data/clf-c02.js');
    const firstTask = CLF_C02.domains[0].tasks[0];
    const expected = selectTaskResources(firstTask)[0];
    const prompts = [];
    await page.addInitScript(() => {
      localStorage.setItem('gemini_api_key', 'test-key-not-used');
      localStorage.setItem('ai_provider', 'gemini');
      localStorage.setItem('asn_locale', 'ja');
      localStorage.setItem('asn_study_state_v1', JSON.stringify({
        schemaVersion: 2,
        profile: { name: 'testuser' },
        xp: { total: 0, history: [], weekRing: [] },
        quizHistory: [],
      }));
    });
    await page.route('**generativelanguage.googleapis.com/**', async (route) => {
      const body = route.request().postDataJSON() || {};
      prompts.push((body.contents || []).flatMap((c) => c.parts || []).map((p) => p.text || '').join('\n'));
      const quiz = JSON.stringify({ question: 'Q?', choices: ['A. a', 'B. b', 'C. c', 'D. d'], correct: 'A', explanation: '解説本文' });
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
        body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: quiz }] } }] })}\n\n`,
      });
    });

    await page.goto('/#clf');
    await page.waitForSelector('#siteTitle');
    await page.locator('#domainTabs button', { hasText: 'Domain 1' }).first().click();
    const quizBtn = page.locator(`button[data-action="quiz"][data-task-id="${firstTask.id}"]`).first();
    await quizBtn.scrollIntoViewIfNeeded();
    await quizBtn.click();
    await page.waitForSelector('#quizQuestion:not(.hidden)', { timeout: 10000 });

    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain('【参照リソース】');
    // The question is written from a card unit, so the listed resources are the
    // task's resources that are about the unit (or, when none matches, the first
    // window of the list) — in any case resources of this task.
    const taskUrls = rankTaskResources(firstTask).map((r) => r.url);
    const listed = [...prompts[0].matchAll(/^\d+\. .+ — (https:\/\/\S+)/gm)].map((m) => m[1]);
    expect(listed.length).toBeGreaterThan(0);
    for (const url of listed) expect(taskUrls).toContain(url);
    expect(expected.url).toBe(taskUrls[0]);
    const source = (prompts[0].match(/出典: .+ — (https:\/\/\S+)/) || [])[1];
    expect(source).toBeTruthy();

    // Answer to reveal the explanation: the model cited nothing, so the curated
    // links are offered — the card's source first, then the listed resources.
    await page.locator('#quizChoices button').first().click();
    await expect(page.locator('#quizExplanation')).toContainText('参考リソース');
    // (The separate "Sources" block repeats the documentation links; it is not counted here.)
    const hrefs = await page.locator('#quizExplanation li a').evaluateAll((as) => as.filter((a) => !a.closest('[data-quiz-sources]')).map((a) => a.getAttribute('href')));
    for (const url of listed) expect(hrefs).toContain(url);
    // (+1 for the card's source unless it is itself one of the listed resources.)
    expect(hrefs.length).toBeGreaterThanOrEqual(listed.length);
    expect(hrefs.length).toBeLessThanOrEqual(listed.length + 1);
  });

  test('a link the model cites from outside the given resources is removed from the explanation', async ({ page }) => {
    const { CLF_C02 } = await import('../js/data/clf-c02.js');
    const firstTask = CLF_C02.domains[0].tasks[0];
    let listed = [];
    await page.addInitScript(() => {
      localStorage.setItem('gemini_api_key', 'test-key-not-used');
      localStorage.setItem('ai_provider', 'gemini');
      localStorage.setItem('asn_locale', 'ja');
      localStorage.setItem('asn_study_state_v1', JSON.stringify({ schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] }));
    });
    await page.route('**generativelanguage.googleapis.com/**', async (route) => {
      const body = route.request().postDataJSON() || {};
      const prompt = (body.contents || []).flatMap((c) => c.parts || []).map((p) => p.text || '').join('\n');
      listed = [...prompt.matchAll(/^\d+\. .+ — (https:\/\/\S+)/gm)].map((m) => m[1]);
      const quiz = JSON.stringify({
        question: 'Q?', choices: ['A. a', 'B. b', 'C. c', 'D. d'], correct: 'A',
        explanation: `正解は A です。\n参考: ${listed[0]}\n参考: https://docs.aws.amazon.com/invented/by-the-model.html`,
      });
      await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' }, body: `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: quiz }] } }] })}\n\n` });
    });

    await page.goto('/#clf');
    await page.waitForSelector('#siteTitle');
    await page.locator('#domainTabs button', { hasText: 'Domain 1' }).first().click();
    const quizBtn = page.locator(`button[data-action="quiz"][data-task-id="${firstTask.id}"]`).first();
    await quizBtn.scrollIntoViewIfNeeded();
    await quizBtn.click();
    await page.waitForSelector('#quizQuestion:not(.hidden)', { timeout: 10000 });
    await page.locator('#quizChoices button').first().click();

    await expect(page.locator('#quizExplanation')).toContainText('正解は A です。');
    await expect(page.locator('#quizExplanation')).toContainText(listed[0]);
    await expect(page.locator('#quizExplanation')).not.toContainText('invented');
    // One of the given resources is cited, so nothing is appended.
    await expect(page.locator('#quizExplanation')).not.toContainText('参考リソース');
  });
});
