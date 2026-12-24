import { test, expect } from '@playwright/test';

/**
 * Generation while answering: a generated session (5 questions / speed run /
 * practice exam) starts on its FIRST question, and the rest is written — several
 * questions at a time — while the learner answers. Before, the whole set had to
 * exist first (a practice exam with judging is about 200 model calls in a row).
 *
 * The Gemini endpoint is stubbed; latency is simulated per request.
 */

const STATE = { schemaVersion: 2, profile: { name: 'testuser' }, xp: { total: 0, history: [], weekRing: [] }, quizHistory: [] };
const PASS = '{"accuracy":5,"uniqueness":5,"distractors":4,"fit":4,"cues":4,"verdict":"pass","issues":[],"fix":""}';
const INVALID_KEY = { status: 400, json: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } } };

async function boot(page, { concurrency = null, hash = '#saa', extra = {} } = {}) {
  await page.addInitScript(({ state, concurrency: c, extra: more }) => {
    localStorage.setItem('gemini_api_key', 'test-key-not-used');
    localStorage.setItem('ai_provider', 'gemini');
    localStorage.setItem('asn_locale', 'ja');
    localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
    // The scripted questions are one-liners. Whether a question has the form of
    // the exam, and what happens when it does not, is covered in tests/exam-style.spec.mjs.
    localStorage.setItem('asn_pipeline_form', 'off');
    if (c) localStorage.setItem('asn_pipeline_concurrency', String(c));
    for (const [k, v] of Object.entries(more)) localStorage.setItem(k, v);
    if (!sessionStorage.getItem('asn_test_idb_cleared')) {
      indexedDB.deleteDatabase('asn-exam-sets');
      sessionStorage.setItem('asn_test_idb_cleared', '1');
    }
  }, { state: STATE, concurrency, extra });
  await page.goto(`/${hash}`);
  await page.waitForSelector('#siteTitle');
}

/**
 * Stub the Gemini generateContent endpoint.
 * `respond(n, prompt)` may return a fulfill() argument to override the n-th request
 * (1-based, counting every request); otherwise the request is answered by role.
 * `onRequest(n)` is called when a request arrives, before any simulated delay.
 * `hold(n, prompt)` may return a promise the n-th request waits for before it is answered.
 */
function stubGemini(page, { delayMs = 0, respond = null, onRequest = null, hold = null } = {}) {
  const seen = { requests: 0, writers: [], solvers: 0, judges: 0, batchCreated: 0 };
  const setup = Promise.all([
    page.route('**/v1beta/models/*:batchGenerateContent*', async (route) => {
      seen.batchCreated += 1;
      await route.fulfill({ status: 500, json: { error: { message: 'the Batch API must not be used here' } } });
    }),
    page.route('**/v1beta/models/*:generateContent*', async (route) => {
      seen.requests += 1;
      const n = seen.requests;
      onRequest?.(n);
      const body = route.request().postDataJSON() || {};
      const prompt = (body.contents || []).flatMap((c) => c.parts || []).map((p) => p.text || '').join('\n');
      const delay = typeof delayMs === 'function' ? delayMs(n, prompt) : delayMs;
      if (delay) await new Promise((r) => setTimeout(r, delay));
      if (hold) await hold(n, prompt);
      const override = respond ? respond(n, prompt) : null;
      if (override) { await route.fulfill(override).catch(() => {}); return; }
      let text;
      if (prompt.includes('[Solver]')) {
        seen.solvers += 1;
        text = JSON.stringify({ answer: (prompt.match(/^([A-D])\. KEY/m) || [, 'A'])[1], confidence: 4 });
      } else if (prompt.includes('[Judge]')) {
        seen.judges += 1;
        text = PASS;
      } else {
        seen.writers.push(prompt);
        const k = seen.writers.length;
        const letter = (prompt.match(/正解は選択肢 ([A-D]) に配置/) || [, 'A'])[1];
        // Each key is its own word: answers that only differ in a number would
        // (rightly) count as near-duplicates and be regenerated.
        const choices = ['A', 'B', 'C', 'D'].map((l) => `${l}. ${l === letter ? `KEY answer${k}x${k * 7}` : `wrong${k}${l.toLowerCase()} option${k * 3}${l.toLowerCase()}`}`);
        text = JSON.stringify({ question: `Generated question ${k}?`, choices, correct: letter, explanation: `解説 ${k}` });
      }
      // An aborted request has no one to answer to.
      await route.fulfill({ json: { candidates: [{ content: { parts: [{ text }] } }] } }).catch(() => {});
    }),
  ]);
  return { seen, setup };
}

