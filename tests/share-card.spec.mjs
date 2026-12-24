import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SHARE_CARD_HEIGHT,
  SHARE_CARD_TYPES,
  SHARE_CARD_WIDTH,
  TODAY_THEME_IDS,
  buildShareCardModel,
  createCardTranslator,
  ellipsizeToWidth,
  getTodayThemeId,
} from '../js/shareCard.js';
import {
  SHARE_BONUS_XP,
  X_INTENT_BASE,
  X_POST_LIMIT,
  buildIntentUrl,
  buildResultShareData,
  buildSharePostText,
  buildShareUrl,
  checkStreakMoment,
  claimShareBonus,
  clampText,
  defaultShareState,
  displayWidth,
  evaluateSharePrompt,
  getShareSummary,
  isShareBonusAvailable,
  markPromptShown,
  pickShareMethod,
  recordShare,
  remainingPostLength,
  weightedLength,
} from '../js/shareLogic.js';

// シェアカード（docs/issues/share-cards.md）。
// 前半はブラウザを使わないロジックのテスト、後半は実際にダイアログを開くテスト。

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DICT = {
  ja: JSON.parse(fs.readFileSync(path.join(ROOT, 'js/locales/ja.json'), 'utf8')),
  en: JSON.parse(fs.readFileSync(path.join(ROOT, 'js/locales/en.json'), 'utf8')),
};
const translator = (locale) => createCardTranslator(DICT[locale], DICT.ja);

const NOW = new Date(2026, 11, 25, 12, 0, 0); // 2026-12-25（金）ローカル時刻
const SAMPLE = {
  today: { name: 'ナビ太郎', examCode: 'SAA-C03', xpToday: 85, answeredToday: 12, correctToday: 10, streakDays: 5, titleLabel: 'AWSスペシャリスト', totalXp: 1240 },
  weekly: {
    name: 'ナビ太郎',
    examCode: 'SAA-C03',
    days: ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']
      .map((date, i) => ({ date, xp: [40, 0, 120, 65, 210, 30, 85][i], answered: [6, 0, 18, 10, 30, 5, 12][i], correct: [5, 0, 14, 7, 26, 3, 10][i] })),
  },
  result: {
    name: 'ナビ太郎', examCode: 'SAA-C03', mode: 'mock', correct: 52, total: 65, maxCombo: 9, xpEarned: 320, elapsedSec: 5400,
    domains: [{ label: 'セキュアなアーキテクチャの設計', correct: 16, total: 20 }, { label: '弾力性に優れたアーキテクチャの設計', correct: 13, total: 17 }],
  },
  title: { name: 'ナビ太郎', examCode: 'SAA-C03', titleLabel: 'AWSスペシャリスト', totalXp: 1240, fresh: true, milestoneXp: 1000 },
  streak: { name: 'ナビ太郎', examCode: 'SAA-C03', days: 7, fresh: true, activeDays: [true, true, true, true, true, true, true] },
  passed: { name: 'ナビ太郎', examCode: 'SAA-C03', examTitle: 'AWS Certified Solutions Architect - Associate', totalXp: 5000, answered: 800, correct: 640 },
};

