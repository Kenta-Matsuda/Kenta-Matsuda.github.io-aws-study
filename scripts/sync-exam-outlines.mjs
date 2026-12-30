#!/usr/bin/env node
/**
 * js/data/exam-outlines.js を作る（全試験の名前・ドメイン・タスク名だけの一覧）。
 *
 *   node scripts/sync-exam-outlines.mjs          # 作り直す
 *   node scripts/sync-exam-outlines.mjs --check  # js/data/*.js とずれていないか確かめる
 *
 * 教材の本文（js/data/<試験>.js）は大きいので、開いた試験のぶんから順に読み込む（js/exams.js）。
 * それまでのあいだ、トップページや試験の一覧はこの一覧だけで動く。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXAM_FILES, loadExamFile } from '../js/examFiles.js';

const OUT = fileURLToPath(new URL('../js/data/exam-outlines.js', import.meta.url));

const pick = (source, keys) => Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));

export function outlineOf(exam) {
  return {
    ...pick(exam, ['id', 'code', 'shortLabel', 'title', 'subtitle', 'subtitleEn']),
    domains: exam.domains.map((domain) => ({
      ...pick(domain, ['id', 'title', 'jpTitle', 'weight', 'color']),
      tasks: domain.tasks.map((task) => pick(task, ['id', 'title', 'jpTitle'])),
    })),
  };
}

export async function buildOutlines() {
  const exams = await Promise.all(Object.keys(EXAM_FILES).map(loadExamFile));
  const lines = exams.map((exam) => {
    const { domains, ...head } = outlineOf(exam);
    return `  {\n    ${JSON.stringify(head).slice(1, -1)},\n    domains: [\n${domains.map((d) => `      ${JSON.stringify(d)},`).join('\n')}\n    ],\n  },`;
  });
  return `// scripts/sync-exam-outlines.mjs で js/data/*.js から生成。手で直さない。\nexport const EXAM_OUTLINES = [\n${lines.join('\n')}\n];\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = await buildOutlines();
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== text) {
      console.error('js/data/exam-outlines.js が試験データとずれています。node scripts/sync-exam-outlines.mjs を実行してください。');
      process.exit(1);
    }
    console.log('exam-outlines: 最新です。');
  } else {
    writeFileSync(OUT, text);
    console.log(`exam-outlines: 書き出しました（${Object.keys(EXAM_FILES).length} 試験）。`);
  }
}
