import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { createGuard, FIXED_USD, FUNCTION_GB, MAX_RESPONSE_BYTES, PRICES, storageCost, usageCost } from '../infra/feedback/src/costGuard.mjs';
import { createHandler, MAX_SMALL_BODY_BYTES } from '../infra/feedback/src/index.mjs';
import { BURST_PER_MINUTE, clientNetwork, DAILY_LIMITS } from '../infra/feedback/src/limits.mjs';

/**
 * The monthly cost ceiling of the backend: the guard that switches it off
 * (costGuard.mjs), the limits on the public endpoint (limits.mjs) and the template
 * settings the calculation relies on. No browser, no network, no AWS.
 */

const ORIGIN = 'https://kenta-matsuda.github.io';
const DAY_MS = 86400 * 1000;
const template = readFileSync(new URL('../infra/feedback/template.yaml', import.meta.url), 'utf8');
const block = (name) => template.split(new RegExp(`\\n  ${name}:\\n`))[1].split(/\n  \w+:\n/)[0];
const setting = (name) => Number(template.match(new RegExp(`${name}: (\\d+)`))[1]);

const ENV = {
  BUDGET_USD: '5',
  API_FUNCTION: 'api',
  API_CONCURRENCY: '5',
  API_LOG_GROUP: '/aws/lambda/api',
  SENDER_FUNCTION: 'sender',
  TABLE_NAME: 'tbl',
  BUDGET_TOPIC_ARN: 'arn:aws:sns:ap-northeast-1:1:budget',
};

/** A stack whose usage is a list of { at, writeUnits, ... } and that can be switched off. */
function setup({ start = '2027-01-10T00:00:00Z', env = {}, refuseConcurrency = false } = {}) {
  const s = {
    now: Date.parse(start),
    usage: [],
    concurrency: { api: 5 },
    urlOpen: true,
    state: { status: 'running' },
    mails: [],
    tableBytes: 0,
    metricDelayMs: 0,
  };
  const FIELD = {
    'Invocations api': 'invocations',
    'Duration api': 'durationMs',
    'ConsumedWriteCapacityUnits tbl': 'writeUnits',
    'ConsumedReadCapacityUnits tbl': 'readUnits',
    'IncomingBytes /aws/lambda/api': 'logBytes',
  };
  s.run = createGuard({
    metricSum: async (_ns, metric, dims, from, to) => {
      const field = FIELD[`${metric} ${Object.values(dims)[0]}`];
      const days = new Map();
      for (const u of s.usage) {
        if (u.at < from.getTime() || u.at >= to.getTime() - s.metricDelayMs || !u[field]) continue;
        const day = Math.floor(u.at / DAY_MS) * DAY_MS;
        days.set(day, (days.get(day) || 0) + u[field]);
      }
      return [...days].map(([at, sum]) => ({ at, sum }));
    },
    bucketBytes: async () => 0,
    tableBytes: async () => s.tableBytes,
    readState: async () => s.state,
    writeState: async (v) => { s.state = v; },
    setConcurrency: async (fn, n) => {
      if (refuseConcurrency && n !== null) throw Object.assign(new Error('below its minimum'), { name: 'InvalidParameterValueException' });
      if (n === null) delete s.concurrency[fn]; else s.concurrency[fn] = n;
    },
    setUrlOpen: async (_fn, open) => { s.urlOpen = open; },
    notify: async (subject, message) => { s.mails.push({ subject, message }); },
    now: () => new Date(s.now),
    log: () => {},
    env: { ...ENV, ...env },
  });
  s.tick = (iso) => { s.now = Date.parse(iso); return s.run({}); };
  // $0.715 of table writes.
  s.write = (iso, millions) => s.usage.push({ at: Date.parse(iso), writeUnits: millions * 1e6 });
  return s;
}

