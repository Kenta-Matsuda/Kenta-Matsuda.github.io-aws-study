import { PUBLIC_EXAM_IDS } from './config.js';
import { EXAM_SUCCESSIONS } from './data/exam-successions.js';
import { resolveCurrentExamId } from './examMigration.js';

import { EXAM_OUTLINES } from './data/exam-outlines.js';
import { loadExamFile } from './examFiles.js';

/**
 * Every exam. At first an exam holds only its outline (names, domains, task titles);
 * `loadExam` fills the same object with the full study content (js/data/<exam>.js).
 * The content fields are empty until then, so code that reads them finds nothing
 * instead of failing.
 */
export const ALL_EXAMS = EXAM_OUTLINES.map((outline) => ({
  ...outline,
  steps: [],
  domains: outline.domains.map((domain) => ({
    ...domain,
    description: '',
    descriptionEn: '',
    tasks: domain.tasks.map((task) => ({
      ...task, description: [], descriptionEn: [], knowledge: [], knowledgeEn: [], resources: [],
    })),
  })),
}));

const loadedExams = new Map(); // examId -> Promise
const readyExams = new Set();

/** Load the study content of one exam. Repeated calls share one request; a failed one can be tried again. */
export async function loadExam(examId) {
  const exam = getExamById(examId);
  if (!loadedExams.has(exam.id)) {
    loadedExams.set(exam.id, loadExamFile(exam.id).then(
      (content) => { readyExams.add(exam.id); return Object.assign(exam, content); },
      (error) => { loadedExams.delete(exam.id); throw error; },
    ));
  }
  return loadedExams.get(exam.id);
}

/** Whether `loadExam` has finished for this exam. */
export function isExamLoaded(examId) {
  return readyExams.has(getExamById(examId).id);
}

/** Load every exam: for the search and the exports that go across exams, and for scripts and tests. */
export function loadAllExams() {
  return Promise.all(ALL_EXAMS.map((exam) => loadExam(exam.id)));
}

/**
 * Exam categories with display order.
 * Each category contains exam IDs belonging to that level.
 */
export const EXAM_CATEGORIES = [
  {
    id: 'foundational',
    labelJa: 'Foundational',
    labelEn: 'Foundational',
    icon: 'fas fa-seedling',
    examIds: ['clf-c02', 'aif-c01'],
  },
  {
    id: 'associate',
    labelJa: 'Associate',
    labelEn: 'Associate',
    icon: 'fas fa-user-graduate',
    examIds: ['saa-c03', 'dva-c03', 'soa-c03', 'mla-c02', 'mla-c01', 'dea-c01'],
  },
  {
    id: 'professional',
    labelJa: 'Professional',
    labelEn: 'Professional',
    icon: 'fas fa-award',
    examIds: ['sap-c03', 'dop-c02', 'aip-c01'],
  },
  {
    id: 'specialty',
    labelJa: 'Specialty',
    labelEn: 'Specialty',
    icon: 'fas fa-star',
    examIds: ['ans-c01', 'scs-c03'],
  },
  {
    id: 'business',
    labelJa: 'Business',
    labelEn: 'Business',
    icon: 'fas fa-briefcase',
    examIds: ['aib-c01'],
  },
];

/**
 * Short hash code to exam ID mapping for URL routing.
 * e.g. #clf -> clf-c02, #saa -> saa-c03
 *
 * A short code always points at the version that can be taken now or next
 * (`#mla` -> MLA-C02). An older version that is still listed is reached by its
 * full ID (`#mla-c01`); a version that left the site (`#sap-c02`) is redirected
 * to its successor by `resolveExamFromHash`.
 */
export const EXAM_HASH_MAP = {
  'clf': 'clf-c02',
  'aif': 'aif-c01',
  'saa': 'saa-c03',
  'sap': 'sap-c03',
  'ans': 'ans-c01',
  'dva': 'dva-c03',
  'mla': 'mla-c02',
  'dea': 'dea-c01',
  'soa': 'soa-c03',
  'dop': 'dop-c02',
  'aip': 'aip-c01',
  'scs': 'scs-c03',
  'aib': 'aib-c01',
};

/** Reverse map: exam ID -> hash code */
export const EXAM_ID_TO_HASH = Object.fromEntries(
  Object.entries(EXAM_HASH_MAP).map(([hash, id]) => [id, hash])
);

const EXAM_BY_ID = new Map(ALL_EXAMS.map((e) => [e.id, e]));

/**
 * The current exam ID for an ID that may belong to a replaced version
 * (`sap-c02` -> `sap-c03`). IDs that are not in js/data/exam-successions.js are
 * returned unchanged.
 * @param {string} examId
 * @returns {string}
 */
