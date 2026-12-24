import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAM_LIFECYCLE } from '../js/data/exam-lifecycle.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function urls(examId) {
  return EXAM_LIFECYCLE[examId].sources.flatMap((source) => [source.url, source.urlEn]);
}

test.describe('current exam guide sources', () => {
  test('SAP-C03 guide and comparison are linked in both locales', () => {
    expect(urls('sap-c02')).toContain('https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/solutions-architect-professional-03.html');
    expect(urls('sap-c02')).toContain('https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html');
    expect(EXAM_LIFECYCLE['sap-c02'].verifiedAt).toBe('2026-12-13');
  });

  test('DVA-C03 guide and comparison are linked in both locales', () => {
    expect(urls('dva-c02')).toContain('https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/developer-associate-03.html');
    expect(urls('dva-c02')).toContain('https://docs.aws.amazon.com/aws-certification/latest/developer-associate-03/dva-03-comparison.html');
    expect(EXAM_LIFECYCLE['dva-c02'].verifiedAt).toBe('2026-12-13');
  });

  test('MLA-C02 guide and comparison remain linked', () => {
    expect(urls('mla-c01')).toContain('https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/machine-learning-engineer-associate-02.html');
    expect(urls('mla-c01')).toContain('https://docs.aws.amazon.com/aws-certification/latest/machine-learning-engineer-associate-02/mla-02-comparison.html');
    expect(EXAM_LIFECYCLE['mla-c01'].verifiedAt).toBe('2026-12-13');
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