async function readSets(page) {
  return page.evaluate(async () => {
    const m = await import('/js/examSets.js');
    return (await m.listExamSets()).map((s) => ({ status: s.status, n: s.questions.length, requested: s.requested, source: s.source, mode: s.mode, metrics: s.metrics, stage: s.pipeline?.stage }));
  });
}

async function startMode(page, mode) {
  await page.click('#mainStudyCtaBtn');
  await page.click(`.quiz-mode-card[data-quiz-mode="${mode}"]`);
  await page.click('#quizModeStartBtn');
}

async function answerCurrent(page) {
  await page.locator('#quizChoices button').first().click();
  await expect(page.locator('#quizResult')).toBeVisible();
}

// The tests decide when the "provider" answers, so nothing here depends on timing.
function gate() {
  let open;
  const promise = new Promise((resolve) => { open = resolve; });
  return { promise, open };
}
const never = new Promise(() => {});

test.describe('generation while answering', () => {
  test('a speed run starts on the first question while the rest is still being generated', async ({ page }) => {
    // The first four requests are answered when the test says so, the later ones after that.
    const firstBurst = gate();
    const rest = gate();
    const { seen, setup } = stubGemini(page, { hold: (n) => (n <= 4 ? firstBurst.promise : rest.promise) });
    await setup;
    await boot(page);
    await startMode(page, 'speed');

    // Until the first question exists, the overlay says what is going on.
    await expect(page.locator('#quizPregenOverlay')).toBeVisible();
    await expect(page.locator('#quizPregenTitle')).toHaveText('最初の問題を準備中...');
    await expect(page.locator('#quizPregenSubtext')).toContainText('1 問目ができたらすぐに始められます');
    await expect(page.locator('#quizPregenStatus')).toHaveText('0 / 10 問');
    await expect(page.locator('#quizGenStatus')).toBeHidden();
    // Four questions are requested at once (the default), not one after another.
    await expect.poll(() => seen.requests).toBe(4);

    // The quiz starts as soon as ONE question exists…
    firstBurst.open();
    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#quizPregenOverlay')).toBeHidden();
    await expect(page.locator('#quizSessionProgress')).toHaveText('1 / 10');
    await expect(page.locator('#quizTimerDisplay')).toBeVisible();
    // …while the generator is still working: the header shows how far it is.
    await expect(page.locator('#quizGenStatus')).toBeVisible();
    await expect(page.locator('#quizGenStatusText')).toHaveText('生成中 4 / 10 問');
    expect((await readSets(page))[0]).toMatchObject({ status: 'generating', n: 4 });
    // The next four are already on their way.
    await expect.poll(() => seen.requests).toBe(8);

    // The rest arrives in the background; the indicator goes away when it is done.
    rest.open();
    await expect(page.locator('#quizGenStatus')).toBeHidden({ timeout: 15000 });
    await expect.poll(async () => (await readSets(page))[0], { timeout: 10000 }).toMatchObject({ status: 'ready', n: 10, requested: 10 });
    expect(seen.writers).toHaveLength(10);
    // The learner was not interrupted: still on question 1.
    await expect(page.locator('#quizSessionProgress')).toHaveText('1 / 10');
    await expect(page.locator('#quizPartialNotice')).toBeHidden();
    const { metrics } = (await readSets(page))[0];
    expect(metrics).toMatchObject({ generated: 10, concurrency: 4, planSkipped: true, stopped: null });
    expect(metrics.firstQuestionMs).toBeLessThan(metrics.elapsedMs);
  });

  test('answering faster than the generator shows a waiting state, pauses the timer and continues by itself', async ({ page }) => {
    // One question at a time, and the 2nd request is answered only when the test
    // says so: the learner is ahead of the generator after the first answer.
    const second = gate();
    const { seen, setup } = stubGemini(page, { hold: (n) => (n === 2 ? second.promise : null) });
    await setup;
    await boot(page, { concurrency: 1 });
    await startMode(page, 'speed');
    await expect(page.locator('#quizQuestion')).toContainText('Generated question 1', { timeout: 10000 });

    await answerCurrent(page);
    await page.click('#quizNextBtn');
    // Question 2 does not exist yet: hold on the overlay instead of failing or generating out of band.
    await expect(page.locator('#quizPregenOverlay')).toBeVisible();
    await expect(page.locator('#quizPregenTitle')).toHaveText('次の問題を生成中...');
    await expect(page.locator('#quizPregenSubtext')).toContainText('制限時間は進みません');
    await expect(page.locator('#quizQuestion')).toBeHidden();
    await expect(page.locator('#quizResult')).toBeHidden();
    await expect(page.locator('#quizNextBtn')).toBeHidden();
    // Waiting for the generator does not cost exam time.
    const timerAtWait = await page.locator('#quizTimerValue').textContent();
    await page.waitForTimeout(1200);
    await expect(page.locator('#quizPregenOverlay')).toBeVisible();
    expect(await page.locator('#quizTimerValue').textContent()).toBe(timerAtWait);
    // Nothing was generated out of band while waiting: still the one held request.
    expect(seen.requests).toBe(2);

    // It appears by itself the moment it is ready.
    second.open();
    await expect(page.locator('#quizQuestion')).toContainText('Generated question 2', { timeout: 10000 });
    await expect(page.locator('#quizPregenOverlay')).toBeHidden();
    await expect(page.locator('#quizSessionProgress')).toHaveText('2 / 10');
    await expect(page.locator('#quizChoices button')).toHaveCount(4);
  });

  test('closing the quiz stops generating; what exists stays as a set that can be started', async ({ page }) => {
    // Two questions are answered; the third request is still open when the quiz is closed.
    const { seen, setup } = stubGemini(page, { hold: (n) => (n >= 3 ? never : null) });
    await setup;
    await boot(page, { concurrency: 1 });
    await startMode(page, 'speed');
    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 10000 });
    await expect.poll(async () => (await readSets(page))[0]?.n ?? 0, { timeout: 10000 }).toBe(2);
    await expect.poll(() => seen.requests).toBe(3);

    await page.locator('#aiModal [data-close-modal="aiModal"]').first().click();
    await expect(page.locator('#aiModal')).toBeHidden();
    // The request in flight is cancelled (the set is closed without waiting for
    // it) and no further one is sent.
    await expect.poll(async () => (await readSets(page))[0]?.status, { timeout: 10000 }).toBe('partial');
    await page.waitForTimeout(500);
    expect(seen.requests).toBe(3);

    const [set] = await readSets(page);
    expect(set).toMatchObject({ status: 'partial', n: 2, requested: 10 });
    expect(set.metrics.stopped).toMatchObject({ reason: 'aborted' });

    // The saved set is offered in the library.
    await page.click('#mainStudyCtaBtn');
    await page.click('#quizModeSetsBtn');
    const row = page.locator('#examSetsList [data-set-id]');
    await expect(row).toHaveCount(1);
    await expect(row.locator('[data-set-status-label]')).toHaveText('一部のみ');
    await row.locator('button[data-set-action="start"]').click();
    await expect(page.locator('#quizQuestion')).toContainText('Generated question');
    await expect(page.locator('#quizGenStatus')).toBeHidden();
  });

  test('closing before the first question leaves no empty set behind', async ({ page }) => {
    const { seen, setup } = stubGemini(page, { hold: () => never });
    await setup;
    await boot(page);
    await startMode(page, 'speed');
    await expect(page.locator('#quizPregenOverlay')).toBeVisible();
    await expect.poll(() => seen.requests).toBe(4);
    await expect.poll(async () => (await readSets(page)).length).toBe(1);
    await page.locator('#aiModal [data-close-modal="aiModal"]').first().click();
    await expect.poll(async () => (await readSets(page)).length, { timeout: 5000 }).toBe(0);
    expect(seen.requests).toBe(4);
  });

  test('"5 questions" are requested up front and spread over the domains; "next" does not wait', async ({ page }) => {
    const { seen, setup } = stubGemini(page, { delayMs: 150 });
    await setup;
    await boot(page);
    await startMode(page, 'quick5');
    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 10000 });
    // All five are generated without waiting for an answer.
    await expect.poll(async () => (await readSets(page))[0], { timeout: 10000 }).toMatchObject({ status: 'ready', n: 5, mode: 'quick5' });
    expect(seen.writers).toHaveLength(5);
    // One 5-slot blueprint: every SAA domain is covered (weights 30/26/24/20). Before,
    // each question was planned on its own and always drew the heaviest domain.
    const domains = new Set(seen.writers.map((p) => (p.match(/ドメイン「(.+?)」/) || [])[1]));
    expect(domains.size).toBe(4);
    // Five different card units.
    const items = new Set(seen.writers.map((p) => (p.match(/問う知識・スキル項目: (.+)/) || [])[1]));
    expect(items.size).toBe(5);

    for (let i = 1; i <= 5; i++) {
      await expect(page.locator('#quizSessionProgress')).toHaveText(`${i} / 5`);
      await answerCurrent(page);
      await page.click('#quizNextBtn');
      // Never the overlay: the next question already exists.
      await expect(page.locator('#quizPregenOverlay')).toBeHidden();
    }
    await expect(page.locator('#quizSummary')).toBeVisible();
    await expect(page.locator('#quizSumTotal')).toHaveText('5');
    expect(seen.requests).toBe(5);
  });
});

