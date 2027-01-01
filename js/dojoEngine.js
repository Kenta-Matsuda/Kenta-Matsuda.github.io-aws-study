/**
 * Architecture Dojo (アーキテクチャ道場) — simulation engine.
 *
 * Pure logic, no DOM and no i18n lookups: scenarios are data
 * (js/data/dojo-scenarios.js) and this module turns a scenario plus the
 * learner's selections into a deterministic timeline and a score.
 *
 * It is a TEACHING MODEL, not a simulator of real AWS. A scenario author states,
 * rule by rule, what a class of design does under an event; the engine only does
 * the bookkeeping (which nodes are up, where traffic can go, how much of it is
 * served) so that the animation, the counters and the explanations can never
 * disagree with each other. See docs/issues/architecture-dojo.md.
 *
 * Vocabulary
 *   slot      a decision the learner makes (one option per slot)
 *   option    a choice with machine-readable attributes (ATTRIBUTES below)
 *   node      a box in the diagram: fixed, or one "unit" of a slot (e.g. the
 *             instance in AZ-a and the one in AZ-b are two units of one slot)
 *   flow      a class of traffic following a path of stages
 *   event     something that happens to the design (AZ outage, surge, ...)
 *   rule      (design x event) -> outcome, with the explanation shown afterwards
 */

export const PILLARS = Object.freeze(['reliability', 'performance', 'cost', 'security', 'operations']);
export const LEVELS = Object.freeze(['foundational', 'associate', 'professional', 'specialty']);
/** Genres of the picker, in display order. Every scenario belongs to exactly one. */
export const GENRES = Object.freeze(['web', 'app', 'db', 'migrate', 'resilience', 'security', 'network', 'data', 'ai', 'ops']);
/** What a scenario is based on: a case published on an AWS blog, or a pattern from AWS documentation or an AWS blog. */
export const SOURCE_KINDS = Object.freeze(['case', 'pattern']);
export const VERDICTS = Object.freeze(['good', 'warn', 'bad']);
export const STEPS = Object.freeze(['impact', 'settled']);

/** Lanes of the diagram: 0 and 2 hold zonal things (AZ-a / AZ-b, Region A / B), 1 is the shared lane. */
export const LANE_COUNT = 3;

/** Requests per simulated second at load 1. Only used to turn fractions into counters. */
export const BASE_RATE = 20;

const DEFAULT_DURATION = Object.freeze({ baseline: 3, impact: 3.5, settled: 3.5 });

/** Order of the RTO / RPO classes, best first (AWS DR whitepaper wording). */
export const RECOVERY_CLASSES = Object.freeze(['realtime', 'minutes', 'tensOfMinutes', 'hours']);

/**
 * Attribute glossary. Every attribute an option declares, and every attribute a
 * rule condition reads, must be listed here. `bool` attributes default to false,
 * `index` attributes to 0.
 */
export const ATTRIBUTES = Object.freeze({
  // ── cost / operations (every option declares these two) ──
  cost: { type: 'index', max: 5, ja: 'コスト指数（相対値。金額ではない）', en: 'Cost index (relative, not a price)' },
  ops: { type: 'index', max: 3, ja: '運用負荷指数（自分で面倒を見る範囲の大きさ）', en: 'Operations-burden index (how much you run yourself)' },
  idleCost: { type: 'index', max: 3, ja: 'リクエストがなくても発生し続ける固定費の大きさ', en: 'Fixed cost that keeps accruing with no requests' },
  // ── availability ──
  multiAz: { type: 'bool', ja: '複数の AZ にまたがって動作し、1 つの AZ の障害では止まらない', en: 'Runs across multiple AZs and survives the loss of one' },
  autoFailover: { type: 'bool', ja: '障害時に人手を介さず待機系や正常な経路へ切り替わる', en: 'Fails over to a standby or healthy path without manual action' },
  selfHealing: { type: 'bool', ja: '異常なインスタンスを自動で置き換える', en: 'Replaces unhealthy instances automatically' },
  stateless: { type: 'bool', ja: 'セッションなどの状態をインスタンスの外に持つ', en: 'Keeps session state outside the instances' },
  crossRegion: { type: 'bool', ja: '別のリージョンにデータまたはリソースを持つ', en: 'Keeps data or resources in another Region' },
  rtoClass: { type: 'class', ja: '目標復旧時間（RTO）の目安', en: 'Recovery time objective class' },
  rpoClass: { type: 'class', ja: '目標復旧時点（RPO）の目安', en: 'Recovery point objective class' },
  // ── scaling / performance ──
  autoScaling: { type: 'bool', ja: '負荷に応じて容量を自動で増減する', en: 'Adds and removes capacity automatically with load' },
  serverless: { type: 'bool', ja: 'サーバーや容量の管理が不要で、リクエストに応じて自動で拡張する', en: 'No servers or capacity to manage; scales with requests' },
  peakSized: { type: 'bool', ja: 'ピーク時の容量を常時確保している', en: 'Provisioned for peak load at all times' },
  readScaling: { type: 'bool', ja: '読み取りを複数のノードへ分散できる', en: 'Spreads reads across multiple nodes' },
  appCache: { type: 'bool', ja: 'アプリケーションから任意のデータを置けるインメモリキャッシュ', en: 'In-memory cache the application can use for any data' },
  edgeCache: { type: 'bool', ja: '利用者に近いエッジロケーションにコンテンツをキャッシュする', en: 'Caches content at edge locations close to viewers' },
  cacheEffective: { type: 'bool', ja: 'キャッシュに有効期限や更新の仕組みがあり、キャッシュが効き続ける', en: 'The cache keeps working because entries expire or are refreshed' },
  freshOnWrite: { type: 'bool', ja: '更新した内容が古いキャッシュに隠されない', en: 'Updates are not hidden behind stale cache entries' },
  dedicated: { type: 'bool', ja: 'インターネットを経由しない専用の接続', en: 'Dedicated connection that does not cross the public internet' },
  // ── decoupling ──
  durableQueue: { type: 'bool', ja: 'メッセージを保持し、受信側のペースで取り出せるキュー', en: 'Queue that stores messages for consumers to pull at their own pace' },
  backlogScaling: { type: 'bool', ja: 'キューの滞留量に応じて処理側を増減する', en: 'Scales consumers on the queue backlog' },
  redrive: { type: 'bool', ja: '繰り返し失敗するメッセージをデッドレターキューへ隔離する', en: 'Moves repeatedly failing messages to a dead-letter queue' },
  deleteAfterProcess: { type: 'bool', ja: '処理が終わってからメッセージを削除する（失敗時は再配信される）', en: 'Deletes a message only after processing (it is redelivered on failure)' },
  // ── operations ──
  managed: { type: 'bool', ja: 'パッチ適用や障害対応を AWS が担うマネージドサービス', en: 'Managed service: AWS handles patching and failure recovery' },
  centralRouting: { type: 'bool', ja: '複数の VPC とオンプレミスの経路を 1 か所で管理する', en: 'One place to manage routing between VPCs and on premises' },
  transitive: { type: 'bool', ja: '経由先をまたぐ（推移的な）ルーティングができる', en: 'Supports transitive routing through the hub' },
  // ── security ──
  inspectsHttp: { type: 'bool', ja: 'HTTP リクエストの中身を検査して遮断できる', en: 'Inspects the content of HTTP requests and can block them' },
  internetReachable: { type: 'bool', ja: 'インターネットから直接到達できる', en: 'Directly reachable from the internet' },
  privateOrigin: { type: 'bool', ja: 'オリジンを非公開にし、CloudFront からのアクセスだけを許可する', en: 'Origin stays private and only CloudFront may read it' },
  publicRead: { type: 'bool', ja: '誰でも直接読み取れる', en: 'Anyone can read it directly' },
  outbound: { type: 'bool', ja: 'プライベートサブネットからインターネットへの外向き通信を可能にする', en: 'Lets private subnets start connections to the internet' },
  secretRotation: { type: 'bool', ja: '認証情報を保管庫で管理し、自動でローテーションする', en: 'Keeps credentials in a vault and rotates them automatically' },
});