test.describe('share card model (pure logic)', () => {
  for (const locale of ['ja', 'en']) {
    for (const type of SHARE_CARD_TYPES) {
      test(`builds a complete ${type} card model in ${locale}`, () => {
        const model = buildShareCardModel(type, SAMPLE[type], { locale, now: NOW, t: translator(locale) });
        expect(model.type).toBe(type);
        expect(model.width).toBe(SHARE_CARD_WIDTH);
        expect(model.height).toBe(SHARE_CARD_HEIGHT);
        expect(SHARE_CARD_WIDTH).toBe(1200);
        expect(SHARE_CARD_HEIGHT).toBe(675);
        expect(String(model.headline).length).toBeGreaterThan(0);
        expect(String(model.kicker).length).toBeGreaterThan(0);
        expect(model.name).toBe('ナビ太郎');
        expect(model.footer.hashtag).toMatch(/^#/);
        expect(model.footer.url).toContain('github.io');
        expect(String(model.alt).length).toBeGreaterThan(0);
        expect(model.fileName).toBe(`aws-study-${type}-2026-12-25.png`);
        // 翻訳キーがそのまま出ていないこと
        expect(JSON.stringify(model)).not.toMatch(/share\.(card|post|mode)\./);
      });
    }
  }

  test('an Architecture Dojo result gets its own card and post text instead of a quiz score', () => {
    const data = { kind: 'dojo', name: 'ナビ太郎', scenarioTitle: '止まらない 3 層 Web アプリ', stars: 3 };
    for (const locale of ['ja', 'en']) {
      const t = translator(locale);
      const model = buildShareCardModel('result', data, { locale, now: NOW, t });
      expect(model.type).toBe('result');
      expect(model.variant).toBe('dojo');
      expect(model.gauge).toBeNull();
      expect(model.rating).toMatchObject({ value: 3, max: 3 });
      expect(model.headline).toBe(data.scenarioTitle);
      expect(model.mood).toBe('cheer');
      expect(model.alt).toContain(data.scenarioTitle);
      expect(`${model.kicker} ${model.headline} ${model.sub.join(' ')} ${model.alt}`).not.toContain('%');
      expect(JSON.stringify(model)).not.toMatch(/share\.(card|post|mode)\./);

      const text = buildSharePostText('result', data, { locale, t });
      expect(text).toContain(data.scenarioTitle);
      expect(text).toContain('★★★');
      expect(text).toContain(buildShareUrl('result'));
      expect(text.split('\n')[0]).not.toContain('%');
      expect(text).not.toMatch(/share\.(card|post|mode)\./);
      expect(weightedLength(text)).toBeLessThanOrEqual(X_POST_LIMIT);
    }
    const t = translator('ja');
    // 星は 1〜3 に収める。2 つ以下は言い回しとマスコットの表情が変わる
    expect(buildShareCardModel('result', { ...data, stars: 9 }, { t }).rating.value).toBe(3);
    const two = buildShareCardModel('result', { ...data, stars: 2 }, { t });
    expect(two.rating.value).toBe(2);
    expect(two.mood).toBe('happy');
    expect(two.sub[0]).not.toBe(buildShareCardModel('result', data, { t }).sub[0]);
    expect(buildSharePostText('result', { ...data, stars: 2 }, { t })).toContain('★★☆');
    // とても長いシナリオ名でも投稿は上限に収まる
    const long = buildSharePostText('result', { ...data, scenarioTitle: 'とても長いシナリオの名前'.repeat(12) }, { t });
    expect(weightedLength(long)).toBeLessThanOrEqual(X_POST_LIMIT);
    // 模擬問題の結果カードはこれまでどおり
    const quiz = buildShareCardModel('result', SAMPLE.result, { t });
    expect(quiz.variant).toBe('');
    expect(quiz.gauge).not.toBeNull();
  });

  test('long names and long text are shortened with an ellipsis', () => {
    const longName = 'とてもながいなまえのユーザー'.repeat(6);
    const model = buildShareCardModel('today', { ...SAMPLE.today, name: longName }, { locale: 'ja', now: NOW, t: translator('ja') });
    expect(model.name.length).toBeLessThan(longName.length);
    expect(model.name.endsWith('…')).toBe(true);

    const clamped = clampText('あ'.repeat(100), 20);
    expect(clamped.endsWith('…')).toBe(true);
    expect(displayWidth(clamped)).toBeLessThanOrEqual(20);
    expect(clampText('short', 20)).toBe('short');

    // 描画時の切り詰め: 1 文字 10px とみなす計測器で確かめる
    const ctx = { measureText: (s) => ({ width: Array.from(String(s)).length * 10 }) };
    const fitted = ellipsizeToWidth(ctx, 'AWS Certified Solutions Architect - Associate', 200);
    expect(fitted.endsWith('…')).toBe(true);
    expect(ctx.measureText(fitted).width).toBeLessThanOrEqual(200);
    expect(ellipsizeToWidth(ctx, 'SAA-C03', 200)).toBe('SAA-C03');
  });

  test("today's card theme rotates by date and is deterministic", () => {
    const ids = [0, 1, 2, 3].map((d) => getTodayThemeId(new Date(2026, 11, 25 + d, 9, 0, 0)));
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(TODAY_THEME_IDS).toContain(id);
    // 同じ日なら時刻が違っても同じ / 4 日後に一巡する
    expect(getTodayThemeId(new Date(2026, 11, 25, 0, 5, 0))).toBe(getTodayThemeId(new Date(2026, 11, 25, 23, 55, 0)));
    expect(getTodayThemeId(new Date(2026, 11, 29, 9, 0, 0))).toBe(ids[0]);
    const model = buildShareCardModel('today', SAMPLE.today, { locale: 'ja', now: NOW, t: translator('ja') });
    expect(model.theme).toBe(getTodayThemeId(NOW));
  });
});

test.describe('share logic (pure logic)', () => {
  test('weighted length follows the X rules (CJK = 2, URL = 23, emoji = 2)', () => {
    expect(X_POST_LIMIT).toBe(280);
    expect(weightedLength('abc')).toBe(3);
    expect(weightedLength('あい')).toBe(4);
    expect(weightedLength('🔥')).toBe(2);
    expect(weightedLength(`https://example.com/${'a'.repeat(120)}`)).toBe(23);
    expect(weightedLength(`AWS https://example.com/${'a'.repeat(120)}`)).toBe(4 + 23);
    expect(remainingPostLength('abc')).toBe(277);
    expect(remainingPostLength('あ'.repeat(141))).toBe(-2);
  });

  test('post text carries the hashtags and the campaign URL, and fits the limit', () => {
    for (const locale of ['ja', 'en']) {
      for (const type of SHARE_CARD_TYPES) {
        const text = buildSharePostText(type, SAMPLE[type], { locale, t: translator(locale) });
        expect(text).toContain('#AWS');
        expect(text).toContain(buildShareUrl(type));
        expect(text).not.toMatch(/share\.(card|post|mode)\./);
        expect(weightedLength(text)).toBeLessThanOrEqual(X_POST_LIMIT);
      }
    }
    expect(buildShareUrl('today')).toContain('utm_source=x');
    expect(buildShareUrl('today')).toContain('utm_campaign=share-card');
    expect(buildShareUrl('result')).toContain('utm_content=result');
    const intent = buildIntentUrl('hello #AWS');
    expect(intent.startsWith(`${X_INTENT_BASE}?text=`)).toBe(true);
    expect(new URL(intent).searchParams.get('text')).toBe('hello #AWS');
  });

  test('share bonus is granted once per local day', () => {
    const day1 = new Date(2026, 11, 25, 9, 0, 0);
    const day1Late = new Date(2026, 11, 25, 23, 50, 0);
    const day2 = new Date(2026, 11, 26, 0, 10, 0);

    let state = defaultShareState();
    expect(isShareBonusAvailable(state, day1)).toBe(true);

    const first = claimShareBonus(recordShare(state, { type: 'today', now: day1 }), day1);
    expect(first.awarded).toBe(true);
    expect(first.amount).toBe(SHARE_BONUS_XP);
    state = first.state;
    expect(isShareBonusAvailable(state, day1Late)).toBe(false);

    const second = claimShareBonus(recordShare(state, { type: 'weekly', now: day1Late }), day1Late);
    expect(second.awarded).toBe(false);
    expect(second.amount).toBe(0);
    state = second.state;

    const summary = getShareSummary(state, day1Late);
    expect(summary.total).toBe(2);
    expect(summary.monthCount).toBe(2);
    expect(summary.bonusAvailable).toBe(false);

    const third = claimShareBonus(state, day2);
    expect(third.awarded).toBe(true);
    expect(getShareSummary(third.state, day2).bonusAvailable).toBe(false);
  });

  test('share method: Web Share on phones, clipboard + intent on desktop, download as the last resort', () => {
    expect(pickShareMethod({ canShareFiles: true, isMobile: true, canCopyImage: true })).toBe('web_share');
    expect(pickShareMethod({ canShareFiles: true, isMobile: false, canCopyImage: true })).toBe('clipboard_intent');
    expect(pickShareMethod({ canShareFiles: false, isMobile: true, canCopyImage: true })).toBe('clipboard_intent');
    expect(pickShareMethod({ canShareFiles: false, isMobile: false, canCopyImage: false })).toBe('download_intent');
  });

  test('unsolicited prompt: never while busy, at most once a day', () => {
    const state = defaultShareState();
    expect(evaluateSharePrompt(state, { now: NOW, busy: true })).toEqual({ show: false, reason: 'busy' });
    expect(evaluateSharePrompt(state, { now: NOW }).show).toBe(true);
    const shown = markPromptShown(state, NOW);
    expect(evaluateSharePrompt(shown, { now: new Date(2026, 11, 25, 22, 0, 0) })).toEqual({ show: false, reason: 'daily_limit' });
    expect(evaluateSharePrompt(shown, { now: new Date(2026, 11, 26, 9, 0, 0) }).show).toBe(true);
  });

  test('streak milestones are reported once', () => {
    const first = checkStreakMoment(defaultShareState(), { days: 3, hadActivityToday: true, now: NOW });
    expect(first.reached).toBe(true);
    expect(first.days).toBe(3);
    expect(checkStreakMoment(first.state, { days: 3, hadActivityToday: true, now: NOW }).reached).toBe(false);
    expect(checkStreakMoment(defaultShareState(), { days: 4, hadActivityToday: true, now: NOW }).reached).toBe(false);
    expect(checkStreakMoment(defaultShareState(), { days: 7, hadActivityToday: false, now: NOW }).reached).toBe(false);
  });

  test('result data is computed from the quiz session', () => {
    const questions = Array.from({ length: 20 }, (_, i) => ({ correctIndex: 1, domainId: (i % 2) + 1 }));
    const answers = questions.map((q, i) => (i < 15 ? 1 : 0));
    const exam = { id: 'saa-c03', code: 'SAA-C03', domains: [{ id: 1, title: 'Secure', jpTitle: 'セキュア' }, { id: 2, title: 'Resilient', jpTitle: '弾力性' }] };
    const data = buildResultShareData({ session: { examId: 'saa-c03', mode: 'mock', questions, answers, maxCombo: 6, totalXpEarned: 150 }, exam, locale: 'ja' });
    expect(data.correct).toBe(15);
    expect(data.total).toBe(20);
    expect(data.examCode).toBe('SAA-C03');
    expect(data.passPct).toBeUndefined(); // 合格ラインは、試験設定に値があるときだけ載せる
  });
});

// ─── ブラウザでの動作 ─────────────────────────────────────────

const TEST_MASCOT_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240"><circle cx="120" cy="120" r="96" fill="#ff9900"/><circle cx="88" cy="104" r="12" fill="#1a2334"/><circle cx="152" cy="104" r="12" fill="#1a2334"/></svg>';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const START_XP = 1240;

function seedState([locale, startXp]) {
  localStorage.setItem('asn_locale', locale);
  localStorage.setItem('asn_feedback_nudge_v1', 'dismissed');
  localStorage.setItem('asn_study_state_v1', JSON.stringify({
    schemaVersion: 2,
    profile: { name: 'テスト太郎' },
    xp: {
      total: startXp,
      week: { baseDay: '2026-12-25', baseIndex: 6, buckets: [40, 0, 120, 65, 210, 30, 85] },
      milestonesUnlocked: {},
      lastUrlAwardedDay: {},
      lastDailyFirstBonusDayByReason: {},
      recentActions: [],
    },
  }));
}

/** アプリを開く。時刻は固定し、マスコット画像は「無い」か「テスト用 SVG」に差し替える。 */
async function openApp(page, { locale = 'ja', mascot = false } = {}) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(seedState, [locale, START_XP]);
  await page.route('**/assets/mascot/**', (route) => (mascot
    ? route.fulfill({ contentType: 'image/svg+xml', body: TEST_MASCOT_SVG })
    : route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' })));
  await page.goto('/#saa', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__APP_READY__ === true, null, { timeout: 60000 });
  return errors;
}

async function waitForCard(page) {
  await expect(page.locator('#shareModal')).toBeVisible();
  await expect(page.locator('#sharePreviewImage')).toBeVisible({ timeout: 20000 });
}

const readJson = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), key);