test.describe('practice exam', () => {
  test('starts right away by default even when the Batch API is usable; reviewed questions keep arriving', async ({ page }) => {
    // A whole 65-question exam with review is 195 stubbed requests: give it room on a busy machine.
    test.slow();
    // Four questions are written and reviewed; every further writer request waits for the test.
    const rest = gate();
    let writerRequests = 0;
    const { seen, setup } = stubGemini(page, {
      hold: (n, prompt) => {
        if (/\[Solver\]|\[Judge\]/.test(prompt)) return null;
        writerRequests += 1;
        return writerRequests > 4 ? rest.promise : null;
      },
    });
    await setup;
    await boot(page);
    await page.click('#mainStudyCtaBtn');
    // The choice between "now" and "background" belongs to the practice exam only.
    await expect(page.locator('#quizMockStartOptions')).toBeHidden();
    await page.click('.quiz-mode-card[data-quiz-mode="mock"]');
    await expect(page.locator('#quizMockStartOptions')).toBeVisible();
    await expect(page.locator('input[name="quizMockStart"][value="now"]')).toBeChecked();
    await page.click('.quiz-mode-card[data-quiz-mode="speed"]');
    await expect(page.locator('#quizMockStartOptions')).toBeHidden();
    await page.click('.quiz-mode-card[data-quiz-mode="mock"]');
    await page.click('#quizModeStartBtn');

    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#quizSessionProgress')).toHaveText('1 / 65');
    await expect(page.locator('#quizTimerDisplay')).toBeVisible();
    // No batch job, no toast, no confirmation dialog.
    expect(seen.batchCreated).toBe(0);
    await expect(page.locator('#batchProgressToast')).toBeHidden();
    // The learner is on question 1 with 4 reviewed questions in hand and 16 of
    // the set's 195 calls made (the 4 next writers are out, unanswered).
    await expect(page.locator('#quizGenStatusText')).toHaveText('生成中 4 / 65 問');
    await expect.poll(() => seen.requests).toBe(16);
    expect(seen).toMatchObject({ solvers: 4, judges: 4 });

    // Every question shown has been through the solver and the judge.
    rest.open();
    await expect.poll(async () => (await readSets(page))[0]?.status, { timeout: 80000 }).toBe('ready');
    const [set] = await readSets(page);
    expect(set).toMatchObject({ n: 65, requested: 65, mode: 'mock', source: 'ai' });
    expect(set.metrics).toMatchObject({ judged: 65, passed: 65, rejected: 0, planSkipped: true });
    expect(set.metrics.calls).toEqual({ planner: 0, writer: 65, solver: 65, judge: 65, editor: 0 });
    expect(seen.batchCreated).toBe(0);
    await expect(page.locator('#quizSessionProgress')).toHaveText('1 / 65');
  });

  test('the choice is remembered, and is not offered when the Batch API is known to be unavailable', async ({ page }) => {
    const { setup } = stubGemini(page);
    await setup;
    await boot(page);
    await page.click('#mainStudyCtaBtn');
    await page.click('.quiz-mode-card[data-quiz-mode="mock"]');
    await page.check('input[name="quizMockStart"][value="batch"]');
    await page.reload();
    await page.waitForSelector('#siteTitle');
    await page.click('#mainStudyCtaBtn');
    await page.click('.quiz-mode-card[data-quiz-mode="mock"]');
    await expect(page.locator('input[name="quizMockStart"][value="batch"]')).toBeChecked();

    // A key without Batch access (remembered after the first refusal): only "right away" exists.
    await page.evaluate(() => localStorage.setItem('gemini_batch_unavailable', '1'));
    await page.reload();
    await page.waitForSelector('#siteTitle');
    await page.click('#mainStudyCtaBtn');
    await page.click('.quiz-mode-card[data-quiz-mode="mock"]');
    await expect(page.locator('#quizMockStartOptions')).toBeHidden();
  });
});

