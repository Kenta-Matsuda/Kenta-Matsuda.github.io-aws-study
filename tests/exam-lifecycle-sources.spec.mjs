import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAM_LIFECYCLE } from '../js/data/exam-lifecycle.js';
import { getExamOfficialRefs, loadAllExams } from '../js/exams.js';

await loadAllExams(); // js/exams.js starts with the outlines only

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function urls(examId) {
  return EXAM_LIFECYCLE[examId].sources.flatMap((source) => [source.url, source.urlEn]);
}

test.describe('current exam guide sources', () => {
  test('SAP-C03 and DVA-C03 are the current versions: their guides are the study data\'s own links', () => {
    // The lifecycle entries were removed when the site switched to the new exam IDs.
    expect(EXAM_LIFECYCLE['sap-c02']).toBeUndefined();
    expect(EXAM_LIFECYCLE['dva-c02']).toBeUndefined();
    expect(EXAM_LIFECYCLE['sap-c03']).toBeUndefined();
    expect(EXAM_LIFECYCLE['dva-c03']).toBeUndefined();
    const guideUrls = (id) => getExamOfficialRefs(id, { locale: 'en' }).map((ref) => ref.url).join(' ');
    expect(guideUrls('sap-c03')).toContain('solutions-architect-professional-03');
    expect(guideUrls('dva-c03')).toContain('developer-associate-03');
  });

  test('MLA-C02 guide, comparison and the schedule announcement are linked from both MLA versions', () => {
    for (const id of ['mla-c01', 'mla-c02']) {
      expect(urls(id)).toContain('https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/machine-learning-engineer-associate-02.html');
      expect(urls(id)).toContain('https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/mla-02-comparison.html');
      expect(urls(id)).toContain('https://aws.amazon.com/blogs/training-and-certification/september-2026-new-offerings/');
      expect(EXAM_LIFECYCLE[id].verifiedAt).toBe('2026-12-24');
    }
  });

  test('the ANS-C01 retirement date was re-checked against the primary source', () => {
    expect(EXAM_LIFECYCLE['ans-c01'].verifiedAt).toBe('2026-12-24');
    expect(urls('ans-c01')).toContain('https://aws.amazon.com/certification/certified-advanced-networking-specialty/');
  });

  test('the freshness SLA records ownership, verification and migration order', () => {
    const file = path.join(ROOT, 'docs', 'action-required', 'exam-content-freshness.md');
    expect(fs.existsSync(file)).toBe(true);
    const markdown = fs.readFileSync(file, 'utf8');
    for (const text of ['SAP-C03', 'DVA-C03', 'MLA-C02', 'ANS-C01', 'verifiedAt', '人間レビュー', '移行']) {
      expect(markdown).toContain(text);
    }
  });
});