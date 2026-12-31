#!/usr/bin/env node
/**
 * js/data/dojo-catalog.js を作る（アーキテクチャ道場の一覧に出すぶんだけの、軽いデータ）。
 *
 *   node scripts/sync-dojo-catalog.mjs          # 作り直す
 *   node scripts/sync-dojo-catalog.mjs --check  # js/data/dojo/*.js とずれていないか確かめる
 *
 * 問題の本体（js/data/dojo/<id>.js）は 1 本 25 KB ほどあるので、開いたときに読み込む（js/dojoUi.js）。
 * ずれは tests/architecture-dojo.spec.mjs も検出する。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DOJO_SCENARIOS } from '../js/data/dojo-scenarios.js';

const OUT = fileURLToPath(new URL('../js/data/dojo-catalog.js', import.meta.url));

/** 一覧の小さな構成図: 枠 [列, 列, 段, 段]、線 [列, 段, 列, 段]、箱 [列, 段, アイコン]（選ぶ場所のアイコンは 'slot'）。 */
function thumbOf(scenario) {
  const homes = new Map();
  for (const node of scenario.nodes) if (node.slot && !homes.has(node.slot)) homes.set(node.slot, node);
  const find = (id) => scenario.nodes.find((node) => node.id === id) || homes.get(id);
  const edges = new Map();
  for (const flow of scenario.flows) {
    if (flow.base === 0) continue;
    let prev = null;
    for (const stage of flow.path) {
      const node = find(Array.isArray(stage) ? stage[0] : stage);
      if (prev && node) {
        const edge = [prev.layer, prev.lane, node.layer, node.lane];
        edges.set(edge.join(), edge);
      }
      if (node) prev = node;
    }
  }
  return {
    layers: scenario.layers,
    zones: (scenario.zones || []).map((zone) => [...zone.layers, ...zone.lanes]),
    edges: [...edges.values()],
    nodes: scenario.nodes.map((node) => [node.layer, node.lane, node.slot ? 'slot' : node.glyph]),
  };
}

export function catalogEntryOf(scenario) {
  const { id, genre, level, exams, title, brief, source } = scenario;
  return { id, genre, level, exams, title, brief, source: source.kind, thumb: thumbOf(scenario) };
}

export function buildCatalog(scenarios = DOJO_SCENARIOS) {
  const lines = scenarios.map((scenario) => `  ${JSON.stringify(catalogEntryOf(scenario))},`);
  return `// scripts/sync-dojo-catalog.mjs で js/data/dojo/*.js から生成。手で直さない。\nexport const DOJO_CATALOG = [\n${lines.join('\n')}\n];\n`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = buildCatalog();
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== text) {
      console.error('js/data/dojo-catalog.js が問題のデータとずれています。node scripts/sync-dojo-catalog.mjs を実行してください。');
      process.exit(1);
    }
    console.log('dojo-catalog: 最新です。');
  } else {
    writeFileSync(OUT, text);
    console.log(`dojo-catalog: 書き出しました（${DOJO_SCENARIOS.length} 問）。`);
  }
}