test.describe('share dialog (browser)', () => {
  // Service Worker が動くと page.route がマスコット画像の取得を横取りできないため止める。
  test.use({ serviceWorkers: 'block' });
  test.beforeEach(() => {
    test.setTimeout(120000);
  });

  test('dashboard button opens the dialog and paints the card even when the mascot is missing', async ({ page }) => {
    const errors = await openApp(page, { mascot: false });
    await expect(page.locator('#tweetBtn .share-bonus-pill')).toHaveText(`+${SHARE_BONUS_XP} XP`);

    await page.click('#tweetBtn');
    await waitForCard(page);
    await expect(page.locator('#shareModalTitle')).toHaveText('学習記録をシェア');
    await expect(page.locator('#shareTabs [aria-selected="true"]')).toHaveCount(1);
    await expect(page.locator('#sharePostBtn')).toHaveText('Xで投稿する');
    await expect(page.locator('#shareBonusText')).toContainText(`+${SHARE_BONUS_XP} XP`);

    // 投稿テキスト: ハッシュタグとキャンペーン URL が入り、文字数カウンタが出る
    const text = await page.inputValue('#sharePostText');
    expect(text).toContain('#AWS');
    expect(text).toContain('utm_campaign=share-card');
    await expect(page.locator('#shareCounter')).toHaveText(new RegExp(`^${weightedLength(text)} / 280$`));

    // プレビューのキャンバスが空でないこと（数点の色が一色ではなく、不透明）
    const pixels = await page.evaluate(() => {
      const canvas = document.getElementById('sharePreviewCanvas');
      const ctx = canvas.getContext('2d');
      const points = [[40, 40], [600, 337], [1160, 40], [300, 300], [600, 645], [1100, 600], [200, 520], [900, 330]];
      return { size: [canvas.width, canvas.height], colors: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) };
    });
    expect(pixels.size).toEqual([1200, 675]);
    expect(pixels.colors.every((c) => c[3] === 255)).toBe(true);
    expect(new Set(pixels.colors.map((c) => c.slice(0, 3).join(','))).size).toBeGreaterThan(2);

    // 生の翻訳キーが画面に出ていないこと
    expect(await page.locator('#shareModal').innerText()).not.toMatch(/share\.[a-z]+\.[a-zA-Z]+/);
    expect(errors).toEqual([]);
  });

  test('saving produces a 1200x675 PNG and typing updates the counter', async ({ page }) => {
    await openApp(page, { mascot: true });
    await page.click('#tweetBtn');
    await waitForCard(page);
    const type = await page.getAttribute('#shareTabs [aria-selected="true"]', 'data-share-type');

    // プレビューに出ている画像そのもの（= 保存・共有される PNG）をページ内でデコードする
    const decoded = await page.evaluate(async () => {
      const blob = await (await fetch(document.getElementById('sharePreviewImage').src)).blob();
      const bitmap = await createImageBitmap(blob);
      return { width: bitmap.width, height: bitmap.height, type: blob.type };
    });
    expect(decoded).toEqual({ width: 1200, height: 675, type: 'image/png' });

    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#shareSaveBtn')]);
    expect(download.suggestedFilename()).toBe(`aws-study-${type}-2026-12-25.png`);
    const bytes = fs.readFileSync(await download.path());
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(bytes.readUInt32BE(16)).toBe(1200);
    expect(bytes.readUInt32BE(20)).toBe(675);
    await expect(page.locator('#shareStatus')).toBeVisible();
    await expect(page.locator('#shareStatusText')).toContainText(download.suggestedFilename());

    // 上限を超えると警告が出て、「元の文に戻す」で戻せる
    await page.fill('#sharePostText', 'あ'.repeat(141));
    await expect(page.locator('#shareCounter')).toHaveText('282 / 280');
    await expect(page.locator('#shareOverLimit')).toBeVisible();
    await page.click('#shareResetTextBtn');
    await expect(page.locator('#shareOverLimit')).toBeHidden();
    expect(await page.inputValue('#sharePostText')).toContain('#AWS');
  });

  test('desktop: copies the image, opens the X compose screen, and grants the bonus once a day', async ({ page }) => {
    await page.addInitScript(() => {
      window.__opened = [];
      window.open = (url) => {
        window.__opened.push(String(url));
        return null;
      };
      window.__clip = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          write: async (items) => {
            window.__clip.push(items.map((item) => Array.from(item.types)));
          },
          writeText: async (value) => {
            window.__clipText = value;
          },
        },
      });
      Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, value: () => false });
    });
    await openApp(page, { mascot: false });
    await page.click('#tweetBtn');
    await waitForCard(page);
    await expect(page.locator('#shareMethodHint')).toContainText(/Ctrl\+V|⌘\+V/);

    await page.click('#sharePostBtn');
    await expect(page.locator('#shareStatus')).toBeVisible();
    await expect(page.locator('#shareStatusText')).toContainText(/Ctrl\+V|⌘\+V/);
    await expect(page.locator('#shareStatusOpenBtn')).toBeVisible();

    const result = await page.evaluate(() => ({ opened: window.__opened, clip: window.__clip }));
    // clipboard.write は 1 回、渡した ClipboardItem は 1 件（PNG）
    expect(result.clip).toEqual([[['image/png']]]);
    expect(result.opened).toHaveLength(1);
    expect(result.opened[0].startsWith('https://x.com/intent/post?text=')).toBe(true);
    expect(new URL(result.opened[0]).searchParams.get('text')).toContain('#AWS');

    // ボーナス: 1 回目だけ XP が増える
    const share1 = await readJson(page, 'asn_share_v1');
    expect(share1.total).toBe(1);
    expect(share1.lastBonusDay).toBe('2026-12-25');
    expect(share1.bonusCount).toBe(1);
    const xp1 = (await readJson(page, 'asn_study_state_v1')).xp.total;
    expect(xp1).toBeGreaterThan(START_XP);
    await expect(page.locator('#shareBonus')).toHaveClass(/is-claimed/);
    await expect(page.locator('#tweetBtn .share-bonus-pill')).toBeHidden();

    await page.click('#shareCopyImageBtn');
    await expect(page.locator('#shareStatusText')).toContainText('画像をコピーしました');
    const share2 = await readJson(page, 'asn_share_v1');
    expect(share2.bonusCount).toBe(1);
    expect((await readJson(page, 'asn_study_state_v1')).xp.total).toBe(xp1);

    // テキストのコピー
    await page.click('#shareCopyTextBtn');
    await expect(page.locator('#shareStatusText')).toHaveText('テキストをコピーしました。');
    expect(await page.evaluate(() => window.__clipText)).toContain('#AWS');

    // 閉じるボタンで閉じる
    await page.click('#shareModal [data-close-modal="shareModal"]');
    await expect(page.locator('#shareModal')).toBeHidden();
  });

  test('phone: uses the Web Share API with the PNG file when canShare allows files', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      userAgent: IPHONE_UA,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__opened = [];
      window.open = (url) => {
        window.__opened.push(String(url));
        return null;
      };
      window.__shared = [];
      Object.defineProperty(Navigator.prototype, 'canShare', {
        configurable: true,
        value: (data) => Boolean(data && Array.isArray(data.files) && data.files.length > 0),
      });
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: async (data) => {
          window.__shared.push({
            files: (data.files || []).map((file) => ({ name: file.name, type: file.type, size: file.size })),
            text: data.text,
          });
        },
      });
    });
    try {
      const errors = await openApp(page, { locale: 'en', mascot: true });
      await page.click('#tweetBtn');
      await waitForCard(page);
      await expect(page.locator('#sharePostBtn')).toHaveText('Post on X');
      await expect(page.locator('#shareMethodHint')).toContainText('share sheet');

      await page.click('#sharePostBtn');
      await expect(page.locator('#shareStatusText')).toHaveText('Shared.');

      const result = await page.evaluate(() => ({ shared: window.__shared, opened: window.__opened }));
      expect(result.shared).toHaveLength(1);
      expect(result.shared[0].files).toHaveLength(1);
      expect(result.shared[0].files[0].type).toBe('image/png');
      expect(result.shared[0].files[0].name).toMatch(/^aws-study-[a-z]+-2026-12-25\.png$/);
      expect(result.shared[0].files[0].size).toBeGreaterThan(10000);
      expect(result.shared[0].text).toContain('#AWS');
      expect(result.opened).toEqual([]); // 共有シートで完結し、投稿画面は開かない
      expect((await readJson(page, 'asn_share_v1')).total).toBe(1);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('asn:share-request opens the requested card, and text-only posting remains when canvas is unavailable', async ({ page }) => {
    const errors = await openApp(page, { mascot: true });

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('asn:share-request', { detail: { type: 'streak', data: { days: 7, fresh: true } } }));
    });
    await waitForCard(page);
    await expect(page.locator('#shareTabs [aria-selected="true"]')).toHaveAttribute('data-share-type', 'streak');
    expect(await page.inputValue('#sharePostText')).toContain('7');

    // タブを切り替えると、カードと投稿テキストが替わる
    const before = await page.inputValue('#sharePostText');
    await page.click('#shareTabs [data-share-type="weekly"]');
    await waitForCard(page);
    await expect(page.locator('#shareTabs [aria-selected="true"]')).toHaveAttribute('data-share-type', 'weekly');
    expect(await page.inputValue('#sharePostText')).not.toBe(before);

    await page.keyboard.press('Escape');
    await expect(page.locator('#shareModal')).toBeHidden();

    // アーキテクチャ道場の結果: 模擬問題の結果とは混ざらず、シナリオ名と星が出る
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent('asn:share-request', {
        detail: { type: 'result', data: { kind: 'dojo', scenarioTitle: '止まらない 3 層 Web アプリ', stars: 3 } },
      }));
    });
    await waitForCard(page);
    await expect(page.locator('#shareTabs [aria-selected="true"]')).toHaveAttribute('data-share-type', 'result');
    const dojoText = await page.inputValue('#sharePostText');
    expect(dojoText).toContain('止まらない 3 層 Web アプリ');
    expect(dojoText).toContain('★★★');
    expect(dojoText.split('\n')[0]).not.toContain('%');

    await page.keyboard.press('Escape');
    await expect(page.locator('#shareModal')).toBeHidden();
    expect(errors).toEqual([]);

    // Canvas が使えない環境: ダイアログは開かず、これまでどおりテキストだけの投稿画面を開く
    await page.evaluate(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
      window.__opened = [];
      window.open = (url) => {
        window.__opened.push(String(url));
        return null;
      };
    });
    await page.click('#tweetBtn');
    await expect.poll(() => page.evaluate(() => window.__opened.length)).toBe(1);
    await expect(page.locator('#shareModal')).toBeHidden();
    expect(await page.evaluate(() => window.__opened[0])).toMatch(/intent\/(tweet|post)/);
  });
});