/** Node states the UI knows how to draw. */
export const NODE_STATES = Object.freeze([
  'ok', 'standby', 'replica', 'idle', 'bypass', 'down', 'overload', 'scaled', 'promoted', 'exposed', 'unset', 'ghost', 'empty',
]);

/** Unit roles an option can assign. */
export const UNIT_ROLES = Object.freeze(['active', 'standby', 'replica', 'idle', 'bypass']);

const ROLE_STATE = Object.freeze({ active: 'ok', standby: 'standby', replica: 'replica', idle: 'idle', bypass: 'bypass' });
const SERVING_STATES = new Set(['ok', 'scaled', 'promoted', 'overload', 'bypass', 'exposed']);
const UNPOPULATED_STATES = new Set(['unset', 'ghost', 'empty']);

/** What can happen to traffic that stops at a stage. `good` is from the point of view of a request flow. */
export const FATES = Object.freeze({
  fail: { good: false },
  throttle: { good: false },
  stale: { good: false },
  loop: { good: false },
  hit: { good: true },
  queue: { good: true },
  block: { good: true },
  park: { good: true },
});

/** Glyph ids a node or option may use (drawn by js/dojoUi.js). */
export const GLYPHS = Object.freeze([
  'users', 'attacker', 'onprem', 'internet', 'dns', 'edge', 'lb', 'gateway', 'compute', 'function', 'container',
  'database', 'cache', 'storage', 'backup', 'queue', 'topic', 'shield', 'key', 'link', 'vpn', 'hub', 'network',
  'config', 'none', 'model', 'search', 'stream', 'report', 'account', 'workflow',
]);

/** How a zone boundary is drawn: an Availability Zone, a Region, or a plain group (VPC, on premises, ...). */
export const ZONE_KINDS = Object.freeze(['az', 'region', 'plain']);

/** Icons an event may use for its banner / timeline marker. */
export const EVENT_ICONS = Object.freeze(['outage', 'surge', 'attack', 'globe', 'update', 'idle', 'crash', 'poison', 'leak', 'transfer', 'grow']);

// ─── small helpers ───────────────────────────────────────────

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Pick the text for a locale from a `{ ja, en }` pair (falls back to English). */
export function localize(text, locale) {
  if (text == null) return '';
  if (typeof text === 'string') return text;
  return text[locale] ?? text.en ?? text.ja ?? '';
}

function slotById(scenario, slotId) {
  return scenario.slots.find((s) => s.id === slotId) || null;
}

function slotNodes(scenario, slotId) {
  return scenario.nodes.filter((n) => n.slot === slotId);
}

function unitNode(scenario, slotId, unit) {
  return scenario.nodes.find((n) => n.slot === slotId && n.unit === unit) || null;
}

/** Attribute value with the documented default for its type. */
export function attrValue(option, attr) {
  const def = ATTRIBUTES[attr];
  const raw = option?.attrs?.[attr];
  if (!def) return raw;
  if (def.type === 'bool') return raw === true;
  if (def.type === 'index') return Number.isFinite(raw) ? raw : 0;
  return raw;
}

function comparable(attr, value) {
  if (ATTRIBUTES[attr]?.type === 'class') {
    const i = RECOVERY_CLASSES.indexOf(value);
    return i === -1 ? Number.POSITIVE_INFINITY : i;
  }
  return Number(value);
}

/**
 * Resolve `{ slotId: optionId }` to `{ slotId: option | null }`, ignoring ids
 * that do not exist in the scenario.
 */
export function resolveOptions(scenario, selections) {
  const out = {};
  for (const slot of scenario.slots) {
    const picked = selections?.[slot.id];
    out[slot.id] = slot.options.find((o) => o.id === picked) || null;
  }
  return out;
}

export function isComplete(scenario, selections) {
  const options = resolveOptions(scenario, selections);
  return scenario.slots.every((s) => options[s.id]);
}

export function missingSlots(scenario, selections) {
  const options = resolveOptions(scenario, selections);
  return scenario.slots.filter((s) => !options[s.id]).map((s) => s.id);
}

/**
 * Evaluate a rule condition against the resolved options.
 *
 *   { attr, is | in | gte | lte }     attribute of `slot` (defaults to the rule's own slot)
 *   { option: 'id' | ['id', ...] }    the option chosen for `slot`
 *   { all: [...] } { any: [...] } { not: cond }
 */
export function evalCondition(cond, options, defaultSlot) {
  if (cond == null) return true;
  if (Array.isArray(cond.all)) return cond.all.every((c) => evalCondition(c, options, defaultSlot));
  if (Array.isArray(cond.any)) return cond.any.some((c) => evalCondition(c, options, defaultSlot));
  if (cond.not) return !evalCondition(cond.not, options, defaultSlot);
  const option = options[cond.slot || defaultSlot];
  if (!option) return false;
  if (cond.option !== undefined) return asArray(cond.option).includes(option.id);
  const value = attrValue(option, cond.attr);
  if ('is' in cond) return value === cond.is;
  if ('in' in cond) return asArray(cond.in).includes(value);
  let ok = true;
  if ('gte' in cond) ok = ok && comparable(cond.attr, value) >= comparable(cond.attr, cond.gte);
  if ('lte' in cond) ok = ok && comparable(cond.attr, value) <= comparable(cond.attr, cond.lte);
  return ok;
}

/** Sum of an index attribute over the selected options, with the per-slot breakdown. */
export function sumMetric(scenario, selections, attr) {
  const options = resolveOptions(scenario, selections);
  const breakdown = scenario.slots.map((slot) => ({
    slotId: slot.id,
    optionId: options[slot.id]?.id || null,
    value: options[slot.id] ? Number(attrValue(options[slot.id], attr)) || 0 : 0,
  }));
  return { value: breakdown.reduce((acc, b) => acc + b.value, 0), breakdown };
}

// ─── phase evaluation ────────────────────────────────────────

const OUTCOME_KEYS = ['pass', 'stop', 'sink', 'latency', 'units', 'nodes', 'serve', 'gauge', 'badge', 'span', 'clock'];

function outcomeFor(rule, step) {
  const out = {};
  for (const key of OUTCOME_KEYS) if (rule[key] !== undefined) out[key] = rule[key];
  if (step !== 'baseline' && isObject(rule[step])) Object.assign(out, rule[step]);
  return out;
}

function perFlow(value, flowId, fallback) {
  if (value === undefined || value === null) return fallback;
  if (isObject(value) && !('ja' in value) && !('en' in value)) return value[flowId] ?? fallback;
  return value;
}

function normalizeStage(scenario, stage) {
  return asArray(stage).map((id) => (slotById(scenario, id) ? { type: 'slot', id } : { type: 'node', id }));
}

function baseStates(scenario, options) {
  const states = new Map();
  const homes = new Set();
  for (const node of scenario.nodes) {
    if (!node.slot) {
      states.set(node.id, node.state || 'ok');
      continue;
    }
    const option = options[node.slot];
    if (!option) {
      const isHome = !homes.has(node.slot);
      homes.add(node.slot);
      states.set(node.id, isHome ? 'unset' : 'ghost');
      continue;
    }
    const role = option.units?.[node.unit];
    states.set(node.id, role ? ROLE_STATE[role] || 'ok' : 'empty');
  }
  return states;
}

function isPopulated(state) {
  return !UNPOPULATED_STATES.has(state);
}