test.describe('generation that ends early', () => {
  test('an invalid key mid-way: the session goes on with what exists and says why', async ({ page }) => {
    const { seen, setup } = stubGemini(page, { delayMs: 150, respond: (n) => (n > 3 ? INVALID_KEY : null) });
    await setup;
    await boot(page, { concurrency: 1 });
    await startMode(page, 'speed');
    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 10000 });

    // The 4th request is refused: generation stops at once instead of failing 7 more times.
    await expect(page.locator('#quizPartialNotice')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#quizPartialNoticeText')).toContainText('10問中3問を生成しました。');
    await expect(page.locator('#quizPartialNoticeText')).toContainText('API キーが無効か、権限がありません');
    await expect(page.locator('#quizGenStatus')).toBeHidden();
    expect(seen.requests).toBe(4);
    await expect(page.locator('#quizSessionProgress')).toHaveText('1 / 3');
    expect((await readSets(page))[0]).toMatchObject({ status: 'partial', n: 3 });

    for (let i = 1; i <= 3; i++) {
      await expect(page.locator('#quizQuestion')).toContainText(`Generated question ${i}`);
      await answerCurrent(page);
      await page.click('#quizNextBtn');
    }
    await expect(page.locator('#quizSummary')).toBeVisible();
    await expect(page.locator('#quizSumTotal')).toHaveText('3');
  });

  test('ending while the learner waits for the next question closes the session with a summary', async ({ page }) => {
    // The 2nd request is refused (invalid key) — but only once the test lets it answer.
    const second = gate();
    const { setup } = stubGemini(page, { hold: (n) => (n === 2 ? second.promise : null), respond: (n) => (n > 1 ? INVALID_KEY : null) });
    await setup;
    await boot(page, { concurrency: 1 });
    await startMode(page, 'speed');
    await expect(page.locator('#quizQuestion')).toContainText('Generated question 1', { timeout: 10000 });
    await answerCurrent(page);
    await page.click('#quizNextBtn');
    await expect(page.locator('#quizPregenOverlay')).toBeVisible();
    await expect(page.locator('#quizPregenTitle')).toHaveText('次の問題を生成中...');
    // No second question will come: the wait ends in the summary of what was answered.
    second.open();
    await expect(page.locator('#quizSummary')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#quizPregenOverlay')).toBeHidden();
    await expect(page.locator('#quizSumTotal')).toHaveText('1');
    await expect(page.locator('#quizPartialNoticeText')).toContainText('10問中1問を生成しました。');
  });

  test('ending right after the last existing question was answered turns "next" into "view results"', async ({ page }) => {
    const second = gate();
    const { setup } = stubGemini(page, { hold: (n) => (n === 2 ? second.promise : null), respond: (n) => (n > 1 ? INVALID_KEY : null) });
    await setup;
    await boot(page, { concurrency: 1 });
    await startMode(page, 'speed');
    await expect(page.locator('#quizQuestion')).toContainText('Generated question 1', { timeout: 10000 });
    await answerCurrent(page);
    // The explanation is on screen and "next" is offered, because 9 more were expected.
    await expect(page.locator('#quizNextBtn')).toContainText('次の問題');
    // Generation ends with nothing more: the button now leads to the results.
    second.open();
    await expect(page.locator('#quizNextBtn')).toContainText('結果を見る', { timeout: 10000 });
    await expect(page.locator('#quizSessionProgress')).toHaveText('1 / 1');
    await page.click('#quizNextBtn');
    await expect(page.locator('#quizSummary')).toBeVisible();
    await expect(page.locator('#quizSumTotal')).toHaveText('1');
  });

  test('nothing could be generated: an error with the reason, and the settings open for a bad key', async ({ page }) => {
    const { seen, setup } = stubGemini(page, { respond: () => INVALID_KEY });
    await setup;
    await boot(page);
    await startMode(page, 'speed');
    await expect(page.locator('#modalContent')).toContainText('API キーが無効か、権限がありません', { timeout: 10000 });
    await expect(page.locator('#quizPregenOverlay')).toBeHidden();
    await expect(page.locator('#settingsModal')).toBeVisible();
    // Stopped after the requests that were already in flight, not after 10 × retries.
    expect(seen.requests).toBeLessThanOrEqual(4);
    expect(await readSets(page)).toMatchObject([{ status: 'failed', n: 0 }]);
  });

  test('without any API key the settings open instead of an empty quiz', async ({ page }) => {
    await page.addInitScript((state) => {
      localStorage.removeItem('gemini_api_key');
      localStorage.removeItem('openai_api_key');
      localStorage.setItem('asn_locale', 'ja');
      localStorage.setItem('asn_study_state_v1', JSON.stringify(state));
    }, STATE);
    await page.goto('/#saa');
    await page.waitForSelector('#siteTitle');
    await startMode(page, 'speed');
    await expect(page.locator('#settingsModal')).toBeVisible();
    await expect(page.locator('#aiModal')).toBeHidden();
  });
});

