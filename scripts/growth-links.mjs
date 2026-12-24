#!/usr/bin/env node
/**
 * Generate consistent UTM links for owned distribution channels.
 * This script never publishes anything; the site owner approves and posts.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCampaignUrl } from '../js/analytics.js';

export const GROWTH_CHANNELS = Object.freeze([
  { id: 'qiita', medium: 'referral', language: 'ja', cadence: '月2本' },
  { id: 'zenn', medium: 'referral', language: 'ja', cadence: '月1本' },
  { id: 'devto', medium: 'referral', language: 'en', cadence: '月1本' },
  { id: 'github', medium: 'referral', language: 'ja/en', cadence: '更新時' },
  { id: 'x', medium: 'social', language: 'ja/en', cadence: '記事ごとに2投稿' },
  { id: 'newsletter', medium: 'email', language: 'ja/en', cadence: '月1回' },
]);

export function parseGrowthArgs(argv) {
  const result = { channel: '', campaign: '', content: '', path: '/', all: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--all') {
      result.all = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      result.help = true;
      continue;
    }
    const match = /^--(channel|campaign|content|path)$/.exec(arg);
    if (!match) throw new Error(`Unknown option: ${arg}`);
    result[match[1]] = argv[i + 1] || '';
    i += 1;
  }
  return result;
}

export function buildGrowthLink({ channel, campaign, content, path: pathname = '/' }) {
  return buildCampaignUrl(pathname, { channel, campaign, content });
}

export function buildGrowthPlan({ campaign, content, path: pathname = '/' }) {
  return GROWTH_CHANNELS.map((channel) => ({
    ...channel,
    url: buildGrowthLink({ channel: channel.id, campaign, content, path: pathname }),
  }));
}

export function formatGrowthPlan(rows) {
  const lines = [
    '| Channel | Medium | Language | Cadence | URL |',
    '| --- | --- | --- | --- | --- |',
  ];
  for (const row of rows) {
    lines.push(`| ${row.id} | ${row.medium} | ${row.language} | ${row.cadence} | ${row.url} |`);
  }
  return lines.join('\n');
}

function usage() {
  return `Usage:
  node scripts/growth-links.mjs --channel qiita --campaign saa-c03-roadmap-2026-12 --content article-a --path /exams/saa-c03/
  node scripts/growth-links.mjs --all --campaign global-launch --content article-a --path /en/exams/clf-c02/

Channels: ${GROWTH_CHANNELS.map((channel) => channel.id).join(', ')}`;
}

function main() {
  let args;
  try {
    args = parseGrowthArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error(usage());
    process.exitCode = 1;
    return;
  }
  if (args.help || (!args.all && !args.channel)) {
    console.log(usage());
    return;
  }
  if (!args.campaign || !args.content) {
    console.error('--campaign and --content are required.');
    process.exitCode = 1;
    return;
  }
  if (args.all) {
    console.log(formatGrowthPlan(buildGrowthPlan(args)));
    return;
  }
  try {
    console.log(buildGrowthLink(args));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}