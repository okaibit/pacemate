import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activityMeetupHref, activityQuestion, activityQuestions, hostMeetupHref, memberMeetups, meetupChatHref, meetupHref, nextMeetupOffset, personalChatHref, personalChatsHref } from '../src/pace-meet/meetups.js';

test('the meetup feed shows real member invitations and skips examples and previously displayed invitations', () => {
  const real = { id: 3, host: { name: 'A member' }, title: 'Saturday run', description: 'Easy 5K along the waterfront' };
  const displayed = { id: 4, host: { name: 'A member' } };
  assert.deepEqual(memberMeetups([
    { id: 1, host: null },
    { id: 2, host: {}, isExample: true },
    real,
    displayed,
  ], [displayed]), [real]);
});

test('meetup pagination uses the full server page and stops when it cannot advance', () => {
  assert.equal(nextMeetupOffset(100, { events: [{ isExample: true }, {}], hasMore: true }), 102);
  assert.equal(nextMeetupOffset(100, { events: [], hasMore: true }), null);
  assert.equal(nextMeetupOffset(100, { events: [{}], hasMore: false }), null);
  assert.equal(nextMeetupOffset(10000, { events: [{}], hasMore: true }), null);
});

test('the public campaign hands joining and hosting to existing session routes', () => {
  const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
  const router = read('../src/router.js');
  const route = router.split('\n').find(line => line.includes('path: "/pace-meet"'));
  assert.match(route, /campaign: true/);
  assert.match(router, /path: "\/pace-check", redirect: "\/pace-meet"/);
  assert.doesNotMatch(route, /auth:|guest:|profile:/);
  assert.equal(meetupHref(73), '/app/events?event=73');
  assert.equal(hostMeetupHref, '/app/events?host=1');
  assert.match(read('../src/views/Events.vue'), /if\(route.query.host==='1'&&!route.query.event\)start\(\)/);
  assert.match(router, /path: "\/onboarding", query: \{ next: to.fullPath \}/);
});

test('PaceMeet links hosts and attendees to the existing text chat', () => {
  assert.equal(meetupChatHref({ id: 73 }), null);
  assert.equal(meetupChatHref({ id: 73, mine: false, isHost: false }), null);
  assert.equal(meetupChatHref({ id: 73, mine: true }), '/app/events/73/chat?from=pace-meet');
  assert.equal(meetupChatHref({ id: 73, isHost: true }), '/app/events/73/chat?from=pace-meet');
});

test('activity questions prefill only supported meetup activities', () => {
  for (const [activity, question] of Object.entries(activityQuestions)) {
    assert.equal(activityQuestion(activity), question);
    assert.ok(question.endsWith('?') && question.length <= 80);
    const url = new URL(activityMeetupHref(activity), 'https://example.test');
    assert.equal(url.pathname, '/app/events');
    assert.equal(url.searchParams.get('host'), '1');
    assert.equal(url.searchParams.get('activity'), activity);
  }
  assert.equal(activityQuestion('constructor'), null);
  assert.equal(activityQuestion(['Run']), null);
  assert.equal(activityMeetupHref('unknown'), hostMeetupHref);
});

test('PaceMeet personal chats keep their context without changing regular matches', () => {
  assert.equal(personalChatsHref, '/app/matches?from=pace-meet');
  assert.equal(personalChatHref(73, true), '/app/matches/73?from=pace-meet');
  assert.equal(personalChatHref(73), '/app/matches/73');
  const composer = readFileSync(new URL('../src/components/chat/ChatInput.vue', import.meta.url), 'utf8');
  const header = readFileSync(new URL('../src/components/chat/ChatHeader.vue', import.meta.url), 'utf8');
  assert.match(composer, /v-if="!textOnly" type="button" class="attach"/);
  assert.match(composer, /v-if="!textOnly" type="button" aria-label="Take a photo"/);
  assert.match(header, /v-if="!textOnly" class="pill calls"/);
});