test.describe('cost guard', () => {
  test('ordinary use keeps the stack running and sends nothing', async () => {
    const s = setup();
    // Five times the busiest month so far.
    s.usage.push({ at: Date.parse('2027-01-05T00:00:00Z'), invocations: 100000, durationMs: 100000 * 60, writeUnits: 500000, readUnits: 200000, logBytes: 1e6 });
    expect(await s.tick('2027-01-10T00:00:00Z')).toMatchObject({ status: 'running' });
    expect(s.concurrency).toEqual({ api: 5 });
    expect(s.mails).toHaveLength(0);
  });

  test('stops at 80% of the budget and starts again next month', async () => {
    const s = setup();
    for (let d = 1; d <= 5; d += 1) s.write(`2027-01-0${d}T12:00:00Z`, 0.9); // $0.64 a day
    expect(await s.tick('2027-01-05T13:00:00Z')).toMatchObject({ status: 'stopped', reason: 'month', until: '2027-02-01' });
    expect(s.concurrency).toEqual({ api: 0, sender: 0 });
    expect(s.mails[0].subject).toMatch(/^[\x20-\x7e]{1,99}$/); // SNS allows ASCII only
    expect(s.mails[0].message).toContain('2027-02-01');

    expect(await s.tick('2027-01-31T23:59:00Z')).toMatchObject({ status: 'stopped' });
    expect(s.mails).toHaveLength(1);
    expect(await s.tick('2027-02-01T00:01:00Z')).toMatchObject({ status: 'running' });
    expect(s.concurrency).toEqual({ api: 5 });
    expect(s.mails).toHaveLength(2);
  });

  test('one bad day stops only that day', async () => {
    const s = setup();
    s.write('2027-01-10T03:00:00Z', 1.5); // $1.07
    expect(await s.tick('2027-01-10T04:00:00Z')).toMatchObject({ status: 'stopped', reason: 'day', until: '2027-01-11' });
    expect(await s.tick('2027-01-10T23:50:00Z')).toMatchObject({ status: 'stopped' });
    expect(await s.tick('2027-01-11T00:05:00Z')).toMatchObject({ status: 'running' });
  });

  test('does not start again while the month is over its limit', async () => {
    const s = setup();
    for (const d of [10, 11, 12]) s.write(`2027-01-${d}T01:00:00Z`, 1.45);
    expect(await s.tick('2027-01-12T02:00:00Z')).toMatchObject({ status: 'stopped', reason: 'month' });
    s.state = { ...s.state, until: '2027-01-13' }; // as if it had been stopped for the day only
    expect(await s.tick('2027-01-13T00:10:00Z')).toMatchObject({ status: 'stopped' });
    expect(s.concurrency.api).toBe(0);
  });

  test('stored data counts, so it cannot pile up from month to month unseen', async () => {
    const s = setup();
    s.tableBytes = 11e9; // $3.14 a month
    expect(await s.tick('2027-01-10T00:00:00Z')).toMatchObject({ status: 'stopped', reason: 'month' });
    expect(storageCost({ tableBytes: 0, bucketBytes: 1e9 })).toBeCloseTo(0.025, 6);
  });

  test('a billing notification stops it too, any other topic does not', async () => {
    const s = setup();
    const sns = (TopicArn) => ({ Records: [{ Sns: { TopicArn, Message: '{"action":"resume"}' } }] });
    expect(await s.run(sns('arn:aws:sns:ap-northeast-1:1:other'))).toEqual({ status: 'ignored' });
    expect(s.concurrency.api).toBe(5);
    expect(await s.run(sns(ENV.BUDGET_TOPIC_ARN))).toMatchObject({ status: 'stopped', reason: 'budget', until: '2027-02-01' });
    expect(s.concurrency.api).toBe(0);
  });

  test('stop and resume by hand', async () => {
    const s = setup();
    await s.run({ action: 'stop' });
    await s.run({ Records: [{ Sns: { TopicArn: ENV.BUDGET_TOPIC_ARN } }] });
    expect(await s.tick('2027-03-01T00:00:00Z')).toMatchObject({ status: 'stopped' });
    expect(await s.run({ action: 'resume' })).toMatchObject({ status: 'running' });
    expect(s.concurrency).toEqual({ api: 5 });
  });

  test('closes the URL when the account cannot reserve concurrency, and opens it again', async () => {
    const s = setup({ env: { API_CONCURRENCY: '0' }, refuseConcurrency: true });
    await s.run({ action: 'stop' });
    expect(s.urlOpen).toBe(false);
    await s.run({ action: 'resume' });
    expect(s.urlOpen).toBe(true);
    expect(s.concurrency.api).toBeUndefined();
  });

  test('a failed measurement is an error (the alarm sees it), not a cost of zero', async () => {
    const run = createGuard({
      metricSum: async () => { throw new Error('metrics down'); },
      bucketBytes: async () => 0,
      tableBytes: async () => 0,
      readState: async () => ({ status: 'running' }),
      now: () => new Date('2027-01-10T00:00:00Z'),
      env: ENV,
    });
    await expect(run({})).rejects.toThrow('metrics down');
  });

  // The largest hourly cost the settings in the template allow.
  const concurrency = Number(block('ApiConcurrency').match(/Default: (\d+)/)[1]);
  const LOG_BYTES_PER_ERROR = 1000;
  const flood = (seconds) => ({
    invocations: concurrency * 10 * seconds, // Lambda: at most 10 requests/s per reserved unit
    durationMs: concurrency * 1000 * seconds,
    writeUnits: setting('MaxWriteRequestUnits') * seconds,
    readUnits: setting('MaxReadRequestUnits') * seconds,
    logBytes: concurrency * 10 * seconds * LOG_BYTES_PER_ERROR,
  });

  test('a flood without pause for the whole month stays below the budget', async () => {
    test.setTimeout(60000);
    const perHour = usageCost(flood(3600));
    expect(perHour).toBeLessThan(0.7);

    const s = setup({ start: '2027-01-01T00:00:00Z' });
    s.metricDelayMs = 15 * 60000; // CloudWatch is usually faster
    const end = Date.parse('2027-02-01T00:00:00Z');
    const stepMs = 10 * 60000;
    let spent = 0;
    for (let at = s.now; at < end; at += stepMs) {
      s.now = at;
      await s.run({});
      if (s.concurrency.api === 0) continue;
      s.usage.push({ at, ...flood(stepMs / 1000) });
      spent += usageCost(flood(stepMs / 1000));
    }
    const total = FIXED_USD + spent;
    console.log(`flood: $${perHour.toFixed(3)} an hour, worst month $${total.toFixed(2)}`);
    expect(total).toBeGreaterThan(4);
    expect(total).toBeLessThan(5);
  });

  test('the assumptions behind the estimate hold', async () => {
    expect(PRICES.dynamoWriteUnit * 1e6).toBeCloseTo(0.715, 6);
    expect(template.match(/MemorySize: (\d+)/g)).toEqual(Array(3).fill(`MemorySize: ${FUNCTION_GB * 1024}`));
    // 1.5 MB is MAX_IMAGE_BYTES; the rest of FIXED_USD is listed in costGuard.mjs.
    expect(DAILY_LIMITS.image_view * 31 * 1.5 * 1024 * 1024 / 1e9 * PRICES.egressGb).toBeLessThan(0.56);

    // The largest leaderboard page.
    const item = (i) => ({ sk: { S: i.toString(16).padStart(20, 'f') }, name: { S: '😀'.repeat(30) }, xp: { N: '99999999' }, updated_at: { S: '2027-01-01T00:00:00.000Z' } });
    const handler = createHandler({
      ddb: { query: async () => ({ Items: Array.from({ length: 200 }, (_, i) => item(i)) }) },
      getGithubToken: async () => null,
      env: { TABLE_NAME: 'tbl', ALLOWED_ORIGINS: ORIGIN },
    });
    const res = await handler({
      rawPath: '/leaderboard',
      headers: { origin: ORIGIN },
      queryStringParameters: { period: 'all', limit: '1000', me: 'f'.repeat(20) },
      requestContext: { http: { method: 'GET', sourceIp: '203.0.113.5' } },
    });
    expect(res.statusCode).toBe(200);
    expect(Buffer.byteLength(res.body) + 1000).toBeLessThan(MAX_RESPONSE_BYTES);
  });
});

