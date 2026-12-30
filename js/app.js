import { getPublicExams, getExamById, resolveExamFromHash, getDomainIdOfTask } from './exams.js';
import { EXAM_SUCCESSIONS } from './data/exam-successions.js';
import { migrateStoredExamRecords } from './examMigration.js';
import { DEFAULT_EXAM_ID } from './config.js';
import { initApp } from './ui.js';
import { getLastExamId } from './storage.js';
import { initI18n, setLocale, getLocale, translateStaticElements } from './i18n.js';
import { getRegisteredLocaleCodes, nextLocale } from './localeRegistry.js';
import { loadContentOverlays } from './localeContent.js';
import { initGrowthAnalytics } from './analytics.js';
import { isHomeHash, pageVisit, startsAtHome } from './home.js';

function handleBootError(e) {
  // index.html のフォールバックバナーで表示する
  if (typeof window !== 'undefined') {
    window.__APP_BOOT_ERROR__ = e;
  }
  // eslint-disable-next-line no-console
  console.error(e);
}

async function loadLocales() {
  const base = import.meta.url ? new URL('.', import.meta.url).href : './js/';
  // Load every registered locale dictionary (js/localeRegistry.js) plus the
  // URL map. initI18n derives the supported set from these keys.
  const codes = getRegisteredLocaleCodes();
  const [dicts, urls] = await Promise.all([
    Promise.all(codes.map((code) => fetch(`${base}locales/${code}.json`).then((r) => r.json()))),
    fetch(`${base}locales/urls.json`).then((r) => r.json()),
  ]);
  const localeData = Object.fromEntries(codes.map((code, i) => [code, dicts[i]]));
  return { localeData, urls };
}

/**
 * Determine the initial exam: the URL hash, then the exam opened last time, then
 * DEFAULT_EXAM_ID. Without a hash the page starts at the list of all exams
 * (js/home.js); the exam is then only the one the header's tools refer to.
 */
function getInitialExamId() {
  const hash = location.hash.replace(/^#/, '');
  const resolved = resolveExamFromHash(hash);
  if (resolved) return resolved;
  try {
    // getExamById also finds the successor of an exam that has been replaced.
    return getExamById(getLastExamId()).id;
  } catch {
    return DEFAULT_EXAM_ID;
  }
}

async function boot() {
  // Initialize i18n before app to ensure t() is ready
  const { localeData, urls } = await loadLocales();
  initI18n(localeData, urls);
  translateStaticElements();
  initGrowthAnalytics();

  // Wire up the language toggle button
  const langBtn = document.getElementById('langToggleBtn');
  const langLabel = document.getElementById('langToggleLabel');
  if (langBtn) {
    // Set initial label
    if (langLabel) langLabel.textContent = getLocale().toUpperCase();
    langBtn.addEventListener('click', () => {
      const next = nextLocale(getLocale());
      setLocale(next);
      if (langLabel) langLabel.textContent = next.toUpperCase();
    });
  }

  // Learning records saved under a replaced exam version (sap-c02, dva-c02) move to
  // its successor before the UI reads them.
  migrateStoredExamRecords(EXAM_SUCCESSIONS, { domainOfTask: getDomainIdOfTask });

  const startAtHome = startsAtHome(pageVisit());
  const initialExamId = getInitialExamId();
  // Reopened with the hash of the last exam: the home view has none (js/home.js startsAtHome).
  if (startAtHome && !isHomeHash(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  // Content-overlay translations for the first render (no-op for ja / en and
  // for locales / exams without overlay files; failures leave English).
  await loadContentOverlays(getLocale(), ['common', initialExamId]).catch(() => false);

  const appApi = initApp({
    exams: getPublicExams(),
    getExamById,
    defaultExamId: initialExamId,
    startAtHome,
  });

  // Listen for hash changes to switch between the home view and the exams
  window.addEventListener('hashchange', () => {
    if (isHomeHash(location.hash)) {
      appApi?.showHome?.({ focus: true });
      return;
    }
    const hash = location.hash.replace(/^#/, '');
    const examId = resolveExamFromHash(hash);
    if (examId && appApi && appApi.setExam) {
      appApi.setExam(examId);
    }
  });

  return appApi;
}

const runBoot = () => boot().catch(handleBootError);

// DOM がまだ構築中の場合、要素取得前に init されてイベントが張られない事故を避ける
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', runBoot, { once: true });
} else {
  runBoot();
}