export function toCurrentExamId(examId) {
  return resolveCurrentExamId(examId, EXAM_SUCCESSIONS);
}

/**
 * Look up an exam. The ID of a replaced version resolves to its successor, so
 * links, saved sets and history written before the switch keep working.
 */
export function getExamById(examId) {
  const exam = EXAM_BY_ID.get(examId) || EXAM_BY_ID.get(toCurrentExamId(examId));
  if (!exam) throw new Error(`Unknown examId: ${examId}`);
  return exam;
}

/**
 * The domain a task belongs to (`'2.3'` -> 2), or null. Used when learning
 * records move to a successor exam (js/examMigration.js).
 * @param {string} examId
 * @param {string} taskId
 * @returns {number|string|null}
 */
export function getDomainIdOfTask(examId, taskId) {
  const exam = EXAM_BY_ID.get(toCurrentExamId(examId));
  if (!exam || taskId == null || taskId === '') return null;
  for (const domain of Array.isArray(exam.domains) ? exam.domains : []) {
    if ((domain.tasks || []).some((task) => String(task.id) === String(taskId))) return domain.id;
  }
  return null;
}

export function getPublicExams() {
  return PUBLIC_EXAM_IDS.map(getExamById);
}

/**
 * Resolve the category/level label for an exam ID.
 * Null-safe: returns null when examId is falsy or does not belong to any category.
 * @param {string} examId
 * @returns {{ id: string, labelJa: string, labelEn: string } | null}
 */
export function getExamCategoryLabel(examId) {
  if (!examId) return null;
  const category = EXAM_CATEGORIES.find((c) => c.examIds.includes(examId));
  if (!category) return null;
  return { id: category.id, labelJa: category.labelJa, labelEn: category.labelEn };
}

/**
 * Resource group keys inside `js/data/*.js` that point at AWS's own primary
 * sources for an exam's identity (official exam page / official exam guide).
 * Order matters: the exam guide is the most authoritative document for
 * existence, official name, exam code, domains and weightings.
 */
const AUTHORITATIVE_RESOURCE_KEYS = ['guide', 'official-page'];

/** Hosts accepted as AWS primary sources (keeps arbitrary URLs out of tool calls). */
const AWS_PRIMARY_SOURCE_HOSTS = [
  'docs.aws.amazon.com',
  'aws.amazon.com',
  'd1.awsstatic.com',
];