test.describe('limits on the public endpoint', () => {
  function api({ images = new Map(), at = '2027-01-10T00:00:00Z', failWith = null } = {}) {
    const counters = new Map();
    const s = { now: Date.parse(at), writes: 0, puts: [], issues: [] };
    const handler = createHandler({
      ddb: {
        async updateItem(p) {
          s.writes += 1;
          if (failWith) throw Object.assign(new Error('x'), { name: failWith });
          const key = `${p.Key.pk.S}|${p.Key.sk.S}`;
          const v = p.ExpressionAttributeValues;
          if (counters.has(key) && counters.get(key) >= Number(v[':max'].N)) throw Object.assign(new Error('cond'), { name: 'ConditionalCheckFailedException' });
          counters.set(key, (counters.get(key) || 0) + Number(v[':one'].N));
        },
        putItem: async (p) => { s.puts.push(p.Item); },
        batchWrite: async (_t, items) => { s.puts.push(...items); },
      },
      getGithubToken: async () => 'tok',
      fetchImpl: async (_url, init) => { s.issues.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ number: 1, html_url: 'u' }) }; },
      putImage: async (key, bytes) => { images.set(key, bytes); },
      getImage: async (key) => images.get(key) || null,
      now: () => new Date(s.now),
      env: { TABLE_NAME: 'tbl', GITHUB_REPO: 'o/r', ALLOWED_ORIGINS: ORIGIN, ACCEPT_SUBMISSIONS: 'true' },
    });
    s.send = async (method, path, { body, ip = '203.0.113.5', origin = ORIGIN } = {}) => {
      const res = await handler({
        rawPath: path,
        headers: { origin },
        requestContext: { http: { method, sourceIp: ip }, domainName: 'abc.lambda-url.ap-northeast-1.on.aws' },
        body: typeof body === 'string' ? body : JSON.stringify(body || {}),
      });
      return { ...res, json: res.isBase64Encoded ? null : JSON.parse(res.body) };
    };
    return s;
  }
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]).toString('base64');
  const feedback = (images) => ({ text: 'hello', elapsedMs: 5000, ...(images && { images }) });

  test('an IPv6 customer cannot get around the limits by changing address', () => {
    expect(clientNetwork('203.0.113.5')).toBe('203.0.113.5');
    expect(clientNetwork('::ffff:203.0.113.5')).toBe('203.0.113.5');
    expect(clientNetwork('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
    expect(clientNetwork('2001:0DB8:1:2::1')).toBe('2001:db8:1:2::/64');
    expect(clientNetwork('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(clientNetwork('::1')).toBe('0:0:0:0::/64');
  });

  test('a burst from one address stops costing table writes', async () => {
    const s = api();
    const vote = { events: [{ targetType: 'ai', targetId: 'x', value: 'good' }] };
    const codes = [];
    for (let i = 0; i < BURST_PER_MINUTE + 20; i += 1) codes.push((await s.send('POST', '/votes', { body: vote })).statusCode);
    expect(codes.filter((c) => c === 202)).toHaveLength(30);
    expect(codes.at(-1)).toBe(429);
    expect(s.writes).toBe(31); // the refusal is remembered after the first one
    s.now += 60000;
    expect((await s.send('POST', '/votes', { body: vote })).statusCode).toBe(202);
  });

  test('feedback is capped per day for everyone together', async () => {
    const s = api();
    const codes = [];
    for (let i = 0; i < DAILY_LIMITS.feedback + 5; i += 1) codes.push(await s.send('POST', '/feedback', { body: feedback(), ip: `198.51.100.${i}` }));
    expect(codes.filter((r) => r.statusCode === 201)).toHaveLength(DAILY_LIMITS.feedback);
    expect(codes.at(-1)).toMatchObject({ statusCode: 429, json: { error: 'daily_limit' } });
    expect(s.issues).toHaveLength(DAILY_LIMITS.feedback);
    s.now += DAY_MS;
    expect((await s.send('POST', '/feedback', { body: feedback() })).statusCode).toBe(201);
  });

  test('stored screenshots are capped by number, not by request', async () => {
    const images = new Map();
    const s = api({ images });
    for (let i = 0; i < 15; i += 1) await s.send('POST', '/feedback', { body: feedback([{ data: png }, { data: png }, { data: png }]), ip: `198.51.100.${i}` });
    expect(images.size).toBe(DAILY_LIMITS.image_upload);
  });

  test('serves a screenshot to GitHub, a limited number of times a day', async () => {
    const s = api();
    await s.send('POST', '/feedback', { body: feedback([{ data: png }]) });
    const url = s.issues[0].body.match(/!\[screenshot 1\]\((.+)\)/)[1];
    expect(url).toMatch(/^https:\/\/abc\.lambda-url\.ap-northeast-1\.on\.aws\/img\/fb\/2027\/01\/[0-9a-f]{32}\.png$/);
    const { pathname } = new URL(url);

    const res = await s.send('GET', pathname, { origin: '' });
    expect(res).toMatchObject({ statusCode: 200, isBase64Encoded: true, body: png });
    expect(res.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff' });
    expect((await s.send('GET', pathname.replace(/[0-9a-f]{32}/, '0'.repeat(32)), { origin: '' })).statusCode).toBe(404);
    for (const path of ['/img/other/x.png', '/img/fb/2027/01/../../x.png']) expect((await s.send('GET', path, { origin: ORIGIN })).statusCode).toBe(404);

    let last;
    for (let i = 0; i < DAILY_LIMITS.image_view; i += 1) last = await s.send('GET', pathname, { origin: '', ip: `198.51.100.${i}` });
    expect(last).toMatchObject({ statusCode: 429, json: { error: 'daily_limit' } });
  });

  test('only feedback may send a large body', async () => {
    const s = api();
    const big = JSON.stringify({ pad: 'x'.repeat(MAX_SMALL_BODY_BYTES) });
    expect((await s.send('POST', '/votes', { body: big })).statusCode).toBe(413);
    expect((await s.send('POST', '/feedback', { body: big })).statusCode).toBe(400);
  });

  test('a table at its maximum answers "busy" without writing a log line', async () => {
    const s = api({ failWith: 'ThrottlingException' });
    const logged = [];
    const { error } = console;
    console.error = (...a) => logged.push(a);
    try {
      const res = await s.send('POST', '/votes', { body: { events: [{ targetType: 'ai', targetId: 'x', value: 'good' }] } });
      expect(res).toMatchObject({ statusCode: 503, json: { error: 'busy' } });
    } finally {
      console.error = error;
    }
    expect(logged).toHaveLength(0);
  });
});

test.describe('SAM template: the ceiling', () => {
  test('the public function and the table are capped, and nothing is served without a limit', () => {
    expect(block('FeedbackFunction')).toContain('ReservedConcurrentExecutions: !If [ReserveApiConcurrency, !Ref ApiConcurrency');
    expect(block('FeedbackFunction')).toContain('SystemLogLevel: WARN');
    expect(block('FeedbackTable')).toContain('OnDemandThroughput:');
    expect(template).not.toContain('AWS::CloudFront::');
    expect(template.match(/AuthType: NONE/g)).toHaveLength(1);
  });

  test('the guard can switch off this stack only', () => {
    const guard = block('CostGuardFunction');
    const statements = guard.slice(guard.indexOf('Policies:'), guard.indexOf('Events:')).split('- Effect: Allow').slice(1);
    for (const st of statements.filter((x) => /Resource: '\*'/.test(x))) {
      expect(st.match(/\w+:\w+(?=\n)/g)).toEqual(['cloudwatch:GetMetricStatistics']);
    }
    const lambda = statements.filter((x) => x.includes('lambda:')).join('');
    expect(lambda.match(/!GetAtt \w+\.Arn/g)).toEqual(['!GetAtt FeedbackFunction.Arn', '!GetAtt PushSenderFunction.Arn', '!GetAtt FeedbackFunction.Arn']);
  });

  test('the budget counts this stack only, and everything billed carries its tag', () => {
    expect(block('CostBudget')).toContain('Key: user:Project');
    expect(block('MonthlyBudgetUsd')).toContain('Default: 5');
    for (const name of ['FeedbackTable', 'ImagesBucket', 'FeedbackFunctionLogGroup', 'PushSenderLogGroup', 'CostGuardLogGroup']) {
      expect(block(name), name).toContain('{ Key: Project, Value: aws-study-navigator }');
    }
    expect(template).toMatch(/Globals:\n {2}Function:\n {4}Tags: \{ Project: aws-study-navigator \}/);
  });
});
