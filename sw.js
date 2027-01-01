/*
 * Service Worker for AWS Study Navigator (PWA)
 *
 * 戦略:
 *  - App Shell (HTML / JS モジュール / manifest / ローカル vendor / アイコン) を
 *    インストール時にプリキャッシュする。js/app.js から静的に import されるモジュールは
 *    すべて APP_SHELL に入れる。試験データ (js/data/<試験>.js) は開いたときに読むが、
 *    オフラインでも使えるよう同じく入れる（tests/first-run.spec.mjs が確認する）。
 *  - fetch は same-origin の GET のみ stale-while-revalidate で処理する。
 *    キャッシュがあれば即返しつつ裏でネットワーク更新するため、オフラインでも動作し、
 *    オンライン時は次回アクセスで最新化される。
 *  - クロスオリジンの要求 (Google Analytics 等) は Service Worker で握らず、
 *    ブラウザ標準のネットワーク処理に委ねる。
 *  - CACHE_VERSION を上げると activate で旧キャッシュが削除され、更新が反映される。
 */

const CACHE_VERSION = 'v21';
const CACHE_NAME = `aws-study-nav-${CACHE_VERSION}`;

// スコープ (登録元ディレクトリ) を基準にした相対パス。
// GitHub Pages のサブディレクトリ配信でも動作するよう "./" 起点にする。
//
// OG 画像 (assets/og/*.png、各 ~100-130KB) は install 時のプリキャッシュから
// 意図的に除外している。SNS のクローラーが読むための画像で、アプリの画面では
// 使わないため (refs #80)。実行時に要求された画像は fetch の
// stale-while-revalidate で都度キャッシュされる。
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './js/app.js',
  './js/ai.js',
  './js/aiErrors.js',
  './js/aiScheduler.js',
  './js/analytics.js',
  './js/caseLessons.js',
  './js/caseLessonsUi.js',
  './js/chat.js',
  './js/config.js',
  './js/exams.js',
  './js/examFiles.js',
  './js/data/exam-outlines.js',
  './js/cards.js',
  // 試験データ: js/exams.js が起動時にすべて読み込む（オフラインでの起動に必要）。
  './js/data/aib-c01.js',
  './js/data/aif-c01.js',
  './js/data/aip-c01.js',
  './js/data/ans-c01.js',
  './js/data/clf-c02.js',
  './js/data/dea-c01.js',
  './js/data/dop-c02.js',
  './js/data/dva-c03.js',
  './js/data/mla-c01.js',
  './js/data/mla-c02.js',
  './js/data/saa-c03.js',
  './js/data/sap-c03.js',
  './js/data/scs-c03.js',
  './js/data/soa-c03.js',
  './js/data/common-defaults.js',
  './js/data/common-steps.js',
  './js/data/daily-challenge.js',
  './js/data/offline-exam-bank.js',
  // ケースカード: 試験ごとに、必要になったときに読み込む。
  './js/data/cards/aib-c01.js',
  './js/data/cards/aif-c01.js',
  './js/data/cards/aip-c01.js',
  './js/data/cards/ans-c01.js',
  './js/data/cards/clf-c02.js',
  './js/data/cards/dea-c01.js',
  './js/data/cards/dop-c02.js',
  './js/data/cards/dva-c03.js',
  './js/data/cards/mla-c01.js',
  './js/data/cards/mla-c02.js',
  './js/data/cards/saa-c03.js',
  './js/data/cards/sap-c03.js',
  './js/data/cards/scs-c03.js',
  './js/data/cards/soa-c03.js',
  './js/dailyHub.js',
  './js/dailyQuestion.js',
  './js/dailyRitual.js',
  './js/dailyStore.js',
  './js/data/changelog.js',
  './js/data/dojo-catalog.js',
  // 道場の問題: 開いたときに読み込む（オフラインでも遊べるよう入れておく）。
  './js/data/dojo/shared.js',
  './js/data/dojo/static-global.js',
  './js/data/dojo/ha-web.js',
  './js/data/dojo/read-heavy.js',
  './js/data/dojo/video-upload.js',
  './js/data/dojo/live-score.js',
  './js/data/dojo/live-stream.js',
  './js/data/dojo/serverless-api.js',
  './js/data/dojo/async-orders.js',
  './js/data/dojo/event-fanout.js',
  './js/data/dojo/order-and-notify.js',
  './js/data/dojo/long-report.js',
  './js/data/dojo/saga-booking.js',
  './js/data/dojo/bulk-files.js',
  './js/data/dojo/ranking.js',
  './js/data/dojo/lambda-rdb.js',
  './js/data/dojo/product-search.js',
  './js/data/dojo/flash-sale-stock.js',
  './js/data/dojo/saas-tenant-data.js',
  './js/data/dojo/file-server.js',
  './js/data/dojo/server-move.js',
  './js/data/dojo/db-migration.js',
  './js/data/dojo/member-system.js',
  './js/data/dojo/cart-peak.js',
  './js/data/dojo/backup-vault.js',
  './js/data/dojo/static-stability.js',
  './js/data/dojo/slow-dependency.js',
  './js/data/dojo/dr-region.js',
  './js/data/dojo/az-brownout.js',
  './js/data/dojo/cells.js',
  './js/data/dojo/core-banking-region.js',
  './js/data/dojo/multi-account.js',
  './js/data/dojo/ops-access.js',
  './js/data/dojo/vendor-access.js',
  './js/data/dojo/workforce-access.js',
  './js/data/dojo/ddos-flood.js',
  './js/data/dojo/compromised-ec2.js',
  './js/data/dojo/data-perimeter.js',
  './js/data/dojo/vpc-egress.js',
  './js/data/dojo/saas-privatelink.js',
  './js/data/dojo/global-udp.js',
  './js/data/dojo/hybrid-dns.js',
  './js/data/dojo/hybrid-network.js',
  './js/data/dojo/central-inspection.js',
  './js/data/dojo/overlapping-cidr.js',
  './js/data/dojo/log-analytics.js',
  './js/data/dojo/zero-etl.js',
  './js/data/dojo/cdc-lake.js',
  './js/data/dojo/stream-event-time.js',
  './js/data/dojo/usage-metering.js',
  './js/data/dojo/rag-support.js',
  './js/data/dojo/infer-heavy.js',
  './js/data/dojo/llm-cost.js',
  './js/data/dojo/model-release.js',
  './js/data/dojo/agent-approval.js',
  './js/data/dojo/batch-spot.js',
  './js/data/dojo/s3-tiering.js',
  './js/data/dojo/safe-deploy.js',
  './js/data/dojo/golden-image.js',
  './js/data/dojo/alarm-noise.js',
  './js/data/dojo/pipeline-accounts.js',
  './js/data/exam-lifecycle.js',
  './js/data/exam-successions.js',
  './js/data/migrations/dva-c02-to-dva-c03.js',
  './js/data/migrations/sap-c02-to-sap-c03.js',
  './js/data/feature-poll.js',
  './js/dojoEngine.js',
  './js/dojoProgress.js',
  './js/dojoUi.js',
  './js/dashboardLayout.js',
  './js/examBatchChain.js',
  './js/examGenerator.js',
  './js/examJudge.js',
  './js/examLifecycle.js',
  './js/examMigration.js',
  './js/examPipeline.js',
  './js/examStyle.js',
  './js/examSets.js',
  './js/examSchedule.js',
  './js/feedbackApi.js',
  './js/gemini.js',
  './js/geminiBatch.js',
  './js/home.js',
  './js/homeScene.js',
  './js/i18n.js',
  './js/leaderboard.js',
  './js/leaderboardUi.js',
  './js/learningEvents.js',
  './js/localeContent.js',
  './js/localeRegistry.js',
  './js/markdown.js',
  './js/mascot.js',
  './js/mascotColor.js',
  './js/mascotItems.js',
  './js/wardrobe.js',
  './js/milestones.js',
  './js/missions.js',
  './js/openai.js',
  './js/promptGate.js',
  './js/pulse.js',
  './js/pulseUi.js',
  './js/push.js',
  './js/pushMessage.js',
  './js/pushUi.js',
  './js/quiz.js',
  './js/resumeExam.js',
  './js/quizCsv.js',
  './js/resourceSearch.js',
  './js/roadmapTaskStatement.js',
  './js/shareCard.js',
  './js/shareLogic.js',
  './js/shareUi.js',
  './js/storage.js',
  './js/studyPack.js',
  './js/ui.js',
  './js/utils.js',
  './js/votes.js',
  './js/locales/en.json',
  './js/locales/ja.json',
  './js/locales/ko.json',
  './js/locales/zh-CN.json',
  './js/locales/zh-TW.json',
  './js/locales/fr.json',
  './js/locales/de.json',
  './js/locales/es.json',
  './js/locales/it.json',
  './js/locales/pt-BR.json',
  './js/locales/id.json',
  './js/locales/urls.json',
  // Content-overlay manifest (#197). The overlay files themselves are cached on
  // first use by stale-while-revalidate (only the active locale's are fetched).
  './js/data/i18n/index.json',
  './assets/a11y.css',
  './assets/home.css',
  './assets/home-scene.css',
  './assets/lessons.css',
  './assets/share.css',
  './assets/daily.css',
  './assets/dashboard.css',
  './assets/tailwind.css',
  './assets/pulse.css',
  './assets/dojo.css',
  './assets/push.css',
  './assets/vendor/fontawesome/fontawesome.min.css',
  './assets/vendor/fontawesome/fa-solid-900.woff2',
  './assets/vendor/fontawesome/fa-regular-400.woff2',
  './assets/vendor/inter/inter.css',
  './assets/vendor/inter/inter-latin-wght-normal.woff2',
  './assets/vendor/chart.min.js',
  './assets/vendor/marked.min.js',
  './assets/vendor/purify.min.js',
  './assets/icon.svg',
  './assets/icon-maskable.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/apple-touch-icon.png',
  './assets/favicon.svg',
  './assets/favicon-32.png',
  './assets/notification-badge.png',
  './assets/notification-icon.png',
  './assets/mascot.css',
  './assets/mascot/mascot-idle.svg',
  './assets/mascot/mascot-happy.svg',
  './assets/mascot/mascot-cheer.svg',
  './assets/mascot/mascot-think.svg',
  './assets/mascot/mascot-sleepy.svg',
  './assets/mascot/mascot-wave.svg',
  './assets/mascot/mascot-oops.svg',
  './assets/mascot/mascot-proud.svg',
  './assets/mascot/mascot-sage.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // 個々の失敗が install 全体を失敗させないよう、1件ずつ追加する。
      await Promise.all(
        APP_SHELL.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {
            /* 取得失敗は無視 (オフライン初回等) */
          })
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('aws-study-nav-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // GET 以外や same-origin 以外 (CDN 等) は SW で処理しない。
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(staleWhileRevalidate(event));
});