test('activity time presets cover the selected local window', async () => {
  const { meetupWindow } = await import('../src/pace-meet/meetups.js');
  const now = new Date(2026, 11, 10, 13, 0);
  assert.deepEqual(meetupWindow('soon', now), {
    startsAt: now.toISOString(), endsAt: new Date(+now + 4 * 3600_000).toISOString(),
  });
  assert.deepEqual(meetupWindow('tonight', now), {
    startsAt: new Date(2026, 11, 10, 17).toISOString(), endsAt: new Date(2026, 11, 11).toISOString(),
  });
  assert.deepEqual(meetupWindow('tomorrow', now), {
    startsAt: new Date(2026, 11, 11).toISOString(), endsAt: new Date(2026, 11, 12).toISOString(),
  });
});

test('standalone plan inputs normalize a city and reject expired or incomplete plans', async () => {
  const { planInput, PaceMeetError } = await import('../supabase/functions/pacemate/server/pace-meet.js');
  const startsAt = '2026-12-10T18:00:00.000Z', endsAt = '2026-12-10T20:00:00.000Z';
  const now = Date.parse('2026-12-10T17:30:00Z');
  const plan = { mode: 'group', activity: 'Run', title: ' Easy run ', place: ' City park ', city: ' lagos ', country: 'NG', startsAt, endsAt };
  assert.deepEqual(planInput(plan, now), ['group', 'Lagos', 'Run', 'Easy run', 'City park', '', startsAt, endsAt, 'NG']);
  assert.equal(planInput({ ...plan, mode: 'partner' }, now)[4], '');
  for (const change of [{ activity: 'unknown' }, { city: '' }, { country: 'XX' }, { place: '' }, { endsAt: startsAt }, { startsAt: 'yesterday' }]) {
    assert.throws(() => planInput({ ...plan, ...change }, now), PaceMeetError);
  }
  assert.throws(() => planInput(plan, Date.parse(endsAt)), PaceMeetError);
});

test('guest tokens contain 256 random bits and the database key is their digest', async () => {
  const { guestToken, tokenHash } = await import('../supabase/functions/pacemate/server/pace-meet.js');
  const token = guestToken();
  assert.match(token, /^[0-9a-f]{64}$/);
  const digest = await tokenHash(token);
  assert.notEqual(digest, token);
  assert.equal(await tokenHash(token), digest);
  assert.equal(await tokenHash('not a guest credential'), null);
});

test('standalone screens do not link out to the PaceMate app', () => {
  const view = readFileSync(new URL('../src/views/PaceMeet.vue', import.meta.url), 'utf8');
  const template = view.split('<template>')[1];
  assert.doesNotMatch(template, /\/app\/|\/login|\/signup|<RouterLink/);
  assert.match(template, /:src="PACE_MEET_FAVICON"/);
  assert.doesNotMatch(template, /member-count/);
  assert.match(template, /\{\{ plan.going \}\} going/);
});

test('PaceMeet supports worldwide country choices and uses labels in chat', async () => {
  const { countryOptions, countryLabel } = await import('../src/pace-meet/countries.js');
  assert.equal(countryOptions.length, 249);
  assert.equal(new Set(countryOptions.map(({ code }) => code)).size, 249);
  assert.equal(countryLabel('NG'), 'Nigeria');
  assert.equal(countryLabel('PT'), 'Portugal');
  assert.equal(countryLabel('XX'), '');
  const view = readFileSync(new URL('../src/views/PaceMeet.vue', import.meta.url), 'utf8');
  assert.match(view, /countryLabel\(entry.country\)/);
  assert.match(view, /countryLabel\(thread.country\)/);
});

test('chat message identifiers preserve bigint precision and reject invalid targets', async () => {
  const { paceMeetMessageId, paceMeetReportReasons } = await import('../supabase/functions/pacemate/pace-meet-safety.js');
  assert.equal(paceMeetMessageId(41), '41');
  assert.equal(paceMeetMessageId('9223372036854775807'), '9223372036854775807');
  for (const invalid of ['9223372036854775808', 1.2, '0001', -1, 0, null, {}]) assert.equal(paceMeetMessageId(invalid), null);
  assert.ok(paceMeetReportReasons.includes('Harassment'));
});
