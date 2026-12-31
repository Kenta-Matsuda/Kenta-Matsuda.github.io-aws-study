// Stops this stack before it costs more than its monthly budget.
//
// AWS bills with a delay of hours, so AWS Budgets alone cannot stop anything in time.
// This function runs every 10 minutes, reads how much the stack was used from
// CloudWatch metrics (minutes old, not hours), prices that usage at the public list
// price and switches the stack off at a limit:
//
//   the month reaches 80% of the budget -> off until the 1st of the next month (UTC)
//   one day reaches 20% of the budget   -> off until the next day (UTC), so that a
//                                          single attack does not use up the month
//
// The estimate is meant to be too high, never too low: the free tier is ignored,
// every response is counted at the largest size, and what is not measured is in
// FIXED_USD at its maximum.
//
// "Off" = reserved concurrency 0 on the two functions of this stack. Lambda then
// answers 429 without running (or billing) anything, and nothing else in the stack
// can be reached from outside. The IAM role names those two functions, so nothing
// else in the account can be stopped by it.
//
// Second line: an AWS Budgets notification (real, billed cost) arrives through SNS
// and also stops the stack for the month.
//
// By hand: invoke with {"action":"stop"} or {"action":"resume"}.

// ap-northeast-1 list prices in USD, from the AWS Price List (checked 2027-01-01):
// https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/ap-northeast-1/index.json
export const PRICES = Object.freeze({
  lambdaRequest: 0.20 / 1e6,
  lambdaGbSecond: 0.0000133334, // arm64
  dynamoWriteUnit: 0.715 / 1e6,
  dynamoReadUnit: 0.1425 / 1e6,
  dynamoGbMonth: 0.285,
  logsGb: 0.76,
  egressGb: 0.114,
  s3GbMonth: 0.025,
});

export const FUNCTION_GB = 0.25; // MemorySize 256 of both functions
// Largest answer except /img: 50 leaderboard rows with four-byte names, plus headers.
export const MAX_RESPONSE_BYTES = 12000;

// Per month, at the maximum and without the free tier. Not worth measuring:
//   0.53  screenshots served: 100 a day x 1.5 MB x 31 days x $0.114
//   0.32  this function's metric calls: 7 x 4,464 runs x $0.01 per 1,000
//   0.10  the alarm that watches this function
//   0.05  this function's own run time, SSM/KMS, S3 requests
export const FIXED_USD = 1.0;

export const MONTH_STOP_RATIO = 0.8;
export const DAY_STOP_RATIO = 0.2;

const GB = 1e9;
const DAY_MS = 86400 * 1000;

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const usd = (n) => `$${n.toFixed(2)}`;

/** Cost of measured usage. Units: counts, milliseconds, bytes. */
export function usageCost(u) {
  return u.invocations * PRICES.lambdaRequest
    + (u.durationMs / 1000) * FUNCTION_GB * PRICES.lambdaGbSecond
    + u.writeUnits * PRICES.dynamoWriteUnit
    + u.readUnits * PRICES.dynamoReadUnit
    + (u.logBytes / GB) * PRICES.logsGb
    + ((u.invocations * MAX_RESPONSE_BYTES) / GB) * PRICES.egressGb;
}

/** A month of keeping what is stored now. */
export function storageCost({ tableBytes, bucketBytes }) {
  return (tableBytes / GB) * PRICES.dynamoGbMonth + (bucketBytes / GB) * PRICES.s3GbMonth;
}

