import { test, expect } from '@playwright/test';
import {
  ASK_RULES,
  FEEDBACK_TEXT_MAX,
  FEEDBACK_URL_MAX,
  MIN_COMPOSE_MS as CLIENT_MIN_COMPOSE_MS,
  NOTE_MAX,
  PULSE_STORAGE_KEY,
  REPORT_REASONS,
  SESSION_CHIPS,
  SESSION_RATINGS,
  VOTE_BATCH_MAX,
  XP_RULES,
  activeDayCount,
  answerNps,
  buildFeatureIdeaText,
  buildFeedbackPayload,
  buildNpsReasonText,
  buildPageContext,
  buildQuestionReportText,
  buildSessionCommentText,
  categoryForQuestionSource,
  classifyOutcome,
  clipText,
  createPulseState,
  currentFeatureVote,
  dayDiff,
  enqueueFeedback,
  enqueueVotes,
  explainAsk,
  flushPulseQueue,
  getQuestionReport,
  getSessionReaction,
  isoWeekKey,
  localDayKey,
  markChangelogSeen,
  nextPrompt,
  normalizePulseState,
  notePromptDismissed,
  notePromptShown,
  noteVisit,
  npsBucket,
  planPulseXp,
  questionKey,
  queueCounts,
  rateSession,
  readPulseState,
  reportQuestion,
  setFormMood,
  shouldAskNow,
  toggleSessionChip,
  unseenChangelog,
  validateWrittenText,
  voteFeature,
  writePulseState,
} from '../js/pulse.js';
import {
  FEEDBACK_MAX_LENGTH,
  MAX_URLS_IN_FEEDBACK,
  MAX_VOTE_EVENTS,
  MIN_COMPOSE_MS,
  validateFeedback,
  validateVotes,
} from '../infra/feedback/src/index.mjs';
import { CHANGELOG } from '../js/data/changelog.js';
import { FEATURE_POLL } from '../js/data/feature-poll.js';

/**
 * Feedback pulse (docs/issues/feedback-pulse.md): one-tap reactions, question
 * reports, the recommend score, the feature vote and the changelog panel.
 *
 * The pure-logic half proves that everything the client sends passes the
 * validators of the DEPLOYED backend (infra/feedback/src/index.mjs — the
 * validators are unchanged since the deployed revision), so the feature needs
 * no redeploy. The browser half checks the wiring.
 */

// Local-time constructor: the logic works on local days, so tests must not
// depend on the machine's time zone.
const at = (y, m, d, hh = 10, mm = 0) => new Date(y, m - 1, d, hh, mm, 0);

const LONG_QUESTION = `${'ある企業は、複数の AWS アカウントで稼働する Web アプリケーションのログを一元的に集約し、90 日間は即座に検索でき、その後は 7 年間低コストで保管する必要があります。'.repeat(8)} 詳細は https://docs.aws.amazon.com/ja_jp/AmazonS3/latest/userguide/ を参照 😀😀😀`;
const LONG_CHOICES = [
  `A. ${'Amazon CloudWatch Logs のサブスクリプションフィルターで Amazon Data Firehose に配信し、Amazon S3 に保存して S3 ライフサイクルで S3 Glacier Deep Archive に移行する。'.repeat(3)} https://aws.amazon.com/jp/s3/`,
  `B. ${'各アカウントの Amazon EC2 インスタンスにログを保存し、定期的に手動でダウンロードする。'.repeat(4)}`,
  `C. ${'Amazon OpenSearch Service に 7 年間保存する。'.repeat(6)} http://example.com/a http://example.com/b`,
  `D. ${'AWS CloudTrail の証跡だけを有効化し、アプリケーションログは保存しない。'.repeat(5)}`,
];

const QUESTION = { question: LONG_QUESTION, choices: LONG_CHOICES, correctIndex: 0, userAnswer: 2 };
const SESSION_CTX = {
  examId: 'saa-c03', mode: 'quick5', source: 'ai', provider: 'gemini', model: 'gemini-3-flash-preview',
  setId: 'set_mabc123_x1y2z3', total: 5, correct: 4, lang: 'ja',
};
const REPORT_CTX = { ...SESSION_CTX, questionId: 'q_mabc456_q1w2e3', domainId: 2, taskId: '2.1', view: 'explanation' };

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

/** Assert that the deployed /votes validator stores exactly what we send. */
function expectVotesAccepted(events) {
  expect(events.length).toBeGreaterThan(0);
  const stored = validateVotes({ events });
  expect(stored).toEqual(events);
  for (const e of events) {
    expect(e.targetType).toBe('ai');
    expect(e.targetId.startsWith('pulse|')).toBe(true);
    expect(e.meta.ai_kind.startsWith('pulse_')).toBe(true);
  }
}