test.describe('rate limits', () => {
  const rateLimited = (seconds) => ({
    status: 429,
    json: { error: { code: 429, message: `Quota exceeded. Please retry in ${seconds}s.`, status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: `${seconds}s` }] } },
  });
  /**
   * Of the first burst of four, the 3rd and 4th request are refused at once. The
   * other two are answered only once the page KNOWS about both refusals
   * (`refusalsKnown`), so that no slot has asked for its next question before
   * the pause began — a request that is already on its way cannot be called back,
   * and on a slow machine it would arrive in the middle of the pause.
   */
  async function startRateLimitedSpeedRun(page, seconds, { onRequest = null } = {}) {
    const served = gate();
    let refusals = 0;
    page.on('console', (m) => { if (m.text().includes('[pipeline] rate limited')) refusals += 1; });
    const { seen, setup } = stubGemini(page, {
      onRequest,
      hold: (n) => (n <= 2 ? served.promise : null),
      respond: (n) => (n === 3 || n === 4 ? rateLimited(seconds) : null),
    });
    await setup;
    await boot(page);
    await startMode(page, 'speed');
    await expect.poll(() => refusals, { timeout: 20000 }).toBe(2);
    return { seen, served };
  }

  test('a 429 pauses every request and says so; closing the quiz does not wait for the pause', async ({ page }) => {
    // A pause long enough to be looked at on a slow machine (the test never waits
    // for it to end; anything above 120 s would count as an exhausted quota).
    const { seen, served } = await startRateLimitedSpeedRun(page, 110);
    expect(seen.requests).toBe(4);
    // Before the first question exists, the overlay says why it takes longer.
    await expect(page.locator('#quizPregenTitle')).toHaveText('最初の問題を準備中...');
    await expect(page.locator('#quizPregenStatus')).toContainText('API の利用制限に達したため');
    // The two that got through are enough to start…
    served.open();
    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 10000 });
    // …and the learner is told why nothing more is coming for the moment.
    await expect(page.locator('#quizGenStatusText')).toHaveText('一時停止中（API の利用制限）2 / 10 問');
    // NOTHING is sent while it lasts — not by the refused slots, not by the others.
    await page.waitForTimeout(1500);
    expect(seen.requests).toBe(4);

    // The two questions that exist can be answered; after them the wait says why it is longer.
    await answerCurrent(page);
    await page.click('#quizNextBtn');
    await expect(page.locator('#quizQuestion')).toContainText('Generated question');
    await expect(page.locator('#quizSessionProgress')).toHaveText('2 / 10');
    await answerCurrent(page);
    await page.click('#quizNextBtn');
    await expect(page.locator('#quizPregenTitle')).toHaveText('次の問題を生成中...');
    await expect(page.locator('#quizPregenStatus')).toContainText('API の利用制限に達したため');
    await expect(page.locator('#quizPregenStatus')).toContainText('2 / 10 問');
    // The seconds left are counted down, not frozen at the first value.
    const secondsLeft = async () => Number(((await page.locator('#quizPregenStatus').textContent()) || '').match(/約 (\d+) 秒/)?.[1]);
    const before = await secondsLeft();
    expect(before).toBeGreaterThan(0);
    await expect.poll(secondsLeft, { timeout: 10000 }).toBeLessThan(before);

    // Closing ends the generation now, not when the pause is over.
    await page.locator('#aiModal [data-close-modal="aiModal"]').first().click();
    await expect.poll(async () => (await readSets(page))[0]?.status, { timeout: 10000 }).toBe('partial');
    const [set] = await readSets(page);
    expect(set).toMatchObject({ n: 2, requested: 10 });
    expect(set.metrics.stopped).toMatchObject({ reason: 'aborted' });
    expect(seen.requests).toBe(4);
  });

  test('after the delay the provider asked for, generation picks up again and loses no question', async ({ page }) => {
    const arrivedAt = [];
    const { seen, served } = await startRateLimitedSpeedRun(page, 3, { onRequest: () => arrivedAt.push(Date.now()) });
    served.open();
    await expect(page.locator('#quizQuestion')).toBeVisible({ timeout: 10000 });
    await expect.poll(async () => (await readSets(page))[0], { timeout: 30000 }).toMatchObject({ status: 'ready', n: 10 });
    await expect(page.locator('#quizGenStatus')).toBeHidden();
    await expect(page.locator('#quizPartialNotice')).toBeHidden();

    // 10 questions + the 2 refused requests sent again.
    expect(seen.requests).toBe(12);
    expect(seen.writers).toHaveLength(10);
    const { metrics } = (await readSets(page))[0];
    expect(metrics).toMatchObject({ generated: 10, errors: 0, replaced: 0, stopped: null });
    // Nothing left the page until the 3 seconds the provider asked for had passed
    // — not the refused requests, not the next questions of the slots that were
    // served. (Counted from the last refusal; the page learns of it later than
    // the stub sends it, so the gap seen here can only be longer.)
    expect(arrivedAt[4] - arrivedAt[3]).toBeGreaterThanOrEqual(3000);
  });
});
