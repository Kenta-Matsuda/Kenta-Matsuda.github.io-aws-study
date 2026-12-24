// 提案どうしの間隔調整（js/promptGate.js）と、その配線の確認。
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PROMPT_SPACING_MS, canShowPrompt, recordUnsolicitedPrompt, resetPromptGate } from '../js/promptGate.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

test.describe('prompt gate', () => {
  test.beforeEach(() => resetPromptGate());
  test.afterAll(() => resetPromptGate());

  test('nothing shown yet: every feature may ask', () => {
    expect(canShowPrompt('share', 1_000)).toBe(true);
    expect(canShowPrompt('pulse', 1_000)).toBe(true);
  });

  test('another feature waits for the spacing, the same feature does not', () => {
    const t0 = 1_700_000_000_000;
    recordUnsolicitedPrompt('share', t0);
    expect(canShowPrompt('pulse', t0)).toBe(false);
    expect(canShowPrompt('pulse', t0 + PROMPT_SPACING_MS - 1)).toBe(false);
    expect(canShowPrompt('pulse', t0 + PROMPT_SPACING_MS)).toBe(true);
    // Its own frequency rules decide for the feature that asked last.
    expect(canShowPrompt('share', t0 + 1)).toBe(true);
  });

  test('the latest prompt is the one that counts, and a clock moved back never blocks', () => {
    const t0 = 1_700_000_000_000;
    recordUnsolicitedPrompt('share', t0);
    recordUnsolicitedPrompt('pulse', t0 + PROMPT_SPACING_MS);
    expect(canShowPrompt('share', t0 + PROMPT_SPACING_MS + 1)).toBe(false);
    expect(canShowPrompt('share', t0 - 60_000)).toBe(true);
  });

  test('both prompting features consult the gate and record what they show', () => {
    for (const file of ['js/shareUi.js', 'js/pulseUi.js']) {
      const source = read(file);
      expect(source, file).toContain("from './promptGate.js'");
      expect(source, file).toMatch(/canShowPrompt\('(share|pulse)'\)/);
      expect(source, file).toMatch(/recordUnsolicitedPrompt\('(share|pulse)'\)/);
    }
    // Each one also checks whether the other's element is on screen.
    expect(read('js/shareUi.js')).toContain("getElementById('pulsePromptCard')");
    expect(read('js/pulseUi.js')).toContain("getElementById('sharePrompt')");
    expect(read('sw.js')).toContain("'./js/promptGate.js'");
  });
});