test.describe('pulse – server contract (deployed validators)', () => {
  test('client limits mirror the server constants', () => {
    expect(FEEDBACK_TEXT_MAX).toBe(FEEDBACK_MAX_LENGTH);
    expect(FEEDBACK_URL_MAX).toBe(MAX_URLS_IN_FEEDBACK);
    expect(CLIENT_MIN_COMPOSE_MS).toBe(MIN_COMPOSE_MS);
    expect(VOTE_BATCH_MAX).toBe(MAX_VOTE_EVENTS);
  });

  test('session rating, chips, report, NPS, feature vote and mood all pass validateVotes unchanged', () => {
    const now = at(2026, 12, 24);
    let state = createPulseState();

    const rated = rateSession(state, { sessionId: 'qs_1', rating: 3, ctx: SESSION_CTX }, now);
    expectVotesAccepted(rated.events);
    expect(rated.events[0]).toMatchObject({
      targetId: 'pulse|session|saa-c03|quick5|ai|r3', action: 'set', value: 'good',
      meta: { exam_id: 'saa-c03', ai_kind: 'pulse_session', ai_task_id: 'set_mabc123_x1y2z3' },
    });
    expect(rated.events[0].meta.ai_term).toContain('r=3');
    expect(rated.events[0].meta.ai_term).toContain('p=gemini');
    expect(rated.events[0].meta.ai_term).toContain('m=gemini-3-flash-preview');
    state = rated.state;

    const chip = toggleSessionChip(state, { sessionId: 'qs_1', chipId: 'like_exam', ctx: SESSION_CTX }, now);
    expectVotesAccepted(chip.events);
    expect(chip.events[0]).toMatchObject({ targetId: 'pulse|chip|saa-c03|quick5|ai|like_exam', action: 'set', value: 'good' });
    state = chip.state;

    const report = reportQuestion(state, { question: QUESTION, reason: 'wrong_answer', ctx: REPORT_CTX }, now);
    expectVotesAccepted(report.events);
    const reportEvent = report.events[0];
    expect(reportEvent.targetId).toBe(`pulse|report|saa-c03|${questionKey(LONG_QUESTION)}|wrong_answer`);
    expect(reportEvent.value).toBe('bad');
    // Enough context to act on: exam, mode, provider/model, ids, question, choices, marked answer.
    expect(reportEvent.meta).toMatchObject({ exam_id: 'saa-c03', domain_id: '2', task_id: '2.1', ai_task_id: 'set_mabc123_x1y2z3#q_mabc456_q1w2e3' });
    for (const part of ['reason=wrong_answer', 'mode=quick5', 'src=ai', 'p=gemini', 'ans=A', 'pick=C']) {
      expect(reportEvent.meta.ai_term).toContain(part);
    }
    expect(reportEvent.meta.ai_task_title.startsWith('ある企業は')).toBe(true);
    expect(reportEvent.meta.task_title.startsWith('A. Amazon CloudWatch Logs')).toBe(true);
    for (const value of Object.values(reportEvent.meta)) {
      expect(value.length).toBeLessThanOrEqual(300);
      expect(LONE_SURROGATE.test(value)).toBe(false);
    }
    state = report.state;

    const nps = answerNps(state, { score: 9, ctx: { activeDays: 4, answeredCount: 31, lang: 'ja' } }, now);
    expectVotesAccepted(nps.events);
    expect(nps.events[0]).toMatchObject({ targetId: 'pulse|nps|9', value: 'good' });
    expect(answerNps(state, { score: 3 }, now).events[0]).toMatchObject({ targetId: 'pulse|nps|3', value: 'bad' });
    expect(answerNps(state, { score: 11 }, now).changed).toBe(false);
    state = nps.state;

    const vote = voteFeature(state, { pollId: FEATURE_POLL.id, featureId: FEATURE_POLL.options[0].id, ctx: { lang: 'ja' } }, now);
    expectVotesAccepted(vote.events);
    expect(vote.events[0].targetId).toBe(`pulse|feature|${FEATURE_POLL.id}|${FEATURE_POLL.options[0].id}`);
    state = vote.state;

    const mood = setFormMood(state, { rating: 4, ctx: { lang: 'ja' } }, now);
    expectVotesAccepted(mood.events);
    state = mood.state;

    // Everything queued so far fits one batch the server accepts as a whole.
    const queued = state.queue.map((item) => item.body);
    expect(queued).toHaveLength(6);
    expect(validateVotes({ events: queued })).toEqual(queued);
  });

  test('hostile or odd ids cannot break the target id format', () => {
    const now = at(2026, 12, 24);
    const ctx = { examId: 'SAA|C03 <x>', mode: 'mock exam', source: '', provider: 'a;b=c', model: 'm\nx' };
    const { events } = rateSession(createPulseState(), { sessionId: 's', rating: 1, ctx }, now);
    expectVotesAccepted(events);
    expect(events[0].targetId).toBe('pulse|session|saa-c03-x|mock-exam|unknown|r1');
    expect(events[0].meta.ai_term).toContain('p=a_b_c');
    expect(events[0].meta.ai_term).not.toContain('\n');
  });

  test('written texts stay inside the 1000-character / 3-link / 2-second rules', () => {
    const note = `正解は A ではなく B だと思います。根拠: https://docs.aws.amazon.com/ja_jp/AmazonCloudWatch/latest/logs/ ${'あ'.repeat(400)}`;
    const text = buildQuestionReportText({ note, reason: 'wrong_answer', question: QUESTION, ctx: REPORT_CTX });
    expect(text.length).toBeLessThanOrEqual(FEEDBACK_TEXT_MAX);
    expect(LONE_SURROGATE.test(text)).toBe(false);
    // The visitor's own words come first and are kept (up to NOTE_MAX).
    expect(text.startsWith('正解は A ではなく B だと思います。')).toBe(true);
    expect(text.split('\n\n')[0].length).toBeLessThanOrEqual(NOTE_MAX);
    // Context: reason, exam, mode, provider/model, ids, question, every choice, marked answer.
    for (const part of ['report: wrong_answer', 'exam: saa-c03', 'mode: quick5', 'source: ai (gemini / gemini-3-flash-preview)',
      'set: set_mabc123_x1y2z3', 'question: q_mabc456_q1w2e3', `key: ${questionKey(LONG_QUESTION)}`,
      '> Q: ある企業は', '> A. Amazon CloudWatch', '> B. 各アカウント', '> C. Amazon OpenSearch', '> D. AWS CloudTrail',
      'marked answer: A | my answer: C']) {
      expect(text, part).toContain(part);
    }
    // Links inside the quoted question/choices never count; only the note's one link does.
    expect((text.match(/https?:\/\//gi) || []).length).toBe(1);

    const payload = buildFeedbackPayload({
      category: categoryForQuestionSource('ai'), text, lang: 'ja',
      page: buildPageContext({ hash: '#saa', via: 'question_report', extra: { view: 'explanation' } }),
      elapsedMs: 2400,
    });
    const accepted = validateFeedback(payload);
    expect(accepted.category).toBe('ai_quality');
    expect(accepted.text).toBe(text);
    expect(accepted.page).toBe('#saa | via=question_report | view=explanation');

    // Report without a note is still a complete, valid text.
    const bare = buildQuestionReportText({ reason: 'typo', question: { question: '短い問題', choices: ['A. はい', 'B. いいえ'], correctIndex: 1, userAnswer: 1 }, ctx: { examId: 'clf-c02', mode: 'quick5', source: 'daily' } });
    expect(bare).toContain('> Q: 短い問題');
    expect(bare).toContain('> A. はい');
    expect(validateFeedback(buildFeedbackPayload({ category: categoryForQuestionSource('daily'), text: bare, lang: 'en', page: '', elapsedMs: 2000 })).category).toBe('bug_report');

    // Session comment, NPS reason and feature idea.
    const comment = buildSessionCommentText({ comment: '解説がわかりやすかったです', rating: 4, chips: ['good_explanation', 'bogus'], ctx: SESSION_CTX });
    expect(comment.startsWith('解説がわかりやすかったです\n\n> session rating: 4/4 (great) | exam: saa-c03')).toBe(true);
    expect(comment).toContain('score: 4/5 | reasons: good_explanation | set: set_mabc123_x1y2z3');
    expect(comment).not.toContain('bogus');
    const npsText = buildNpsReasonText({ reason: '無料で模擬試験ができるから', score: 10 });
    expect(npsText).toBe('無料で模擬試験ができるから\n\n> recommend score: 10/10 (promoter)');
    const idea = buildFeatureIdeaText({ idea: '単語帳がほしい', pollId: '2026-12' });
    expect(idea).toBe('単語帳がほしい\n\n> feature vote: other | poll: 2026-12');
    for (const t of [comment, npsText, idea]) {
      expect(validateFeedback(buildFeedbackPayload({ category: 'general', text: t, lang: 'ja', page: '#clf', elapsedMs: 2000 })).text).toBe(t);
    }
    // Nothing is built (so nothing can be sent) without the visitor's own words.
    expect(buildSessionCommentText({ comment: '  ', rating: 3, ctx: SESSION_CTX })).toBe('');
    expect(buildNpsReasonText({ reason: '', score: 5 })).toBe('');
    expect(buildFeatureIdeaText({ idea: '\n' })).toBe('');

    // The server would reject these; the client says why before sending.
    expect(validateWrittenText('   ')).toBe('empty');
    expect(validateWrittenText('x'.repeat(1001))).toBe('too_long');
    expect(validateWrittenText('http://a https://b http://c https://d')).toBe('too_many_links');
    expect(validateWrittenText('http://a https://b http://c')).toBe('');
    expect(() => validateFeedback({ text: 'x', elapsedMs: CLIENT_MIN_COMPOSE_MS - 1 })).toThrow();
    // Unknown categories fall back to "general", as on the server.
    expect(buildFeedbackPayload({ category: 'nope', text: 'x', elapsedMs: 3000 }).category).toBe('general');
  });

  test('clipText never splits a surrogate pair and always fits the limit', () => {
    expect(clipText('abc', 3)).toBe('abc');
    expect(clipText('abcd', 3)).toBe('ab…');
    expect(clipText('a😀b', 3)).toBe('a…');
    expect(clipText('😀😀😀', 4)).toBe('😀…');
    expect(clipText('abc', 0)).toBe('');
    for (let max = 1; max < 40; max += 1) {
      const out = clipText('日本語😀テキスト🚀の切り詰め😀😀😀テスト', max);
      expect(out.length).toBeLessThanOrEqual(max);
      expect(LONE_SURROGATE.test(out)).toBe(false);
    }
  });

  test('the question key ignores spacing/width differences but not wording', () => {
    expect(questionKey('Amazon S3 とは  何ですか？')).toBe(questionKey(' Ａmazon S3 とは 何ですか？ '));
    expect(questionKey('Amazon S3 とは何ですか？')).not.toBe(questionKey('Amazon EC2 とは何ですか？'));
    expect(questionKey('x')).toMatch(/^[a-z0-9]{1,12}$/);
  });
});

test.describe('pulse – coordinator (shouldAskNow)', () => {
  const visitStartedAt = at(2026, 12, 24, 9, 0).getTime();
  const baseCtx = {
    visitStartedAt, quizInProgress: false, modalOpen: false, answeredCount: 30,
    historyDays: ['2026-12-20', '2026-12-22'], nudgeStatus: '', pollId: FEATURE_POLL.id, pollOptionCount: FEATURE_POLL.options.length,
  };
  const returning = () => noteVisit(createPulseState(), at(2026, 12, 24, 9, 0));

  test('never on the first day, in the first two minutes, during a quiz or over a dialog', () => {
    const now = at(2026, 12, 24, 9, 30);
    const firstDay = noteVisit(createPulseState(), now);
    for (const kind of ['nps', 'feature', 'nudge']) {
      expect(explainAsk(kind, firstDay, now, { ...baseCtx, historyDays: [], answeredCount: 99 })).toEqual({ ok: false, reason: 'first_visit' });
      expect(explainAsk(kind, returning(), at(2026, 12, 24, 9, 1, 59), baseCtx).reason).toBe('visit_too_young');
      expect(explainAsk(kind, returning(), now, { ...baseCtx, visitStartedAt: undefined }).reason).toBe('visit_too_young');
      expect(explainAsk(kind, returning(), now, { ...baseCtx, quizInProgress: true }).reason).toBe('quiz_in_progress');
      expect(explainAsk(kind, returning(), now, { ...baseCtx, modalOpen: true }).reason).toBe('modal_open');
    }
    expect(explainAsk('nope', returning(), now, baseCtx).reason).toBe('unknown_kind');
    expect(nextPrompt(firstDay, now, { ...baseCtx, historyDays: [] })).toBeNull();
    // Exactly two minutes in is allowed.
    expect(shouldAskNow('nps', returning(), new Date(visitStartedAt + ASK_RULES.minVisitMs), baseCtx)).toBe(true);
  });

  test('at most one prompt a day and never on two consecutive days', () => {
    let state = returning();
    const day1 = at(2026, 12, 24, 9, 30);
    expect(nextPrompt(state, day1, baseCtx)).toBe('nps');
    state = notePromptShown(state, 'nps', day1, baseCtx);
    expect(state.prompt).toEqual({ day: '2026-12-24', kind: 'nps' });

    // Same day: nothing else, whatever the kind.
    for (const kind of ['nps', 'feature', 'nudge']) {
      expect(explainAsk(kind, state, at(2026, 12, 24, 20, 0), baseCtx).reason).toBe('already_asked_today');
    }
    // Next day: still nothing (never two days in a row).
    const day2 = at(2026, 12, 25, 9, 30);
    const ctx2 = { ...baseCtx, visitStartedAt: at(2026, 12, 25, 9, 0).getTime() };
    state = noteVisit(state, day2);
    for (const kind of ['nps', 'feature', 'nudge']) {
      expect(explainAsk(kind, state, day2, ctx2).reason).toBe('asked_yesterday');
    }
    expect(nextPrompt(state, day2, ctx2)).toBeNull();

    // Two days later the next kind in priority order may appear.
    const day3 = at(2026, 12, 26, 9, 30);
    const ctx3 = { ...baseCtx, visitStartedAt: at(2026, 12, 26, 9, 0).getTime() };
    state = noteVisit(state, day3);
    expect(explainAsk('nps', state, day3, ctx3).reason).toBe('nps_cooldown');
    expect(nextPrompt(state, day3, ctx3)).toBe('feature');
    state = notePromptShown(state, 'feature', day3, ctx3);
    expect(state.poll).toMatchObject({ id: FEATURE_POLL.id, promptDay: '2026-12-26', choice: '' });

    const day5 = at(2026, 12, 28, 9, 30);
    const ctx5 = { ...baseCtx, visitStartedAt: at(2026, 12, 28, 9, 0).getTime() };
    expect(explainAsk('feature', state, day5, ctx5).reason).toBe('already_prompted');
    expect(nextPrompt(state, day5, ctx5)).toBe('nudge');
    state = notePromptShown(state, 'nudge', day5, ctx5);

    // Everything has been asked once: silence, even much later (NPS aside).
    const day9 = at(2027, 1, 1, 9, 30);
    const ctx9 = { ...baseCtx, visitStartedAt: at(2027, 1, 1, 9, 0).getTime() };
    expect(explainAsk('nudge', state, day9, ctx9).reason).toBe('nudge_done');
    expect(nextPrompt(state, day9, ctx9)).toBeNull();
  });

  test('NPS needs real use, then rests for 30 days — answered or dismissed', () => {
    const now = at(2026, 12, 24, 9, 30);
    // Second active day and only 12 answers: not yet.
    const light = { ...baseCtx, historyDays: ['2026-12-23'], answeredCount: 12 };
    expect(explainAsk('nps', returning(), now, light).reason).toBe('not_engaged_yet');
    // Third active day OR twenty answers is enough.
    expect(shouldAskNow('nps', returning(), now, { ...light, historyDays: ['2026-12-20', '2026-12-23'] })).toBe(true);
    expect(shouldAskNow('nps', returning(), now, { ...light, answeredCount: 20 })).toBe(true);
    expect(activeDayCount(returning(), now, light)).toBe(2);

    for (const outcome of ['answered', 'dismissed']) {
      let state = notePromptShown(returning(), 'nps', now, baseCtx);
      state = outcome === 'answered'
        ? answerNps(state, { score: 8 }, now).state
        : notePromptDismissed(state, 'nps', now);
      expect(state.nps.dismissed).toBe(outcome === 'dismissed');
      const day29 = at(2027, 1, 22, 9, 30);
      const day30 = at(2027, 1, 23, 9, 30);
      const later = (d) => ({ ...baseCtx, visitStartedAt: d.getTime() - 10 * 60 * 1000 });
      expect(explainAsk('nps', state, day29, later(day29)).reason).toBe('nps_cooldown');
      expect(shouldAskNow('nps', state, day30, later(day30))).toBe(true);
    }
  });

  test('feature vote highlight and nudge respect earlier outcomes', () => {
    const now = at(2026, 12, 24, 9, 30);
    const state = { ...returning(), nps: { day: '2026-12-10', score: 9, dismissed: false } };
    // Already voted in this poll: no highlight.
    const voted = voteFeature(state, { pollId: FEATURE_POLL.id, featureId: 'device_sync' }, at(2026, 12, 20)).state;
    expect(explainAsk('feature', voted, now, baseCtx).reason).toBe('already_voted');
    // A new poll id asks once more.
    expect(shouldAskNow('feature', voted, now, { ...baseCtx, pollId: '2027-03' })).toBe(true);
    expect(explainAsk('feature', state, now, { ...baseCtx, pollOptionCount: 0 }).reason).toBe('no_poll');
    expect(explainAsk('feature', state, now, { ...baseCtx, answeredCount: 2 }).reason).toBe('not_engaged_yet');

    // The legacy nudge outcome (asn_feedback_nudge_v1) still silences the nudge.
    expect(explainAsk('nudge', voted, now, { ...baseCtx, nudgeStatus: 'dismissed' }).reason).toBe('nudge_done');
    expect(explainAsk('nudge', voted, now, { ...baseCtx, answeredCount: 4 }).reason).toBe('not_engaged_yet');
    expect(shouldAskNow('nudge', voted, now, baseCtx)).toBe(true);
    expect(notePromptDismissed(voted, 'nudge', now).nudge).toBe('dismissed');
  });

  test('day arithmetic is calendar based', () => {
    expect(localDayKey(at(2026, 3, 5, 23, 59))).toBe('2026-03-05');
    expect(dayDiff('2026-12-31', '2027-01-01')).toBe(1);
    expect(dayDiff('2026-02-28', '2026-03-01')).toBe(1);
    expect(dayDiff('2026-12-24', '2026-12-24')).toBe(0);
    expect(Number.isNaN(dayDiff('', '2026-12-24'))).toBe(true);
    expect(isoWeekKey(at(2026, 12, 28))).toBe('2026-W53');
    expect(isoWeekKey(at(2027, 1, 3))).toBe('2026-W53');
    expect(isoWeekKey(at(2027, 1, 4))).toBe('2027-W01');
    expect(npsBucket(6)).toBe('detractor');
    expect(npsBucket(8)).toBe('passive');
    expect(npsBucket(9)).toBe('promoter');
  });
});

test.describe('pulse – reducers', () => {
  const now = at(2026, 12, 24);

  test('a rating is one event; changing it withdraws the old one and stale chips', () => {
    let state = createPulseState();
    let r = rateSession(state, { sessionId: 'qs_1', rating: 1, ctx: SESSION_CTX }, now);
    expect(r.events.map((e) => [e.action, e.targetId.split('|').pop(), e.value])).toEqual([['set', 'r1', 'bad']]);
    state = r.state;
    expect(getSessionReaction(state, 'qs_1')).toEqual({ rating: 1, chips: [], commented: false });

    // Same face again: nothing happens (not an undo, no duplicate event).
    r = rateSession(state, { sessionId: 'qs_1', rating: 1, ctx: SESSION_CTX }, now);
    expect(r.changed).toBe(false);
    expect(r.events).toEqual([]);

    // Chips are optional and toggle; only chips of the current side are accepted.
    let c = toggleSessionChip(state, { sessionId: 'qs_1', chipId: 'too_hard', ctx: SESSION_CTX }, now);
    expect(c.on).toBe(true);
    state = c.state;
    c = toggleSessionChip(state, { sessionId: 'qs_1', chipId: 'has_error', ctx: SESSION_CTX }, now);
    state = c.state;
    expect(toggleSessionChip(state, { sessionId: 'qs_1', chipId: 'like_exam', ctx: SESSION_CTX }, now).changed).toBe(false);
    expect(toggleSessionChip(state, { sessionId: 'unknown', chipId: 'too_hard', ctx: SESSION_CTX }, now).changed).toBe(false);
    expect(getSessionReaction(state, 'qs_1').chips).toEqual(['too_hard', 'has_error']);

    // Simulate "already sent" so the change produces explicit clear events.
    state = { ...state, queue: [] };
    r = rateSession(state, { sessionId: 'qs_1', rating: 4, ctx: SESSION_CTX }, now);
    expect(r.events.map((e) => [e.action, e.targetId.split('|').slice(1, 2)[0], e.targetId.split('|').pop()])).toEqual([
      ['clear', 'session', 'r1'], ['set', 'session', 'r4'], ['clear', 'chip', 'too_hard'], ['clear', 'chip', 'has_error'],
    ]);
    expect(validateVotes({ events: r.events })).toEqual(r.events);
    expect(getSessionReaction(r.state, 'qs_1')).toEqual({ rating: 4, chips: [], commented: false });
    expect(SESSION_RATINGS.map((x) => x.value)).toEqual([1, 2, 3, 4]);
    expect(SESSION_CHIPS.low).toEqual(['too_easy', 'too_hard', 'thin_explanation', 'unlike_exam', 'has_error']);
    expect(SESSION_CHIPS.high).toEqual(['good_explanation', 'like_exam', 'right_level']);
  });

  test('a question report can be changed or withdrawn; identical questions share one key', () => {
    let state = createPulseState();
    let r = reportQuestion(state, { question: QUESTION, reason: 'ambiguous', ctx: REPORT_CTX }, now);
    state = { ...r.state, queue: [] };
    expect(getQuestionReport(state, LONG_QUESTION)).toMatchObject({ reason: 'ambiguous', examId: 'saa-c03', day: '2026-12-24', noted: false });

    r = reportQuestion(state, { question: QUESTION, reason: 'outdated', ctx: REPORT_CTX }, now);
    expect(r.events.map((e) => [e.action, e.targetId.split('|').pop()])).toEqual([['clear', 'ambiguous'], ['set', 'outdated']]);
    state = { ...r.state, queue: [] };
    expect(state.reports).toHaveLength(1);

    r = reportQuestion(state, { question: QUESTION, reason: 'outdated', ctx: REPORT_CTX }, now);
    expect(r.reason).toBe('');
    expect(r.events.map((e) => e.action)).toEqual(['clear']);
    expect(getQuestionReport(r.state, LONG_QUESTION)).toBeNull();

    expect(reportQuestion(state, { question: QUESTION, reason: 'bogus', ctx: REPORT_CTX }, now).changed).toBe(false);
    expect(reportQuestion(state, { question: { question: '  ' }, reason: 'typo', ctx: REPORT_CTX }, now).changed).toBe(false);
    expect(REPORT_REASONS).toEqual(['wrong_answer', 'ambiguous', 'outdated', 'typo', 'other']);
  });

  test('the feature vote is changeable and can be withdrawn', () => {
    let state = createPulseState();
    let v = voteFeature(state, { pollId: 'p1', featureId: 'a' }, now);
    expect(v.choice).toBe('a');
    state = { ...v.state, queue: [] };
    v = voteFeature(state, { pollId: 'p1', featureId: 'b' }, now);
    expect(v.events.map((e) => [e.action, e.targetId])).toEqual([['clear', 'pulse|feature|p1|a'], ['set', 'pulse|feature|p1|b']]);
    state = { ...v.state, queue: [] };
    expect(currentFeatureVote(state, 'p1')).toBe('b');
    expect(currentFeatureVote(state, 'p2')).toBe('');
    v = voteFeature(state, { pollId: 'p1', featureId: 'b' }, now);
    expect(v.choice).toBe('');
    expect(v.events.map((e) => e.action)).toEqual(['clear']);
    // "other" is a normal option; the idea text itself only goes out when written and sent.
    expect(voteFeature(state, { pollId: 'p1', featureId: 'other' }, now).choice).toBe('other');
    expect(voteFeature(state, { pollId: '', featureId: 'a' }, now).changed).toBe(false);
  });
});

test.describe('pulse – queue (offline safe)', () => {
  const now = at(2026, 12, 24);
  const makeStore = (state) => {
    const box = { state };
    return { getState: () => box.state, setState: (s) => { box.state = s; }, box };
  };
  const tap = (state, n) => rateSession(state, { sessionId: `qs_${n}`, rating: (n % 4) + 1, ctx: { ...SESSION_CTX, examId: `exam-${n}` } }, now).state;

  test('pending opposite actions cancel out instead of being sent', () => {
    let state = rateSession(createPulseState(), { sessionId: 'qs_1', rating: 2, ctx: SESSION_CTX }, now).state;
    expect(queueCounts(state)).toEqual({ votes: 1, feedback: 0, total: 1 });
    // Changing the rating before anything was sent: only the final rating remains.
    state = rateSession(state, { sessionId: 'qs_1', rating: 3, ctx: SESSION_CTX }, now).state;
    expect(state.queue.map((i) => [i.body.action, i.body.targetId.split('|').pop()])).toEqual([['set', 'r3']]);
    // Chip on and off again: nothing to send.
    state = toggleSessionChip(state, { sessionId: 'qs_1', chipId: 'like_exam', ctx: SESSION_CTX }, now).state;
    state = toggleSessionChip(state, { sessionId: 'qs_1', chipId: 'like_exam', ctx: SESSION_CTX }, now).state;
    expect(queueCounts(state).votes).toBe(1);
  });

  test('offline keeps every tap; the next flush delivers them in server-sized batches', async () => {
    let state = createPulseState();
    for (let i = 0; i < 70; i += 1) state = tap(state, i);
    const store = makeStore(state);
    const batches = [];
    let online = false;
    const sendVotes = async (events) => {
      if (!online) return { ok: false, status: 0 };
      batches.push(events);
      return { ok: true, status: 202 };
    };

    let res = await flushPulseQueue({ ...store, sendVotes });
    expect(res).toEqual({ sent: 0, dropped: 0, pending: 70 });
    expect(store.box.state.queue.some((i) => i.sending)).toBe(false);
    expect(store.box.state.queue.filter((i) => i.tries === 1)).toHaveLength(50);

    online = true;
    res = await flushPulseQueue({ ...store, sendVotes });
    expect(res).toEqual({ sent: 70, dropped: 0, pending: 0 });
    expect(batches.map((b) => b.length)).toEqual([50, 20]);
    for (const batch of batches) expect(validateVotes({ events: batch })).toEqual(batch);
  });

  test('5xx and 429 are retried, other 4xx are dropped so they cannot block the queue', async () => {
    expect(classifyOutcome({ ok: true, status: 202 })).toBe('done');
    for (const status of [0, 408, 429, 500, 503]) expect(classifyOutcome({ ok: false, status })).toBe('retry');
    for (const status of [400, 403, 404, 413]) expect(classifyOutcome({ ok: false, status })).toBe('drop');
    expect(classifyOutcome(undefined)).toBe('retry');

    const store = makeStore(tap(createPulseState(), 1));
    let res = await flushPulseQueue({ ...store, sendVotes: async () => ({ ok: false, status: 429 }) });
    expect(res.pending).toBe(1);
    res = await flushPulseQueue({ ...store, sendVotes: async () => { throw new Error('boom'); } });
    expect(res.pending).toBe(1);
    res = await flushPulseQueue({ ...store, sendVotes: async () => ({ ok: false, status: 400 }) });
    expect(res).toEqual({ sent: 0, dropped: 1, pending: 0 });
  });

  test('taps made while a request is in flight are neither lost nor cancelled against it', async () => {
    const store = makeStore(rateSession(createPulseState(), { sessionId: 'qs_1', rating: 2, ctx: SESSION_CTX }, now).state);
    const sent = [];
    const sendVotes = async (events) => {
      sent.push(events.map((e) => `${e.action}:${e.targetId.split('|').pop()}`));
      if (sent.length === 1) {
        // The visitor changes their mind while the first rating is on the wire.
        store.setState(rateSession(store.getState(), { sessionId: 'qs_1', rating: 4, ctx: SESSION_CTX }, now).state);
      }
      return { ok: true, status: 202 };
    };
    const res = await flushPulseQueue({ ...store, sendVotes });
    expect(sent).toEqual([['set:r2'], ['clear:r2', 'set:r4']]);
    expect(res).toEqual({ sent: 3, dropped: 0, pending: 0 });
  });

  test('written feedback queued offline is retried, rate limits wait, and nothing is sent twice', async () => {
    const payload = buildFeedbackPayload({ category: 'ai_quality', text: 'オフラインで書いたメモ', lang: 'ja', page: '#saa', elapsedMs: 5000 });
    let state = enqueueFeedback(createPulseState(), payload);
    expect(enqueueFeedback(state, { text: '   ' })).toBe(state);
    state = enqueueVotes(state, []);
    const store = makeStore(state);
    let clock = 1_000_000;
    const delivered = [];
    const results = [{ ok: false, status: 0 }, { ok: false, status: 429 }, { ok: true, status: 201, issueUrl: null }];
    const calls = [];
    const deps = {
      ...store,
      now: () => clock,
      sendVotes: async () => ({ ok: true, status: 202 }),
      sendFeedback: async (body) => { calls.push(body); return results[calls.length - 1]; },
      onFeedbackDelivered: (body) => delivered.push(body.text),
    };

    expect((await flushPulseQueue(deps)).pending).toBe(1); // network error → wait a minute
    expect((await flushPulseQueue(deps)).pending).toBe(1); // not due yet → not even attempted
    expect(calls).toHaveLength(1);
    clock += 61_000;
    expect((await flushPulseQueue(deps)).pending).toBe(1); // 429 → wait out the rate-limit window
    clock += 61_000;
    await flushPulseQueue(deps);
    expect(calls).toHaveLength(2);
    clock += 11 * 60_000;
    expect(await flushPulseQueue(deps)).toEqual({ sent: 1, dropped: 0, pending: 0 });
    expect(delivered).toEqual(['オフラインで書いたメモ']);
    expect(validateFeedback(calls[2]).text).toBe('オフラインで書いたメモ');

    // While the page is being hidden (keepalive) written feedback is not attempted.
    const hidden = makeStore(enqueueFeedback(createPulseState(), payload));
    let attempted = 0;
    await flushPulseQueue({ ...hidden, keepalive: true, sendVotes: async () => ({ ok: true, status: 202 }), sendFeedback: async () => { attempted += 1; return { ok: true, status: 201 }; } });
    expect(attempted).toBe(0);
    expect(hidden.box.state.queue).toHaveLength(1);
  });

  test('state survives storage round trips and garbage', () => {
    const storage = memoryStorage();
    let state = noteVisit(createPulseState(), now);
    state = rateSession(state, { sessionId: 'qs_1', rating: 3, ctx: SESSION_CTX }, now).state;
    state = { ...state, queue: state.queue.map((i) => ({ ...i, sending: true })) };
    expect(writePulseState(state, storage)).toBe(true);
    const raw = JSON.parse(storage.getItem(PULSE_STORAGE_KEY));
    expect(raw.queue[0].sending).toBeUndefined();
    const restored = readPulseState(storage);
    expect(restored.visitDays).toEqual(['2026-12-24']);
    expect(getSessionReaction(restored, 'qs_1').rating).toBe(3);
    expect(restored.queue).toHaveLength(1);
    expect(validateVotes({ events: restored.queue.map((i) => i.body) })).toHaveLength(1);

    expect(readPulseState(memoryStorage({ [PULSE_STORAGE_KEY]: '{not json' }))).toEqual(createPulseState());
    expect(normalizePulseState({ visitDays: ['x', '2026-01-02', '2026-01-02'], nps: { score: 42 }, queue: [{ kind: 'nope' }, null], sessions: 'x', reports: [{ qKey: 'k', reason: 'bogus' }] }))
      .toMatchObject({ visitDays: ['2026-01-02'], nps: { score: null }, queue: [], sessions: [], reports: [] });
    expect(readPulseState(null)).toEqual(createPulseState());
    expect(writePulseState(state, null)).toBe(false);
    expect(writePulseState(state, { setItem() { throw new Error('quota'); } })).toBe(false);
  });
});

test.describe('pulse – XP caps', () => {
  test('one-tap signals earn +5 once a day; written feedback +20 once a week', () => {
    let state = createPulseState();
    const monday = at(2026, 12, 21, 9, 0);
    let plan = planPulseXp(state, 'tap', monday);
    expect(plan).toMatchObject({ amount: XP_RULES.tap, period: 'day' });
    state = plan.state;
    // Any further tap that day — whatever the kind — earns nothing.
    plan = planPulseXp(state, 'tap', at(2026, 12, 21, 23, 0));
    expect(plan.amount).toBe(0);
    expect(plan.state).toBe(state);
    plan = planPulseXp(state, 'tap', at(2026, 12, 22, 0, 5));
    expect(plan.amount).toBe(5);
    state = plan.state;

    plan = planPulseXp(state, 'written', monday);
    expect(plan).toMatchObject({ amount: XP_RULES.written, period: 'week' });
    state = plan.state;
    expect(planPulseXp(state, 'written', at(2026, 12, 27, 23, 0)).amount).toBe(0); // Sunday, same ISO week
    expect(planPulseXp(state, 'written', at(2026, 12, 28, 0, 5)).amount).toBe(20); // next Monday
    expect(XP_RULES).toEqual({ tap: 5, written: 20 });
  });
});

test.describe('pulse – changelog and poll data', () => {
  test('unseen entries: recent ones for a first-time visitor, newer-than-seen afterwards', () => {
    const entries = [
      { id: 'a', date: '2026-12-20' }, { id: 'b', date: '2026-11-20' }, { id: 'c', date: '2026-09-01' },
      { id: 'future', date: '2027-02-01' }, { id: 'bad', date: 'soon' },
    ];
    const now = at(2026, 12, 24);
    let state = createPulseState();
    expect(unseenChangelog(entries, state, now).map((e) => e.id)).toEqual(['a', 'b']);
    state = markChangelogSeen(state, entries, now);
    expect(state.seenChangelog).toBe('2026-12-20');
    expect(unseenChangelog(entries, state, now)).toEqual([]);
    expect(markChangelogSeen(state, entries, now)).toBe(state);
    // The dated entry appears on its day, and counts as new exactly once.
    const later = at(2027, 2, 1);
    expect(unseenChangelog(entries, state, later).map((e) => e.id)).toEqual(['future']);
    expect(unseenChangelog(entries, markChangelogSeen(state, entries, later), later)).toEqual([]);
    expect(unseenChangelog(null, state, now)).toEqual([]);
  });

  test('changelog entries are complete, bilingual and honest about their origin', () => {
    expect(CHANGELOG.length).toBeGreaterThanOrEqual(8);
    const ids = new Set();
    for (const entry of CHANGELOG) {
      expect(entry.id).toMatch(/^[a-z0-9-]{3,40}$/);
      expect(ids.has(entry.id), `duplicate id ${entry.id}`).toBe(false);
      ids.add(entry.id);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(`${entry.date}T00:00:00Z`))).toBe(false);
      expect(typeof entry.fromFeedback).toBe('boolean');
      expect(entry.ja.length).toBeGreaterThan(8);
      expect(entry.en.length).toBeGreaterThan(8);
      expect(entry.ja.endsWith('。')).toBe(true);
      expect(entry.en.endsWith('.')).toBe(true);
      // "From feedback" must be traceable to an issue number.
      if (entry.fromFeedback) expect(entry.ref).toMatch(/#\d+/);
      expect(`${entry.ja}${entry.en}`).not.toMatch(/GitHub|公式に|verified|official/i);
    }
  });

  test('the feature poll offers 5–6 stable, bilingual candidates', () => {
    expect(FEATURE_POLL.id).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(FEATURE_POLL.options.length).toBeGreaterThanOrEqual(5);
    expect(FEATURE_POLL.options.length).toBeLessThanOrEqual(6);
    const ids = FEATURE_POLL.options.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const option of FEATURE_POLL.options) {
      expect(option.id).toMatch(/^[a-z0-9_]{1,40}$/);
      expect(option.id).not.toBe('other');
      expect(option.ja.length).toBeGreaterThan(4);
      expect(option.ja.length).toBeLessThanOrEqual(28);
      expect(option.en.length).toBeLessThanOrEqual(60);
      expect(option.ref.length).toBeGreaterThan(4);
    }
  });
});