function isAwsPrimarySourceUrl(url) {
  try {
    const { protocol, hostname } = new URL(String(url));
    if (protocol !== 'https:') return false;
    return AWS_PRIMARY_SOURCE_HOSTS.some((h) => hostname === h || hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/**
 * Collect the AWS official (primary source) URLs declared for an exam in
 * `js/data/*.js` – the official exam guide and the official exam page.
 *
 * These are the URLs handed to the model so it can verify facts about the exam
 * itself (existence, official name, exam code, scope) against AWS documentation
 * instead of relying on its internal knowledge.
 *
 * Null-safe: returns an empty array for a falsy or unknown exam ID.
 *
 * @param {string} examId
 * @param {{ locale?: string }} [opts]
 * @returns {Array<{ key: string, title: string, url: string }>}
 */
export function getExamOfficialRefs(examId, { locale = 'ja' } = {}) {
  if (!examId) return [];

  let exam;
  try {
    exam = getExamById(examId);
  } catch {
    return [];
  }

  const refs = [];
  const seenUrls = new Set();

  for (const key of AUTHORITATIVE_RESOURCE_KEYS) {
    const items = [];
    for (const step of Array.isArray(exam.steps) ? exam.steps : []) {
      for (const group of Array.isArray(step?.resources) ? step.resources : []) {
        if (group?.key !== key) continue;
        for (const item of Array.isArray(group?.items) ? group.items : []) {
          if (item) items.push(item);
        }
      }
    }
    if (!items.length) continue;

    // Prefer the explicitly recommended entry, otherwise the first one.
    const preferred = items.find((i) => i.recommend === true) || items[0];
    const url =
      locale !== 'ja'
        ? preferred.urlEn || preferred.url
        : preferred.url || preferred.urlEn;
    if (!url || seenUrls.has(url) || !isAwsPrimarySourceUrl(url)) continue;

    seenUrls.add(url);
    refs.push({
      key,
      title: (locale !== 'ja' ? preferred.titleEn || preferred.title : preferred.title) || url,
      url,
    });
  }

  return refs;
}

/**
 * Matches AWS service names that appear in the exam data text, e.g.
 * "Amazon Bedrock", "Amazon SageMaker AI", "Amazon Quick", "AWS Glue".
 * The trailing group greedily captures multi-word service names
 * (proper-cased words or ALL-CAPS acronyms) that follow the "Amazon"/"AWS" prefix.
 */
const AWS_SERVICE_NAME_RE = /\b(?:Amazon|AWS)(?:\s+(?:[A-Z][A-Za-z0-9]*(?:-[A-Z][A-Za-z0-9]*)*|[A-Z]{2,}))+/g;

/** Name prefixes that are programs/frameworks/marketing, not AWS services, filtered out. */
const NON_SERVICE_FRAGMENTS = [
  'AWS Certified',
  'AWS Certification',
  'AWS Training',
  'AWS Skill Builder',
  'AWS Cloud Adoption Framework',
  'AWS CAF',
  'AWS Well',
  'AWS Well-Architected',
  'AWS Blog',
  'AWS Black Belt',
  'AWS Decision',
  'AWS Executive',
  'AWS Enterprise',
  'AWS Partner',
  'AWS Partners',
  'AWS Security Best Practices',
  'AWS Security Reference Architecture',
  'AWS SRA',
  'AWS Compliance Programs',
  'AWS Global Infrastructure',
  'AWS Cloud Practitioner',
  'AWS Cloud Economics',
  'AWS Pricing Works',
  'AWS Environment',
  'AWS Generative AI',
  'AWS Database Services',
  'AWS Network Infrastructure',
  'AWS AI Practitioner',
  'AWS AI Service Card',
  'AWS AI Service Cards',
  'AWS Service Terms',
  'AWS Chief',
  'Amazon Builders',
];

/**
 * Last words that mark a blog, guidance series, programme or document rather
 * than a service ("AWS Machine Learning Blog", "AWS Prescriptive Guidance",
 * "AWS Generative AI Model Agility Solution"), filtered out.
 */
const NON_SERVICE_LAST_WORDS = new Set([
  'Blog', 'Blogs', 'Guidance', 'Solution', 'Solutions', 'Library', 'Insights', 'Lens',
  'Framework', 'Podcast', 'Report', 'Seminar', 'Workshop', 'Workshops', 'Whitepaper', 'Strategists',
  'Essentials', 'Options',
]);

/**
 * Trailing words that name a document about a service rather than the service
 * itself ("AWS Lambda Developer Guide", "Amazon Bedrock API Reference",
 * "Amazon Cognito Basics"). They are stripped so these collapse into the
 * service name instead of using up keyword slots.
 */
const DOC_SUFFIX_WORDS = new Set([
  'Guide', 'Guides', 'Guidelines', 'Reference', 'User', 'Developer', 'Administration', 'Administrator',
  'API', 'Basics', 'Basic', 'Advanced', 'Fundamentals', 'Introduction', 'Overview', 'Part', 'Session',
  'Sessions', 'Best', 'Practices', 'Tutorial', 'Tutorials', 'Documentation', 'Pricing', 'Deep', 'Dive',
  'Layer', 'Strategies', 'Strategy', 'Pattern', 'Patterns', 'Design', 'Observability', 'Blue', 'Caching',
  'Implementation', 'DeepDive', 'Development', 'LLMs',
  // Title-case connectives left at the end when a heading continues past the name.
  'Using', 'With', 'And', 'Or', 'For', 'From', 'On', 'In', 'To', 'Via', 'At', 'By', 'Into', 'Across',
  'Through', 'Without',
]);

/** Names the matcher cuts short at a digit or hyphen, mapped to the full service name. */
const SERVICE_NAME_ALIASES = new Map([
  ['Amazon Route', 'Amazon Route 53'],
  ['AWS Route', 'Amazon Route 53'],
  ['AWS Site', 'AWS Site-to-Site VPN'],
  ['AWS Step', 'AWS Step Functions'],
  ['Amazon Redshift Database', 'Amazon Redshift'],
]);

/** Exact names that are too generic to be a specific service, filtered out. */
const NON_SERVICE_EXACT = new Set([
  'Amazon Web Services',
  'AWS Cloud',
  'AWS Services',
  'AWS AI Services',
  'AWS Compliance',
  'AWS Responsible AI',
  'AWS Responsible AI Resources',
  'AWS Identity',
  'AWS Regions',
  'AWS SDKs',
  'AWS Solutions',
  'AWS Overview',
  'AWS Account',
  'AWS Accounts',
  'AWS Documentation',
  'AWS AI',
  'Amazon AI',
  'AWS RAG',
  'Amazon Managed Service',
]);

const isNonServiceName = (name) =>
  NON_SERVICE_EXACT.has(name) ||
  NON_SERVICE_LAST_WORDS.has(name.split(' ').pop()) ||
  NON_SERVICE_FRAGMENTS.some((frag) => name === frag || name.startsWith(`${frag} `));

/** Strip trailing document words, keeping at least the prefix and one word. */
function toServiceName(name) {
  const words = name.split(' ');
  const isSuffix = (w) => DOC_SUFFIX_WORDS.has(w) || /^Part\d+$/.test(w);
  while (words.length > 2 && isSuffix(words[words.length - 1])) words.pop();
  const joined = words.join(' ');
  return SERVICE_NAME_ALIASES.get(joined) || joined;
}

/** Upper bound on injected keywords so the system prompt stays compact. */
const MAX_SERVICE_KEYWORDS = 25;

/**
 * Collect the in-scope AWS service names referenced by an exam's data
 * (`js/data/*.js`) so they can be injected into the chat system prompt as
 * grounding context. This surfaces the exam guide's target-service list to the
 * model, which matters for services that are newer than the model's training
 * cutoff (e.g. Amazon Quick, released 2026) and would otherwise be misidentified.
 *
 * Service names are harvested from the human-readable text of the exam
 * definition (step/domain/task `knowledge` bullets and resource notes/titles),
 * matched against the "Amazon …" / "AWS …" naming convention, de-duplicated,
 * and capped so the prompt stays compact. Program/exam names such as
 * "AWS Certified …" are excluded.
 *
 * Null-safe: returns an empty array for a falsy or unknown exam ID.
 *
 * @param {string} examId
 * @param {{ locale?: string }} [opts]
 * @returns {string[]} de-duplicated AWS service names, in first-seen order
 */
export function getExamServiceKeywords(examId, { locale = 'ja' } = {}) {
  if (!examId) return [];

  let exam;
  try {
    exam = getExamById(examId);
  } catch {
    return [];
  }

  const preferEn = locale !== 'ja';
  const seen = new Set();
  const keywords = [];

  const harvest = (value) => {
    if (typeof value !== 'string' || keywords.length >= MAX_SERVICE_KEYWORDS) return;
    const matches = value.match(AWS_SERVICE_NAME_RE);
    if (!matches) return;
    // A heading like "Amazon ECS Using AWS CloudFormation" holds two names.
    const parts = matches.flatMap((m) => m.trim().split(/\s+(?=(?:Amazon|AWS)\s)/));
    for (const raw of parts) {
      if (isNonServiceName(raw)) continue;
      const name = toServiceName(raw);
      if (isNonServiceName(name)) continue;
      if (seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      keywords.push(name);
      if (keywords.length >= MAX_SERVICE_KEYWORDS) return;
    }
  };

  // Prefer the locale-specific field, falling back to the other locale.
  const harvestPair = (obj, jaKey, enKey) => {
    if (!obj) return;
    const primary = preferEn ? obj[enKey] : obj[jaKey];
    const fallback = preferEn ? obj[jaKey] : obj[enKey];
    for (const field of [primary, fallback]) {
      if (Array.isArray(field)) field.forEach(harvest);
      else harvest(field);
    }
  };

  const harvestResources = (resources) => {
    for (const group of Array.isArray(resources) ? resources : []) {
      for (const item of Array.isArray(group?.items) ? group.items : []) {
        harvestPair(item, 'note', 'noteEn');
        harvestPair(item, 'title', 'titleEn');
      }
    }
  };

  for (const step of Array.isArray(exam.steps) ? exam.steps : []) {
    harvestPair(step, 'knowledge', 'knowledgeEn');
    harvestResources(step?.resources);
  }
  for (const domain of Array.isArray(exam.domains) ? exam.domains : []) {
    for (const task of Array.isArray(domain?.tasks) ? domain.tasks : []) {
      harvestPair(task, 'knowledge', 'knowledgeEn');
      harvestResources(task?.resources);
    }
  }

  return keywords;
}

/**
 * Resolve a URL hash (without #) to an exam ID.
 * Supports both short codes (clf) and full IDs (clf-c02).
 */
export function resolveExamFromHash(hash) {
  if (!hash) return null;
  const normalized = hash.toLowerCase().replace(/^#/, '');
  // Special: beginner guide
  if (normalized === 'beginner') return '__beginner__';
  // Try short code first
  if (EXAM_HASH_MAP[normalized]) return EXAM_HASH_MAP[normalized];
  // Try full exam ID
  if (EXAM_BY_ID.has(normalized)) return normalized;
  // A replaced version (#sap-c02) opens its successor
  const current = toCurrentExamId(normalized);
  if (current !== normalized && EXAM_BY_ID.has(current)) return current;
  return null;
}