function matchRules(rules, options, step) {
  const matched = [];
  const seen = new Set();
  rules.forEach((rule, index) => {
    if (seen.has(rule.slot)) return;
    if (!options[rule.slot]) return;
    if (!evalCondition(rule.when, options, rule.slot)) return;
    seen.add(rule.slot);
    matched.push({ rule, index, target: rule.at || rule.slot, out: outcomeFor(rule, step) });
  });
  return matched;
}

/**
 * Where traffic that stops at a stage ends up: the failed nodes if there are
 * any, else the overloaded ones. An empty list means "at whichever serving node
 * the request was routed to"; with nothing serving either, the first node of
 * the stage stands in.
 */
function pickStopNodes(scenario, members, states, serving) {
  const ids = [];
  for (const m of members) {
    if (m.type === 'node') ids.push(m.id);
    else for (const n of slotNodes(scenario, m.id)) ids.push(n.id);
  }
  const populated = ids.filter((id) => isPopulated(states.get(id)) || states.get(id) === 'unset');
  const down = populated.filter((id) => states.get(id) === 'down');
  if (down.length) return down;
  const overloaded = populated.filter((id) => states.get(id) === 'overload');
  if (overloaded.length) return overloaded;
  if (serving.length) return [];
  return populated.length ? [populated[0]] : ids.slice(0, 1);
}

/**
 * Evaluate one phase (baseline, or one step of one event).
 * Works with partial selections too: an unset slot behaves as a pass-through
 * placeholder, which is what the design view draws.
 */
function evaluatePhase(scenario, options, spec) {
  const { event, step, rules } = spec;
  const matched = matchRules(rules, options, step);
  const byTarget = new Map();
  for (const m of matched) {
    if (!byTarget.has(m.target)) byTarget.set(m.target, []);
    byTarget.get(m.target).push(m);
  }

  // Node states: role -> outage -> rule overrides.
  const states = baseStates(scenario, options);
  const downZones = new Set(event?.zoneDown || []);
  const downNodes = new Set(event?.down || []);
  for (const node of scenario.nodes) {
    if (!(node.zone && downZones.has(node.zone)) && !downNodes.has(node.id)) continue;
    if (isPopulated(states.get(node.id))) states.set(node.id, 'down');
  }
  const badges = {};
  const gauges = {};
  let span = 1;
  let clock = null;
  for (const { target, out } of matched) {
    if (out.units) {
      for (const [unit, state] of Object.entries(out.units)) {
        const node = unitNode(scenario, target, unit);
        if (node && isPopulated(states.get(node.id))) states.set(node.id, state);
      }
    }
    if (out.nodes) {
      for (const [id, state] of Object.entries(out.nodes)) states.set(id, state);
    }
    if (out.badge) {
      const perUnit = isObject(out.badge) && !('ja' in out.badge) && !('en' in out.badge);
      for (const node of slotNodes(scenario, target)) {
        const text = perUnit ? out.badge[node.unit] : out.badge;
        if (text && isPopulated(states.get(node.id)) && (perUnit || states.get(node.id) !== 'down')) badges[node.id] = text;
      }
    }
    if (out.gauge) for (const [id, v] of Object.entries(out.gauge)) gauges[id] = Math.max(gauges[id] ?? 0, Number(v) || 0);
    if (Number.isFinite(out.span)) span = Math.max(span, out.span);
    if (out.clock) clock = out.clock;
  }

  const servingFor = (flow, member) => {
    if (member.type === 'node') return SERVING_STATES.has(states.get(member.id)) ? [member.id] : [];
    const option = options[member.id];
    const nodes = slotNodes(scenario, member.id);
    if (!option) return nodes.length ? [nodes[0].id] : [];
    let override;
    for (const m of byTarget.get(member.id) || []) {
      const list = perFlow(m.out.serve, flow.id, undefined);
      if (Array.isArray(list)) override = list;
    }
    if (!override) {
      const list = perFlow(option.serve, flow.id, undefined);
      if (Array.isArray(list)) override = list;
    }
    const roles = flow.roles || ['active'];
    const canServe = (id) => {
      const st = states.get(id);
      return SERVING_STATES.has(st) || (st === 'replica' && roles.includes('replica'));
    };
    if (override) {
      return override.map((unit) => unitNode(scenario, member.id, unit)?.id).filter((id) => id && canServe(id));
    }
    return nodes.map((n) => n.id).filter(canServe);
  };

  const flows = {};
  const edgeMap = new Map();
  const addEdge = (from, to, flow, extra = {}) => {
    if (!from || !to || from === to) return;
    const key = `${from}>${to}`;
    const prev = edgeMap.get(key);
    const dead = states.get(to) === 'down' || Boolean(extra.dead);
    if (prev) {
      prev.dormant = prev.dormant && Boolean(extra.dormant);
      prev.dead = prev.dead || dead;
      if (!prev.flows.includes(flow.id)) prev.flows.push(flow.id);
      if (flow.kind === 'hostile') prev.hostile = prev.hostile && true; else prev.hostile = false;
      return;
    }
    edgeMap.set(key, { from, to, flows: [flow.id], hostile: flow.kind === 'hostile', dead, dormant: Boolean(extra.dormant), sink: Boolean(extra.sink) });
  };

  let phaseLatency = 0;
  for (const flow of scenario.flows) {
    const stepCfg = event && step !== 'baseline' ? event[step] || {} : {};
    const load = Number(stepCfg.load?.[flow.id] ?? event?.load?.[flow.id] ?? flow.base ?? 1);
    const dormant = load <= 0;
    const hostile = flow.kind === 'hostile';
    let remaining = 1;
    let good = 0;
    let bad = 0;
    let latency = 0;
    const stages = [];
    let prevOut = null;
    for (const rawStage of flow.path) {
      const members = normalizeStage(scenario, rawStage);
      const serving = members.flatMap((m) => servingFor(flow, m));
      let pass = 1;
      let cause = null;
      let lowest = 1;
      const latencyCauses = [];
      for (const m of members) {
        if (m.type !== 'slot') continue;
        for (const hit of byTarget.get(m.id) || []) {
          const p = clamp(Number(perFlow(hit.out.pass, flow.id, 1)), 0, 1);
          pass *= p;
          if (p < lowest) {
            lowest = p;
            cause = hit;
          }
          const lat = Number(perFlow(hit.out.latency, flow.id, 0)) || 0;
          if (lat && remaining > 0) {
            latency += lat;
            latencyCauses.push(hit);
          }
        }
      }
      const fate = cause ? perFlow(cause.out.stop, flow.id, undefined) : undefined;
      const stop = pass < 1 ? fate || (hostile ? 'block' : 'fail') : null;
      const sink = pass < 1 && cause ? perFlow(cause.out.sink, flow.id, null) : null;
      const stopNodes = pass < 1 ? pickStopNodes(scenario, members, states, serving) : [];
      const share = remaining;
      const stopped = remaining * (1 - pass);
      if (stopped > 0) {
        if (hostile || FATES[stop]?.good) good += stopped; else bad += stopped;
      }
      remaining *= pass;
      stages.push({
        members: members.map((m) => m.id),
        serving,
        pass,
        stop,
        sink,
        stopNodes,
        share,
        cause: cause ? { ruleIndex: cause.index, slotId: cause.rule.blame || cause.rule.slot } : null,
        latencyCauses: latencyCauses.map((c) => ({ ruleIndex: c.index, slotId: c.rule.blame || c.rule.slot })),
      });
      // Edges into this stage (only for traffic that actually arrives).
      if (prevOut && share > 0) {
        const targets = [...serving];
        for (const id of stopNodes) if (!targets.includes(id)) targets.push(id);
        for (const from of prevOut) for (const to of targets) addEdge(from, to, flow, { dormant });
      }
      if (sink) for (const from of stopNodes.length ? stopNodes : serving) addEdge(from, sink, flow, { dormant, sink: true });
      prevOut = serving.length ? serving : stopNodes;
      if (remaining <= 0) break;
    }
    if (hostile) bad += remaining; else good += remaining;
    latency = clamp(latency, 0, 3);
    const duration = spec.duration;
    const requests = Math.round(BASE_RATE * load * duration * span);
    const goodCount = Math.round(requests * good);
    flows[flow.id] = {
      id: flow.id,
      kind: flow.kind,
      load,
      requests,
      good: goodCount,
      bad: requests - goodCount,
      goodFrac: good,
      badFrac: bad,
      latency,
      stages,
    };
    if (!dormant && !hostile) phaseLatency = Math.max(phaseLatency, latency);
  }

  // Decorative links (replication, attachments): shown when their condition holds.
  const links = [];
  for (const link of scenario.links || []) {
    if (!evalCondition(link.when, options, link.slot)) continue;
    if (!isPopulated(states.get(link.from)) || !isPopulated(states.get(link.to))) continue;
    links.push({ from: link.from, to: link.to, style: link.style || 'aux', label: link.label || null });
  }

  const zones = {};
  for (const zone of scenario.zones || []) zones[zone.id] = downZones.has(zone.id) ? 'down' : 'ok';

  const findings = matched
    .filter((m) => m.rule.why)
    .map((m) => ({
      eventId: event?.id || null,
      ruleIndex: m.index,
      slotId: m.rule.blame || m.rule.slot,
      verdict: m.rule.verdict || 'good',
      why: m.rule.why,
    }));

  return {
    id: spec.id,
    eventId: event?.id || null,
    step,
    duration: spec.duration,
    span,
    clock,
    latency: phaseLatency,
    gauges,
    states: Object.fromEntries(states),
    badges,
    zones,
    flows,
    edges: [...edgeMap.values()],
    links,
    findings,
  };
}