export function createGuard(deps) {
  const {
    metricSum, // async (namespace, metric, dimensions, start, end) => [{ at: ms, sum }] per UTC day
    bucketBytes, // async (now) => number
    tableBytes, // async () => number
    readState, // async () => object
    writeState, // async (object) => void
    setConcurrency, // async (functionName, n | null) => void; null removes the setting
    setUrlOpen, // async (functionName, boolean) => void
    notify, // async (subject, message) => void
    now = () => new Date(),
    log = console.log,
    env = process.env,
  } = deps;
  const budget = Number(env.BUDGET_USD);
  const api = env.API_FUNCTION;
  const sender = env.SENDER_FUNCTION;
  const monthLimit = budget * MONTH_STOP_RATIO;
  const dayLimit = budget * DAY_STOP_RATIO;

  async function estimate() {
    const at = now();
    const start = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
    const today = Math.floor(at.getTime() / DAY_MS) * DAY_MS;
    const read = (ns, metric, dims) => metricSum(ns, metric, dims, start, at);
    const [invocations, apiMs, senderMs, writeUnits, readUnits, logBytes, inTable, inBucket] = await Promise.all([
      read('AWS/Lambda', 'Invocations', { FunctionName: api }),
      read('AWS/Lambda', 'Duration', { FunctionName: api }),
      read('AWS/Lambda', 'Duration', { FunctionName: sender }),
      read('AWS/DynamoDB', 'ConsumedWriteCapacityUnits', { TableName: env.TABLE_NAME }),
      read('AWS/DynamoDB', 'ConsumedReadCapacityUnits', { TableName: env.TABLE_NAME }),
      read('AWS/Logs', 'IncomingBytes', { LogGroupName: env.API_LOG_GROUP }),
      tableBytes(),
      bucketBytes(at),
    ]);
    const cost = (from) => {
      const sum = (points) => points.filter((p) => p.at >= from).reduce((n, p) => n + p.sum, 0);
      return usageCost({
        invocations: sum(invocations),
        durationMs: sum(apiMs) + sum(senderMs),
        writeUnits: sum(writeUnits),
        readUnits: sum(readUnits),
        logBytes: sum(logBytes),
      });
    };
    return {
      month: FIXED_USD + storageCost({ tableBytes: inTable, bucketBytes: inBucket }) + cost(start.getTime()),
      day: cost(today),
    };
  }

  /** Switch off. Safe to repeat. Returns how, because switching on has to undo it. */
  async function close() {
    let method = 'concurrency';
    try {
      await setConcurrency(api, 0);
    } catch (err) {
      // An account with a very small concurrency limit may refuse any reservation.
      // Requiring a signature on the URL also keeps strangers from running the function.
      console.error('guard_concurrency_refused', err?.name, err?.message);
      await setUrlOpen(api, false);
      method = 'url';
    }
    // The sender is started by our own schedule only, so its cost is bounded anyway.
    await setConcurrency(sender, 0).catch((err) => console.error('guard_sender_not_stopped', err?.name, err?.message));
    return method;
  }

  async function open(state) {
    if (state.method === 'url') await setUrlOpen(api, true);
    const reserved = Number(env.API_CONCURRENCY) || null;
    await setConcurrency(api, reserved);
    await setConcurrency(sender, null);
  }

  const nextMonth = () => { const d = now(); return isoDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); };
  const nextDay = () => isoDay(now().getTime() + DAY_MS);

  async function stop(reason, until, detail) {
    const method = await close();
    await writeState({ status: 'stopped', reason, until, method, since: now().toISOString() });
    await notify(`AWS Study Navigator: stopped (${reason})`, [
      detail,
      '',
      until
        ? `${until} 09:00（日本時間）以降に自動で再開します。`
        : '自動では再開しません。',
      '止まっている機能: フィードバック送信、Good / Bad の記録、ランキング、スマホ通知。',
      '学習の機能（問題、模試、教材）はそのまま使えます。',
      '手順: リポジトリの docs/issues/aws-cost-guard.md',
    ].join('\n'));
    return { status: 'stopped', reason, until };
  }

  async function resume(state, detail) {
    await open(state);
    await writeState({ status: 'running', since: now().toISOString() });
    await notify('AWS Study Navigator: resumed', detail);
    return { status: 'running' };
  }

  async function tick() {
    const state = await readState();
    const stopped = state.status === 'stopped';
    // Repeated in case the last attempt was cut short or a deploy changed something.
    if (stopped) await close();
    const cost = await estimate();
    const summary = `今月の見積もり ${usd(cost.month)}（予算 ${usd(budget)}）、今日の分 ${usd(cost.day)}。`;
    const overMonth = cost.month >= monthLimit;
    const overDay = cost.day >= dayLimit;

    let result = { status: state.status || 'running' };
    if (stopped) {
      const due = Boolean(state.until) && isoDay(now().getTime()) >= state.until;
      if (due && !overMonth && !overDay) result = await resume(state, `再開しました。${summary}`);
    } else if (overMonth) {
      result = await stop('month', nextMonth(), `今月の見積もりが上限 ${usd(monthLimit)} に達したので止めました。${summary}`);
    } else if (overDay) {
      result = await stop('day', nextDay(), `1 日の見積もりが上限 ${usd(dayLimit)} に達したので止めました。${summary}`);
    }
    const out = { ...result, month: Number(cost.month.toFixed(4)), day: Number(cost.day.toFixed(4)) };
    log('cost_guard', JSON.stringify(out));
    return out;
  }

  return async function run(event) {
    const topic = event?.Records?.[0]?.Sns?.TopicArn;
    if (topic) {
      if (topic !== env.BUDGET_TOPIC_ARN) return { status: 'ignored' };
      const state = await readState();
      // Stopped by hand: keep it that way, without a date to start again.
      if (state.status === 'stopped' && !state.until) return { status: 'stopped', reason: state.reason };
      return stop('budget', nextMonth(), `AWS の請求額が予算 ${usd(budget)} の 80% を超えたという通知を受けて止めました。`);
    }
    if (event?.action === 'stop') return stop('manual', null, '手動で止めました。再開するには {"action":"resume"} で実行してください。');
    if (event?.action === 'resume') return resume(await readState(), '手動で再開しました。上限を超えたままなら、10 分以内にまた止まります。');
    return tick();
  };
}