async function staleWhileRevalidate(event) {
  const { request } = event;
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  // no-cache: 更新の確認でブラウザの HTTP キャッシュ（GitHub Pages は 10 分）を使わない。
  // 使うと、公開の直後に新旧のモジュールが混ざって保存され、次の起動に失敗することがある。
  const networkFetch = fetch(request, { cache: 'no-cache' })
    .then((response) => {
      // 正常なレスポンスのみキャッシュを更新する。
      if (response && response.ok && response.type === 'basic') {
        event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    // 裏で更新しつつキャッシュを即返す。更新が終わるまで SW を止めさせない。
    event.waitUntil(networkFetch);
    return cached;
  }

  const network = await networkFetch;
  if (network) return network;

  // ナビゲーション要求のオフラインフォールバックとして index.html を返す。
  if (request.mode === 'navigate') {
    const shell = await cache.match('./index.html');
    if (shell) return shell;
  }

  return Response.error();
}

// ─── 学習リマインダーのプッシュ通知（issue #107） ─────────────────
// 送る側は infra/feedback/src/pushSender.mjs、設定の画面は js/push.js と js/pushUi.js。

// js/push.js が書く控え（Service Worker からは localStorage が読めないため）。名前は js/push.js と同じ。
const PUSH_STASH_CACHE = 'asn-push';
const PUSH_STASH_URL = './push-registration.json';

async function readPushStash() {
  try {
    const cache = await caches.open(PUSH_STASH_CACHE);
    const response = await cache.match(PUSH_STASH_URL);
    return (response && (await response.json())) || {};
  } catch {
    return {};
  }
}

function parsePushData(data) {
  try {
    const value = data && data.json();
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}

const pushText = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

// 端末に文面の控えがないとき（この版を入れてからまだサイトを開いていない、など）の文面。
const DEFAULT_REMINDER = {
  ja: { title: 'AWS認定：今日の1問に正解で+10 XP', body: 'まとめて学ぶより、毎日少しずつのほうが記憶に残りやすくなります。' },
  en: { title: "AWS certification: +10 XP for today's question", body: 'A little every day stays in memory better than one long session.' },
};

/** 学習リマインダーの文面。連続日数や XP はサーバーに送らないので、js/push.js が控えた文から選ぶ。 */
function reminderText(stash, lang) {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const saved = stash.messages && stash.messages[day];
  if (saved && pushText(saved.title, 80)) return { title: saved.title, body: saved.body, lang: pushText(stash.lang, 10) || lang };
  return { ...DEFAULT_REMINDER[lang], lang };
}

/**
 * 保存済みの画像を data: URL にする。通知の画像は表示する瞬間に読み込まれ、省電力中などで
 * 読み込めないと、Android の Chrome はサイトのアドレスの頭文字（K）を代わりに出す。
 */
async function pushImage(path) {
  const url = new URL(path, self.registration.scope).href;
  try {
    const response = await (await caches.open(CACHE_NAME)).match(path);
    if (!response || !response.ok) return url;
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `data:image/png;base64,${btoa(binary)}`;
  } catch {
    return url;
  }
}

self.addEventListener('push', (event) => {
  event.waitUntil(showPush(parsePushData(event.data)));
});

// 中身が読めなくても必ず表示する。表示しないと、ブラウザが通知の許可を取り消すことがある。
async function showPush(data) {
  const type = pushText(data.type, 40).replace(/[^a-z0-9-]/g, '') || 'notice';
  const lang = data.lang === 'ja' ? 'ja' : 'en';
  const text = type === 'study-reminder' ? reminderText(await readPushStash(), lang) : { title: data.title, body: data.body, lang };
  const [icon, badge] = await Promise.all([pushImage('./assets/notification-icon.png'), pushImage('./assets/notification-badge.png')]);
  await self.registration.showNotification(pushText(text.title, 80) || 'AWS Study Navigator', {
    body: pushText(text.body, 200),
    lang: text.lang,
    icon,
    badge,
    tag: `asn-${type}`, // 同じ種類の古い通知は置き換える（たまらないように）
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openApp());
});

// 開いているタブがあればそこへ戻るだけにする（問題を解いている途中かもしれない）。
// なければ、最後に開いていた試験を開く。行き先は通知の中身からは決めない。
async function openApp() {
  const scope = new URL(self.registration.scope);
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const apps = windows.filter((client) => {
    const url = new URL(client.url);
    return url.origin === scope.origin && [scope.pathname, `${scope.pathname}index.html`].includes(url.pathname);
  });
  const open = apps.find((client) => client.visibilityState === 'visible') || apps[0];
  if (open) {
    try {
      return await open.focus();
    } catch {
      /* 前面に出せないときは、新しく開く */
    }
  }
  const exam = pushText((await readPushStash()).exam, 32);
  return self.clients.openWindow(new URL(/^[a-z0-9-]+$/.test(exam) ? `./?utm_medium=reminder#${exam}` : './', scope).href);
}

// ブラウザが通知の宛先を取り替えたとき。サイトが開かれるのを待たずに登録し直す。
// 失敗しても、次にサイトを開いたときに js/push.js が登録し直す。
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(renewPushRegistration(event).catch(() => {}));
});

async function renewPushRegistration(event) {
  const { url, body } = await readPushStash();
  if (!url || !body) return;
  const subscription =
    event.newSubscription ||
    (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: body.key }));
  const { endpoint, keys } = subscription.toJSON();
  await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ ...body, subscription: { endpoint, keys } }),
  });
}