function phaseSpecs(scenario) {
  const specs = [{
    id: 'baseline',
    event: null,
    step: 'baseline',
    rules: scenario.baseline?.rules || [],
    duration: scenario.baseline?.duration ?? DEFAULT_DURATION.baseline,
  }];
  for (const event of scenario.events) {
    for (const step of STEPS) {
      specs.push({
        id: `${event.id}:${step}`,
        event,
        step,
        rules: event.rules || [],
        duration: event[step]?.duration ?? DEFAULT_DURATION[step],
      });
    }
  }
  return specs;
}

/**
 * The diagram as it stands for the given (possibly partial) selections:
 * node states, edges and decorative links of the baseline phase.
 */
export function describeDesign(scenario, selections) {
  const options = resolveOptions(scenario, selections);
  const phase = evaluatePhase(scenario, options, phaseSpecs(scenario)[0]);
  return { states: phase.states, badges: phase.badges, zones: phase.zones, edges: phase.edges, links: phase.links };
}

/** What a node shows: glyph, full label and short label, given the selections. */
export function describeNode(scenario, node, selections) {
  if (!node.slot) {
    return { slotId: null, optionId: null, role: null, glyph: node.glyph, label: node.label, short: node.short || node.label };
  }
  const slot = slotById(scenario, node.slot);
  const option = resolveOptions(scenario, selections)[node.slot];
  if (!option) return { slotId: slot.id, optionId: null, role: null, glyph: 'none', label: slot.label, short: slot.label };
  const role = option.units?.[node.unit] || null;
  return {
    slotId: slot.id,
    optionId: option.id,
    role,
    glyph: option.unitGlyphs?.[node.unit] || option.glyph,
    label: option.name,
    short: option.unitShort?.[node.unit] || option.short || option.name,
  };
}

// ─── requirement checks & scoring ────────────────────────────

function findRule(scenario, eventId, ruleIndex) {
  const event = scenario.events.find((e) => e.id === eventId);
  return event?.rules?.[ruleIndex] || null;
}

function phasesOf(phases, eventId, step) {
  if (step === 'overall') return phases.filter((p) => p.eventId === eventId);
  return phases.filter((p) => p.id === `${eventId}:${step || 'settled'}`);
}