// --- AWS wiring (only evaluated in Lambda; tests import createGuard) ---

let cachedRun = null;

async function buildAwsGuard() {
  const { CloudWatchClient, GetMetricStatisticsCommand } = await import('@aws-sdk/client-cloudwatch');
  const { DynamoDBClient, DescribeTableCommand } = await import('@aws-sdk/client-dynamodb');
  const {
    LambdaClient, PutFunctionConcurrencyCommand, DeleteFunctionConcurrencyCommand, UpdateFunctionUrlConfigCommand,
  } = await import('@aws-sdk/client-lambda');
  const { SSMClient, GetParameterCommand, PutParameterCommand } = await import('@aws-sdk/client-ssm');
  const { SNSClient, PublishCommand } = await import('@aws-sdk/client-sns');
  const options = { maxAttempts: 6 };
  const cloudwatch = new CloudWatchClient(options);
  const dynamo = new DynamoDBClient(options);
  const lambda = new LambdaClient(options);
  const ssm = new SSMClient(options);
  const sns = new SNSClient(options);
  const { env } = process;

  const statistics = async (Namespace, MetricName, dimensions, StartTime, EndTime, Statistic) => {
    // GetMetricStatistics and not GetMetricData: only the former has a free tier.
    const out = await cloudwatch.send(new GetMetricStatisticsCommand({
      Namespace,
      MetricName,
      Dimensions: Object.entries(dimensions).map(([Name, Value]) => ({ Name, Value })),
      StartTime,
      EndTime,
      Period: 86400,
      Statistics: [Statistic],
    }));
    return (out.Datapoints || []).map((p) => ({ at: p.Timestamp.getTime(), sum: p[Statistic] || 0 }));
  };

  return createGuard({
    metricSum: (ns, metric, dims, start, end) => statistics(ns, metric, dims, start, end, 'Sum'),
    bucketBytes: async (at) => {
      // Published once a day, sometimes late.
      const points = await statistics('AWS/S3', 'BucketSizeBytes', { BucketName: env.IMAGES_BUCKET, StorageType: 'StandardStorage' }, new Date(at.getTime() - 4 * DAY_MS), at, 'Average');
      return Math.max(0, ...points.map((p) => p.sum));
    },
    tableBytes: async () => (await dynamo.send(new DescribeTableCommand({ TableName: env.TABLE_NAME }))).Table?.TableSizeBytes || 0,
    readState: async () => JSON.parse((await ssm.send(new GetParameterCommand({ Name: env.STATE_PARAM }))).Parameter.Value),
    // Not in the table: an attack may be using up the table's throughput right now.
    writeState: (state) => ssm.send(new PutParameterCommand({ Name: env.STATE_PARAM, Value: JSON.stringify(state), Overwrite: true })),
    setConcurrency: (FunctionName, n) => lambda.send(n === null
      ? new DeleteFunctionConcurrencyCommand({ FunctionName })
      : new PutFunctionConcurrencyCommand({ FunctionName, ReservedConcurrentExecutions: n })),
    setUrlOpen: (FunctionName, open) => lambda.send(new UpdateFunctionUrlConfigCommand({ FunctionName, AuthType: open ? 'NONE' : 'AWS_IAM' })),
    notify: (Subject, Message) => sns.send(new PublishCommand({ TopicArn: env.NOTICE_TOPIC_ARN, Subject, Message }))
      .catch((err) => console.error('guard_notice_failed', err?.name, err?.message)),
  });
}

export async function handler(event) {
  if (!cachedRun) cachedRun = await buildAwsGuard();
  return cachedRun(event);
}