function evalCheck(scenario, selections, options, phases, check) {
  if (check.metric) {
    const { value, breakdown } = sumMetric(scenario, selections, check.metric);
    const over = Math.max(0, value - (check.max ?? Number.POSITIVE_INFINITY));
    return {
      passed: over === 0,
      score: over === 0 ? 1 : clamp(1 - 0.25 * over, 0, 0.9),
      detail: { kind: 'metric', metric: check.metric, value, max: check.max, breakdown },
      culprit: null,
      why: null,
    };
  }
  if (check.flow) {
    const group = phasesOf(phases, check.event, check.step);
    const flowDef = scenario.flows.find((f) => f.id === check.flow);
    const pathSlots = new Set(flowDef.path.flatMap((stage) => asArray(stage)));
    let requests = 0;
    let goodWeighted = 0;
    let latency = 0;
    let lossCause = null;
    let latencyCause = null;
    let badFinding = null;
    let worst = 0;
    for (const phase of group) {
      const f = phase.flows[check.flow];
      if (!f) continue;
      const weight = Math.max(1, f.requests);
      requests += weight;
      goodWeighted += f.goodFrac * weight;
      latency = Math.max(latency, f.latency);
      for (const stage of f.stages) {
        const lost = stage.share * (1 - stage.pass);
        if (f.kind !== 'hostile' && stage.cause && lost > worst && !FATES[stage.stop]?.good) {
          worst = lost;
          lossCause = stage.cause;
        }
        if (!latencyCause && stage.latencyCauses.length) latencyCause = stage.latencyCauses[0];
      }
      // A hostile flow that got through has no stage that "lost" it: blame the
      // first rule on its path that was judged bad.
      for (const finding of phase.findings) {
        if (badFinding || finding.verdict !== 'bad') continue;
        const rule = findRule(scenario, check.event, finding.ruleIndex);
        if (rule && pathSlots.has(rule.at || rule.slot)) badFinding = { ruleIndex: finding.ruleIndex, slotId: finding.slotId };
      }
    }
    const goodFrac = requests ? goodWeighted / requests : 1;
    const okFrac = goodFrac + 1e-9 >= (check.min ?? 0);
    const okLatency = check.maxLatency == null || latency <= check.maxLatency;
    const passed = okFrac && okLatency;
    const culprit = (okFrac ? latencyCause : lossCause) || badFinding || lossCause || latencyCause;
    const rule = culprit ? findRule(scenario, check.event, culprit.ruleIndex) : null;
    return {
      passed,
      score: passed ? 1 : okFrac ? 0.5 : clamp(goodFrac, 0, 0.9),
      detail: { kind: 'flow', event: check.event, flow: check.flow, goodFrac, min: check.min ?? 0, latency, maxLatency: check.maxLatency ?? null },
      culprit: !passed && culprit ? culprit.slotId : null,
      why: !passed && rule?.why ? rule.why : null,
    };
  }
  if (check.event && check.slot) {
    const slots = asArray(check.slot);
    const seen = new Set();
    const bad = [];
    for (const phase of phases.filter((p) => p.eventId === check.event)) {
      for (const f of phase.findings) {
        const key = `${f.ruleIndex}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (slots.includes(f.slotId) && f.verdict === 'bad') bad.push(f);
      }
    }
    return {
      passed: bad.length === 0,
      score: bad.length === 0 ? 1 : 0,
      detail: { kind: 'verdict', event: check.event, slots },
      culprit: bad[0]?.slotId || null,
      why: bad[0]?.why || null,
    };
  }
  const passed = evalCondition(check.when, options, check.slotDefault);
  // A design check that names an event borrows the explanation that the blamed slot got there.
  const finding = !passed && check.event && check.blame
    ? phases.filter((p) => p.eventId === check.event).flatMap((p) => p.findings)
      .find((f) => f.slotId === check.blame && f.verdict === 'bad')
    : null;
  return { passed, score: passed ? 1 : 0, detail: { kind: 'design' }, culprit: check.blame || null, why: finding?.why || null };
}

function evalRequirement(scenario, selections, options, phases, req) {
  const results = asArray(req.checks || req.check).map((c) => evalCheck(scenario, selections, options, phases, c));
  const failed = results.filter((r) => !r.passed);
  const passed = failed.length === 0;
  const score = results.length ? Math.min(...results.map((r) => r.score)) : 1;
  const first = failed[0] || null;
  const provenBy = req.provenBy
    || asArray(req.checks || req.check).map((c) => c.event).filter(Boolean).pop()
    || null;
  // A failed simulation check must be traceable to the rule that caused it;
  // metric and design checks are explained by the requirement's own text.
  const unexplained = failed.some((r) => (r.detail.kind === 'flow' || r.detail.kind === 'verdict') && !r.why);
  return {
    id: req.id,
    pillar: req.pillar,
    text: req.text,
    passed,
    score: passed ? 1 : score,
    provenBy,
    culprit: first?.culprit || null,
    summary: passed ? req.pass : req.fail,
    why: passed ? null : first?.why || null,
    explained: !unexplained,
    details: results.map((r) => r.detail),
  };
}

export function starsFor(requirementResults) {
  const failed = requirementResults.filter((r) => !r.passed).length;
  if (failed === 0) return 3;
  if (failed === 1) return 2;
  return 1;
}

/**
 * Run the scenario against a complete set of selections.
 * Deterministic: the same scenario and selections always give the same result.
 *
 * @returns {{ complete: false, missing: string[] } | object}
 */
export function simulate(scenario, selections) {
  const options = resolveOptions(scenario, selections);
  const missing = scenario.slots.filter((s) => !options[s.id]).map((s) => s.id);
  if (missing.length) return { complete: false, scenarioId: scenario.id, missing };

  const picked = Object.fromEntries(scenario.slots.map((s) => [s.id, options[s.id].id]));
  const phases = phaseSpecs(scenario).map((spec) => evaluatePhase(scenario, options, spec));

  const totals = { requests: 0, served: 0, failed: 0, hostile: 0, blocked: 0, breached: 0 };
  for (const phase of phases) {
    for (const flow of scenario.flows) {
      if (flow.count === false) continue;
      const f = phase.flows[flow.id];
      if (flow.kind === 'hostile') {
        totals.hostile += f.requests;
        totals.blocked += f.good;
        totals.breached += f.bad;
      } else {
        totals.requests += f.requests;
        totals.served += f.good;
        totals.failed += f.bad;
      }
    }
  }

  const requirements = scenario.requirements.map((req) => evalRequirement(scenario, picked, options, phases, req));
  const pillars = {};
  for (const pillar of PILLARS) {
    const mine = requirements.filter((r) => r.pillar === pillar);
    if (mine.length) pillars[pillar] = Math.round((100 * mine.reduce((a, r) => a + r.score, 0)) / mine.length);
  }
  const score = Math.round((100 * requirements.reduce((a, r) => a + r.score, 0)) / Math.max(1, requirements.length));

  // One finding per (event, rule): the explanation shown per component in the debrief.
  const findings = [];
  const seen = new Set();
  for (const phase of phases) {
    for (const f of phase.findings) {
      const key = `${f.eventId}|${f.ruleIndex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({ ...f, optionId: picked[f.slotId] || null });
    }
  }

  const events = scenario.events.map((event) => {
    const mine = phases.filter((p) => p.eventId === event.id);
    const sum = { requests: 0, served: 0, failed: 0, hostile: 0, blocked: 0, breached: 0 };
    for (const phase of mine) {
      for (const flow of scenario.flows) {
        if (flow.count === false) continue;
        const f = phase.flows[flow.id];
        if (flow.kind === 'hostile') {
          sum.hostile += f.requests;
          sum.blocked += f.good;
          sum.breached += f.bad;
        } else {
          sum.requests += f.requests;
          sum.served += f.good;
          sum.failed += f.bad;
        }
      }
    }
    const verdicts = findings.filter((f) => f.eventId === event.id).map((f) => f.verdict);
    const outcome = verdicts.includes('bad') ? 'bad' : verdicts.includes('warn') ? 'warn' : 'good';
    return { id: event.id, outcome, ...sum };
  });

  const metrics = {
    cost: sumMetric(scenario, picked, 'cost'),
    ops: sumMetric(scenario, picked, 'ops'),
  };

  return {
    complete: true,
    scenarioId: scenario.id,
    selections: picked,
    phases,
    events,
    totals,
    metrics,
    requirements,
    pillars,
    score,
    stars: starsFor(requirements),
    findings,
  };
}

// ─── enumeration helpers (tests, model answers) ──────────────

/** Every complete combination of selections. */
export function* enumerateSelections(scenario) {
  const slots = scenario.slots;
  const index = slots.map(() => 0);
  if (!slots.length) return;
  for (;;) {
    yield Object.fromEntries(slots.map((s, i) => [s.id, s.options[index[i]].id]));
    let i = slots.length - 1;
    while (i >= 0) {
      index[i] += 1;
      if (index[i] < slots[i].options.length) break;
      index[i] = 0;
      i -= 1;
    }
    if (i < 0) return;
  }
}

export function countCombinations(scenario) {
  return scenario.slots.reduce((acc, s) => acc * s.options.length, 1);
}

/** All selections that earn three stars (brute force). */
export function findThreeStarSolutions(scenario) {
  const out = [];
  for (const selections of enumerateSelections(scenario)) {
    if (simulate(scenario, selections).stars === 3) out.push(selections);
  }
  return out;
}

// ─── featured scenario of the day ────────────────────────────

/** Days since 1970-01-01 for the LOCAL calendar day of `now` (DST-safe). */
export function localDayNumber(now = new Date()) {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
}

/**
 * The featured scenario for a calendar day. Plain rotation, so every scenario
 * comes up once per cycle and never two days in a row.
 */
export function pickDailyScenario(scenarios, now = new Date()) {
  if (!Array.isArray(scenarios) || !scenarios.length) return null;
  const day = localDayNumber(now);
  return scenarios[((day % scenarios.length) + scenarios.length) % scenarios.length];
}

/** Reorder scenarios so that the genres take turns: the first of each genre, then the second of each, and so on. */
export function mixGenres(scenarios) {
  const seen = {};
  return scenarios
    .map((scenario, index) => {
      const turn = (seen[scenario.genre] = (seen[scenario.genre] ?? -1) + 1);
      return { scenario, index, turn };
    })
    .sort((a, b) => a.turn - b.turn || a.index - b.index)
    .map((entry) => entry.scenario);
}

/**
 * The options of a slot in the order the learner sees them: mixed, but always the
 * same for a slot, so that the place in the list says nothing about the answer.
 */
export function shownOptions(scenario, slot) {
  const key = (option) => {
    let h = 2166136261;
    for (const ch of `${scenario.id}/${slot.id}/${option.id}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    // Spread the last characters over the whole number (they decide the order otherwise).
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return (h ^ (h >>> 13)) >>> 0;
  };
  return [...slot.options].sort((a, b) => key(a) - key(b));
}

// ─── validation ──────────────────────────────────────────────

const ID_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const AWS_URL_RE = /^https:\/\/(docs\.aws\.amazon\.com|aws\.amazon\.com)\//;

function isText(v) {
  return isObject(v) && typeof v.ja === 'string' && v.ja.trim() !== '' && typeof v.en === 'string' && v.en.trim() !== '';
}

/** Collect every `{ ja, en }` text of a scenario with its path (used by the ja/en completeness test). */
export function collectTexts(value, path = '', out = []) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => collectTexts(v, `${path}[${i}]`, out));
  } else if (isObject(value)) {
    if ('ja' in value || 'en' in value) {
      out.push({ path, text: value });
    } else {
      for (const [k, v] of Object.entries(value)) collectTexts(v, path ? `${path}.${k}` : k, out);
    }
  }
  return out;
}

function conditionRefs(cond, defaultSlot, out = []) {
  if (cond == null) return out;
  if (Array.isArray(cond.all)) cond.all.forEach((c) => conditionRefs(c, defaultSlot, out));
  else if (Array.isArray(cond.any)) cond.any.forEach((c) => conditionRefs(c, defaultSlot, out));
  else if (cond.not) conditionRefs(cond.not, defaultSlot, out);
  else out.push({ slot: cond.slot || defaultSlot, attr: cond.attr, option: cond.option, cond });
  return out;
}

/**
 * Validate scenario data. Returns a list of human-readable problems (empty when
 * the scenario is sound). With `deep` (default) every combination of selections
 * is simulated to check the rules stay consistent with the diagram.
 */
export function validateScenario(scenario, { deep = true, maxCombinations = 5000 } = {}) {
  const errors = [];
  const err = (msg) => errors.push(`${scenario?.id || '?'}: ${msg}`);
  if (!isObject(scenario)) return ['scenario is not an object'];

  if (!ID_RE.test(String(scenario.id || ''))) err('id must be kebab-case');
  if (!LEVELS.includes(scenario.level)) err(`level "${scenario.level}" is not one of ${LEVELS.join(', ')}`);
  if (!Array.isArray(scenario.exams) || !scenario.exams.length) err('exams must list at least one related exam id');
  if (!GENRES.includes(scenario.genre)) err(`genre "${scenario.genre}" is not one of ${GENRES.join(', ')}`);
  const source = isObject(scenario.source) ? scenario.source : {};
  if (!SOURCE_KINDS.includes(source.kind)) err(`source.kind must be one of ${SOURCE_KINDS.join(', ')}`);
  for (const key of ['site', 'title', 'note']) if (!isText(source[key])) err(`source.${key} needs ja and en text`);
  for (const locale of ['ja', 'en']) {
    if (!AWS_URL_RE.test(String(source.url?.[locale] || ''))) err(`source: ${locale} url must be an https page of AWS (${source.url?.[locale]})`);
  }
  for (const key of ['title', 'brief']) if (!isText(scenario[key])) err(`${key} needs ja and en text`);
  if (!Number.isInteger(scenario.layers) || scenario.layers < 2) err('layers must be an integer >= 2');

  const slots = Array.isArray(scenario.slots) ? scenario.slots : [];
  const nodes = Array.isArray(scenario.nodes) ? scenario.nodes : [];
  const zones = Array.isArray(scenario.zones) ? scenario.zones : [];
  const flows = Array.isArray(scenario.flows) ? scenario.flows : [];
  const events = Array.isArray(scenario.events) ? scenario.events : [];
  const requirements = Array.isArray(scenario.requirements) ? scenario.requirements : [];
  if (!slots.length) err('needs at least one slot');
  if (!flows.length) err('needs at least one flow');
  if (!events.length) err('needs at least one event');
  if (requirements.length < 3 || requirements.length > 5) err('needs 3 to 5 requirements');

  const unique = (items, label) => {
    const seen = new Set();
    for (const item of items) {
      if (!ID_RE.test(String(item?.id || ''))) err(`${label} id "${item?.id}" must be kebab-case`);
      if (seen.has(item?.id)) err(`duplicate ${label} id "${item?.id}"`);
      seen.add(item?.id);
    }
    return seen;
  };
  const slotIds = unique(slots, 'slot');
  const nodeIds = unique(nodes, 'node');
  const zoneIds = unique(zones, 'zone');
  const flowIds = unique(flows, 'flow');
  const eventIds = unique(events, 'event');
  const reqIds = unique(requirements, 'requirement');
  for (const id of slotIds) if (nodeIds.has(id)) err(`"${id}" is used as both a slot id and a node id`);

  for (const zone of zones) {
    if (!isText(zone.label)) err(`zone ${zone.id}: label needs ja and en`);
    if (zone.short && !isText(zone.short)) err(`zone ${zone.id}: short needs ja and en`);
    if (zone.kind && !ZONE_KINDS.includes(zone.kind)) err(`zone ${zone.id}: unknown kind "${zone.kind}"`);
    const [l0, l1] = zone.layers || [];
    const [n0, n1] = zone.lanes || [];
    if (!(Number.isInteger(l0) && Number.isInteger(l1) && l0 <= l1 && l0 >= 0 && l1 < scenario.layers)) err(`zone ${zone.id}: layers out of range`);
    if (!(Number.isInteger(n0) && Number.isInteger(n1) && n0 <= n1 && n0 >= 0 && n1 < LANE_COUNT)) err(`zone ${zone.id}: lanes out of range`);
  }

  const cells = new Set();
  for (const node of nodes) {
    if (!(Number.isInteger(node.layer) && node.layer >= 0 && node.layer < scenario.layers)) err(`node ${node.id}: layer out of range`);
    if (!(Number.isInteger(node.lane) && node.lane >= 0 && node.lane < LANE_COUNT)) err(`node ${node.id}: lane out of range`);
    const cell = `${node.layer}:${node.lane}`;
    if (cells.has(cell)) err(`node ${node.id}: cell ${cell} is already taken`);
    cells.add(cell);
    if (node.zone && !zoneIds.has(node.zone)) err(`node ${node.id}: unknown zone "${node.zone}"`);
    if (node.zone) {
      const zone = zones.find((z) => z.id === node.zone);
      if (zone && !(node.layer >= zone.layers[0] && node.layer <= zone.layers[1] && node.lane >= zone.lanes[0] && node.lane <= zone.lanes[1])) {
        err(`node ${node.id}: placed outside its zone "${node.zone}"`);
      }
    }
    if (node.slot) {
      if (!slotIds.has(node.slot)) err(`node ${node.id}: unknown slot "${node.slot}"`);
      if (typeof node.unit !== 'string' || !node.unit) err(`node ${node.id}: slot nodes need a unit`);
    } else {
      if (!GLYPHS.includes(node.glyph)) err(`node ${node.id}: unknown glyph "${node.glyph}"`);
      if (!isText(node.label)) err(`node ${node.id}: label needs ja and en`);
      if (node.short && !isText(node.short)) err(`node ${node.id}: short needs ja and en`);
    }
  }

  for (const slot of slots) {
    if (!isText(slot.label)) err(`slot ${slot.id}: label needs ja and en`);
    if (!isText(slot.ask)) err(`slot ${slot.id}: ask needs ja and en`);
    const mine = nodes.filter((n) => n.slot === slot.id);
    if (!mine.length) err(`slot ${slot.id}: has no node in the diagram`);
    const units = new Set(mine.map((n) => n.unit));
    if (units.size !== mine.length) err(`slot ${slot.id}: duplicate unit`);
    const options = Array.isArray(slot.options) ? slot.options : [];
    if (options.length < 3 || options.length > 4) err(`slot ${slot.id}: needs 3 or 4 options`);
    unique(options, `slot ${slot.id} option`);
    for (const option of options) {
      const where = `slot ${slot.id} option ${option.id}`;
      for (const key of ['name', 'short', 'desc']) if (!isText(option[key])) err(`${where}: ${key} needs ja and en`);
      if (!GLYPHS.includes(option.glyph)) err(`${where}: unknown glyph "${option.glyph}"`);
      const attrs = option.attrs || {};
      for (const required of ['cost', 'ops']) if (!Number.isFinite(attrs[required])) err(`${where}: attrs.${required} is required`);
      for (const [attr, value] of Object.entries(attrs)) {
        const def = ATTRIBUTES[attr];
        if (!def) {
          err(`${where}: unknown attribute "${attr}"`);
          continue;
        }
        if (def.type === 'bool' && typeof value !== 'boolean') err(`${where}: ${attr} must be boolean`);
        if (def.type === 'index' && !(Number.isInteger(value) && value >= 0 && value <= def.max)) err(`${where}: ${attr} must be an integer 0..${def.max}`);
        if (def.type === 'class' && !RECOVERY_CLASSES.includes(value)) err(`${where}: ${attr} must be one of ${RECOVERY_CLASSES.join(', ')}`);
      }
      const optUnits = option.units || {};
      if (!Object.keys(optUnits).length) err(`${where}: units must populate at least one node`);
      for (const [unit, role] of Object.entries(optUnits)) {
        if (!units.has(unit)) err(`${where}: unit "${unit}" has no node`);
        if (!UNIT_ROLES.includes(role)) err(`${where}: unknown role "${role}"`);
      }
      for (const [unit, glyph] of Object.entries(option.unitGlyphs || {})) {
        if (!units.has(unit)) err(`${where}: unitGlyphs unit "${unit}" has no node`);
        if (!GLYPHS.includes(glyph)) err(`${where}: unknown glyph "${glyph}"`);
      }
      for (const [unit, text] of Object.entries(option.unitShort || {})) {
        if (!units.has(unit)) err(`${where}: unitShort unit "${unit}" has no node`);
        if (!isText(text)) err(`${where}: unitShort.${unit} needs ja and en`);
      }
      for (const [flowId, list] of Object.entries(option.serve || {})) {
        if (!flowIds.has(flowId)) err(`${where}: serve refers to unknown flow "${flowId}"`);
        for (const unit of asArray(list)) if (!units.has(unit)) err(`${where}: serve unit "${unit}" has no node`);
      }
    }
  }

  for (const flow of flows) {
    if (!['request', 'hostile'].includes(flow.kind)) err(`flow ${flow.id}: kind must be request or hostile`);
    if (!isText(flow.label)) err(`flow ${flow.id}: label needs ja and en`);
    if (!Array.isArray(flow.path) || flow.path.length < 2) err(`flow ${flow.id}: path needs at least two stages`);
    for (const stage of flow.path || []) {
      for (const id of asArray(stage)) if (!slotIds.has(id) && !nodeIds.has(id)) err(`flow ${flow.id}: unknown stage member "${id}"`);
    }
    for (const role of flow.roles || []) if (!UNIT_ROLES.includes(role)) err(`flow ${flow.id}: unknown role "${role}"`);
  }

  for (const link of scenario.links || []) {
    for (const end of [link.from, link.to]) if (!nodeIds.has(end)) err(`link: unknown node "${end}"`);
    if (link.label && !isText(link.label)) err('link: label needs ja and en');
  }

  const checkCondition = (cond, defaultSlot, where) => {
    for (const ref of conditionRefs(cond, defaultSlot)) {
      const slot = slots.find((s) => s.id === ref.slot);
      if (!slot) {
        err(`${where}: condition refers to unknown slot "${ref.slot}"`);
        continue;
      }
      if (ref.option !== undefined) {
        for (const id of asArray(ref.option)) if (!slot.options.some((o) => o.id === id)) err(`${where}: condition refers to unknown option "${id}" of slot ${slot.id}`);
      } else if (!ATTRIBUTES[ref.attr]) {
        err(`${where}: condition reads unknown attribute "${ref.attr}"`);
      } else if (!['is', 'in', 'gte', 'lte'].some((k) => k in ref.cond)) {
        err(`${where}: condition on "${ref.attr}" needs is / in / gte / lte`);
      }
    }
  };

  const checkOutcome = (out, rule, where) => {
    if (!isObject(out)) return;
    const target = rule.at || rule.slot;
    const targetUnits = new Set(nodes.filter((n) => n.slot === target).map((n) => n.unit));
    const numbers = (value, label, lo, hi) => {
      const list = isObject(value) ? Object.entries(value) : [[null, value]];
      for (const [flowId, v] of list) {
        if (flowId !== null && !flowIds.has(flowId)) err(`${where}: ${label} refers to unknown flow "${flowId}"`);
        if (!(Number.isFinite(v) && v >= lo && v <= hi)) err(`${where}: ${label} must be between ${lo} and ${hi}`);
      }
    };
    if (out.pass !== undefined) numbers(out.pass, 'pass', 0, 1);
    if (out.latency !== undefined) numbers(out.latency, 'latency', 0, 3);
    if (out.stop !== undefined) {
      for (const fate of isObject(out.stop) ? Object.values(out.stop) : [out.stop]) if (!FATES[fate]) err(`${where}: unknown fate "${fate}"`);
    }
    if (out.sink !== undefined) {
      for (const id of isObject(out.sink) ? Object.values(out.sink) : [out.sink]) if (!nodeIds.has(id)) err(`${where}: sink "${id}" is not a node`);
    }
    for (const [unit, state] of Object.entries(out.units || {})) {
      if (!targetUnits.has(unit)) err(`${where}: units.${unit} is not a unit of slot ${target}`);
      if (!NODE_STATES.includes(state)) err(`${where}: unknown node state "${state}"`);
    }
    for (const [id, state] of Object.entries(out.nodes || {})) {
      if (!nodeIds.has(id)) err(`${where}: nodes.${id} is not a node`);
      if (!NODE_STATES.includes(state)) err(`${where}: unknown node state "${state}"`);
    }
    if (out.serve !== undefined) {
      const lists = Array.isArray(out.serve) ? [out.serve] : Object.values(out.serve || {});
      for (const list of lists) for (const unit of asArray(list)) if (!targetUnits.has(unit)) err(`${where}: serve unit "${unit}" is not a unit of slot ${target}`);
    }
    if (out.badge !== undefined) {
      const perUnit = isObject(out.badge) && !('ja' in out.badge) && !('en' in out.badge);
      for (const text of perUnit ? Object.values(out.badge) : [out.badge]) if (!isText(text)) err(`${where}: badge needs ja and en`);
    }
    if (out.clock !== undefined && !isText(out.clock)) err(`${where}: clock needs ja and en`);
    if (out.span !== undefined && !(Number.isFinite(out.span) && out.span >= 0)) err(`${where}: span must be a non-negative number`);
    for (const id of Object.keys(out.gauge || {})) {
      if (!(scenario.gauges || []).some((g) => g.id === id)) err(`${where}: gauge "${id}" is not declared in scenario.gauges`);
    }
  };

  const checkRules = (rules, where, allowSteps) => {
    for (const [i, rule] of (rules || []).entries()) {
      const at = `${where} rule #${i}`;
      if (!slotIds.has(rule.slot)) err(`${at}: unknown slot "${rule.slot}"`);
      if (rule.at && !slotIds.has(rule.at)) err(`${at}: unknown target slot "${rule.at}"`);
      if (rule.blame && !slotIds.has(rule.blame)) err(`${at}: unknown blame slot "${rule.blame}"`);
      checkCondition(rule.when, rule.slot, at);
      if (rule.why !== undefined) {
        if (!isText(rule.why)) err(`${at}: why needs ja and en`);
        if (!VERDICTS.includes(rule.verdict)) err(`${at}: verdict must be one of ${VERDICTS.join(', ')}`);
      }
      checkOutcome(rule, rule, at);
      for (const step of STEPS) {
        if (rule[step] === undefined) continue;
        if (!allowSteps) err(`${at}: baseline rules cannot have ${step}`);
        checkOutcome(rule[step], rule, `${at} ${step}`);
      }
    }
  };

  checkRules(scenario.baseline?.rules, 'baseline', false);
  for (const event of events) {
    if (!isText(event.title)) err(`event ${event.id}: title needs ja and en`);
    if (!isText(event.desc)) err(`event ${event.id}: desc needs ja and en`);
    if (!EVENT_ICONS.includes(event.icon)) err(`event ${event.id}: unknown icon "${event.icon}"`);
    for (const z of event.zoneDown || []) if (!zoneIds.has(z)) err(`event ${event.id}: unknown zone "${z}"`);
    for (const n of event.down || []) if (!nodeIds.has(n)) err(`event ${event.id}: unknown node "${n}"`);
    for (const loads of [event.load, event.impact?.load, event.settled?.load]) {
      for (const [flowId, v] of Object.entries(loads || {})) {
        if (!flowIds.has(flowId)) err(`event ${event.id}: load refers to unknown flow "${flowId}"`);
        if (!(Number.isFinite(v) && v >= 0)) err(`event ${event.id}: load must be a non-negative number`);
      }
    }
    if (!Array.isArray(event.rules) || !event.rules.length) err(`event ${event.id}: needs at least one rule`);
    checkRules(event.rules, `event ${event.id}`, true);
  }

  for (const gauge of scenario.gauges || []) {
    if (!ID_RE.test(String(gauge.id || ''))) err(`gauge id "${gauge.id}" must be kebab-case`);
    if (!isText(gauge.label)) err(`gauge ${gauge.id}: label needs ja and en`);
  }

  for (const req of requirements) {
    if (!PILLARS.includes(req.pillar)) err(`requirement ${req.id}: unknown pillar "${req.pillar}"`);
    if (!isText(req.text)) err(`requirement ${req.id}: text needs ja and en`);
    if (!isText(req.pass)) err(`requirement ${req.id}: pass needs ja and en`);
    if (!isText(req.fail)) err(`requirement ${req.id}: fail needs ja and en`);
    if (req.provenBy && !eventIds.has(req.provenBy)) err(`requirement ${req.id}: provenBy refers to unknown event "${req.provenBy}"`);
    const checks = asArray(req.checks || req.check);
    if (!checks.length) err(`requirement ${req.id}: needs a check`);
    for (const check of checks) {
      if (check.metric) {
        if (ATTRIBUTES[check.metric]?.type !== 'index') err(`requirement ${req.id}: metric "${check.metric}" is not an index attribute`);
        if (!Number.isFinite(check.max)) err(`requirement ${req.id}: metric check needs max`);
      } else if (check.flow) {
        if (!flowIds.has(check.flow)) err(`requirement ${req.id}: unknown flow "${check.flow}"`);
        if (!eventIds.has(check.event)) err(`requirement ${req.id}: unknown event "${check.event}"`);
        if (check.step && !['impact', 'settled', 'overall'].includes(check.step)) err(`requirement ${req.id}: unknown step "${check.step}"`);
      } else if (check.event && check.slot) {
        if (!eventIds.has(check.event)) err(`requirement ${req.id}: unknown event "${check.event}"`);
        for (const id of asArray(check.slot)) if (!slotIds.has(id)) err(`requirement ${req.id}: unknown slot "${id}"`);
      } else if (check.when) {
        if (check.event && !eventIds.has(check.event)) err(`requirement ${req.id}: unknown event "${check.event}"`);
        checkCondition(check.when, check.slotDefault, `requirement ${req.id}`);
      } else {
        err(`requirement ${req.id}: unrecognised check`);
      }
    }
  }

  const learnMore = Array.isArray(scenario.learnMore) ? scenario.learnMore : [];
  if (learnMore.length < 2 || learnMore.length > 4) err('learnMore needs 2 to 4 links');
  for (const link of learnMore) {
    if (!isText(link.title)) err('learnMore: title needs ja and en');
    for (const locale of ['ja', 'en']) {
      const url = link.url?.[locale];
      if (!AWS_URL_RE.test(String(url || ''))) err(`learnMore: ${locale} url must be an https AWS documentation URL (${url})`);
    }
  }

  const validSelection = (sel, where) => {
    for (const [slotId, optionId] of Object.entries(sel || {})) {
      const slot = slots.find((s) => s.id === slotId);
      if (!slot) err(`${where}: unknown slot "${slotId}"`);
      else if (!slot.options.some((o) => o.id === optionId)) err(`${where}: unknown option "${optionId}" for slot ${slotId}`);
    }
  };
  validSelection(scenario.solution, 'solution');
  for (const slot of slots) if (!scenario.solution?.[slot.id]) err(`solution: slot ${slot.id} has no model answer`);
  const traps = Array.isArray(scenario.traps) ? scenario.traps : [];
  if (!traps.length) err('traps must document at least one tempting wrong choice');
  for (const trap of traps) {
    validSelection(trap.pick, 'trap');
    if (!reqIds.has(trap.fails)) err(`trap: unknown requirement "${trap.fails}"`);
  }

  if (errors.length || !deep) return errors;

  // ── deep checks: simulate every combination ──
  const total = countCombinations(scenario);
  if (total > maxCombinations) {
    err(`too many combinations to verify (${total})`);
    return errors;
  }
  let threeStars = 0;
  const reported = new Set();
  const once = (msg) => {
    if (reported.has(msg)) return;
    reported.add(msg);
    err(msg);
  };
  for (const selections of enumerateSelections(scenario)) {
    const label = Object.values(selections).join(' + ');
    let result;
    try {
      result = simulate(scenario, selections);
    } catch (e) {
      once(`simulate threw for ${label}: ${e.message}`);
      continue;
    }
    if (result.stars === 3) threeStars += 1;
    for (const phase of result.phases) {
      for (const flow of scenario.flows) {
        const f = phase.flows[flow.id];
        if (f.load <= 0) continue;
        for (const stage of f.stages) {
          if (stage.share <= 0) continue;
          if (stage.pass > 0 && !stage.serving.length) once(`${phase.id}: flow ${flow.id} passes stage [${stage.members}] but nothing is serving (${label})`);
          if (stage.pass < 1 && !stage.stopNodes.length && !stage.serving.length) once(`${phase.id}: flow ${flow.id} stops at stage [${stage.members}] with no node to stop at (${label})`);
          if (stage.pass < 1 && flow.kind !== 'hostile' && !FATES[stage.stop]?.good && !stage.cause) once(`${phase.id}: flow ${flow.id} fails at [${stage.members}] without a rule (${label})`);
        }
      }
    }
    for (const req of result.requirements) {
      if (!req.passed && !req.explained) once(`requirement ${req.id} fails without a rule that explains it (${label})`);
    }
  }
  if (threeStars === 0) err('no combination earns three stars');

  const solved = simulate(scenario, scenario.solution);
  if (solved.complete && solved.stars !== 3) {
    err(`the model answer earns ${solved.stars} star(s); failing: ${solved.requirements.filter((r) => !r.passed).map((r) => r.id).join(', ')}`);
  }
  for (const trap of traps) {
    const picked = { ...scenario.solution, ...trap.pick };
    const result = simulate(scenario, picked);
    const name = Object.entries(trap.pick).map(([s, o]) => `${s}=${o}`).join(', ');
    if (!result.complete) continue;
    const req = result.requirements.find((r) => r.id === trap.fails);
    if (!req || req.passed) err(`trap ${name}: expected requirement "${trap.fails}" to fail`);
    if (result.stars === 3) err(`trap ${name}: still earns three stars`);
  }

  return errors;
}
