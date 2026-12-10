import test from 'node:test';
import assert from 'node:assert/strict';
import { rolldown } from 'rolldown';

let handler;
let databaseReads = 0;
let connection;
globalThis.Deno = {
  env: { get(name) { if (name === 'PACEMATE_DATABASE_URL') { databaseReads++; return connection; } return undefined; } },
  serve(fn) { handler = fn; },
};
// Load the exact production bundle graph, replacing only the network driver.
// It must be possible to check health and reject anonymous users without a DB.
const bundle = await rolldown({
  input: 'supabase/functions/pacemate/index.ts',
  plugins: [{
    name: 'test-database-driver',
    resolveId(id) { if (id === 'postgres') return '\0test-postgres'; if(id==='web-push')return '\0test-web-push'; },
    load(id) { if(id==='\0test-web-push')return 'export default {setVapidDetails(){},sendNotification(){throw new Error("Unexpected push delivery")}}'; if (id === '\0test-postgres') return `export default function postgres() {
      globalThis.__databaseConnections = (globalThis.__databaseConnections || 0) + 1;
      const driver = {
        options: { parsers: {}, serializers: {} },
        unsafe(query, params) {
          if (globalThis.__paceMeetQuery && query.includes("public.pace_meet_")) return Promise.resolve(globalThis.__paceMeetQuery(query, params));
          if (query === "SELECT 1 AS ok") return Promise.resolve([{ ok: 1 }]);
          globalThis.__statsQueries = (globalThis.__statsQueries || 0) + 1;
          if (globalThis.__statsFailure) return Promise.reject(globalThis.__statsFailure);
          if (!query.includes('public.profiles') || !query.includes('public.matches') || !query.includes('public.events')) throw new Error('Stats tables must be schema-qualified');
          return Promise.resolve([{ members: '3', matches: '3', events: '3', cities: '[{"city":"Lagos","n":2}]' }]);
        },
        begin: async callback => callback(driver),
        end: async () => {},
      };
      return driver;
    }`; },
  }],
});
const output = await bundle.generate({ format: 'esm', codeSplitting: false, minify: true });
await bundle.close();
await import('data:text/javascript;base64,' + Buffer.from(output.output[0].code).toString('base64'));

test('bundled worker health works without initializing the database', async () => {
  const response = await handler(new Request('https://function.test/pacemate/api/health'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', version: 'chat-5', databaseConfigured: false });
});

test('anonymous private requests are rejected before database module loading', async () => {
  databaseReads = 0;
  for (const path of ['/api/me', '/api/discover', '/api/matches', '/api/today', '/api/foundation', '/api/foundation/sports', '/api/location', '/api/foundation/members/member-b', '/api/admin/guest-reports']) {
    const response = await handler(new Request('https://function.test/pacemate' + path));
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'Please log in.');
  }
  assert.equal(databaseReads, 0);
});

test('preflight returns CORS headers without loading application handlers', async () => {
  const response = await handler(new Request('https://function.test/pacemate/api/me', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'http://localhost:5173');
});

test('worker rejects unapproved browser origins', async () => {
  const response = await handler(new Request('https://function.test/pacemate/api/health', { headers: { Origin: 'https://evil.example' } }));
  assert.equal(response.status, 403);
});


test('SQL health probe checks an actual driver query independently of application tables', async () => {
  assert.equal(globalThis.__databaseConnections || 0, 0);
  connection = 'postgresql://postgres.project:test-password@aws-0-test.pooler.supabase.com:6543/postgres';
  const response = await handler(new Request('https://function.test/pacemate/api/health?database=1'));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).database, { status: 'ok', connectionType: 'transaction-pooler', port: 6543 });
});

test('stats uses one direct query and preserves the public response shape', async () => {
  const response = await handler(new Request('https://function.test/pacemate/api/stats'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { members: 3, matches: 3, events: 3, cities: [{ city: 'Lagos', n: 2 }] });
  assert.equal(globalThis.__statsQueries, 1);
});


test('stats surfaces permission failures without disclosing driver messages', async () => {
  globalThis.__statsFailure = { code: '42501', message: 'private-password-in-driver-error' };
  try {
    const response = await handler(new Request('https://function.test/pacemate/api/stats'));
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.equal(result.code, '42501');
    assert.ok(!JSON.stringify(result).includes('private-password'));
  } finally { globalThis.__statsFailure = undefined; }
});

test('PaceMeet uses its own guest session and keeps chat unavailable before joining or acceptance', async () => {
  const path = '/api/pace-meet/private/00000000-0000-0000-0000-000000000000/messages';
  const response = await handler(new Request('https://function.test/pacemate' + path));
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /display name/);
  const options = await handler(new Request('https://function.test/pacemate' + path, {
    method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' },
  }));
  assert.match(options.headers.get('Access-Control-Allow-Headers'), /x-pace-meet-token/);
});

test('PaceMeet looks up a hashed guest token and checks membership before reading messages', async () => {
  const guestId = '17000000-0000-0000-0000-000000000000';
  const roomId = '18000000-0000-0000-0000-000000000000';
  const token = '1'.repeat(64);
  const headers = { 'x-pace-meet-token': token };
  const api = action => handler(new Request('https://function.test/pacemate/api/pace-meet/' + action, { headers }));
  let membership = false;
  let calls = 0;
  globalThis.__paceMeetQuery = (query, params) => {
    calls++;
    if (query.includes('WHERE token_hash=$1')) {
      assert.match(params[0], /^[0-9a-f]{64}$/);
      assert.notEqual(params[0], token);
      return [{ id: guestId, name: 'Runner' }];
    }
    if (query.includes('FOR SHARE OF r')) {
      assert.match(query, /r.status='accepted'/);
      assert.deepEqual(params, [roomId, guestId]);
      return membership ? [{ title: 'A training partner' }] : [];
    }
    if (query.includes('FOR SHARE OF p,a')) {
      assert.match(query, /a.guest_id=\$2/);
      assert.deepEqual(params, [roomId, guestId]);
      return membership ? [{ title: 'Saturday run' }] : [];
    }
    assert.match(query, /ORDER BY m.id DESC LIMIT 100/);
    return [{ id: 1, body: 'See you there', name: 'Runner', mine: true }];
  };
  try {
    for (const type of ['group', 'private']) {
      membership = false;
      assert.equal((await api(`${type}/${roomId}/messages`)).status, 403);
      membership = true;
      const response = await api(`${type}/${roomId}/messages`);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).messages[0].body, 'See you there');
    }
    assert.equal(calls, 10);
  } finally { delete globalThis.__paceMeetQuery; }
});

test('PaceMeet filters local and nearby plans by country and limits radius widening to sparse results', async () => {
  const query = new URLSearchParams({
    city: 'lekki', country: 'NG', activity: 'Run', start: '2026-12-10T17:00:00Z', end: '2026-12-10T21:00:00Z',
  });
  const local = { mode: 'partner', city: 'Lekki', activity: 'Padel', isNearby: false };
  const neighbour = { mode: 'partner', city: 'Ikoyi', activity: 'Ride', isNearby: true };
  globalThis.__paceMeetQuery = (sql, params) => {
    assert.equal(params[1].toLowerCase(), 'lekki');
    assert.equal(params[2], query.get('activity'));
    assert.deepEqual(params.slice(5), [query.get('country'), query.get('cityOnly') === '1', 25, 3]);
    if (!query.has('start')) assert.deepEqual(params.slice(3, 5), [null, null]);
    assert.match(sql, /SELECT \* FROM eligible WHERE lower\(city\)=lower\(\$2\)/);
    assert.match(sql, /WHERE country_code=\$6 AND city_key=lower\(\$2\) AND NOT \$7::boolean/);
    assert.match(sql, /ON c.country_code=\$6 AND c.city_key<>lower\(\$2\)/);
    assert.match(sql, /WHERE c.distance<=\$8 AND \(/);
    assert.match(sql, /e.mode='partner' AND t.partners<\$9/);
    assert.match(sql, /e.mode='group' AND t.groups<\$9/);
    assert.match(sql, /p.mode='partner' OR \(/);
    assert.match(sql, /\$3::text IS NULL OR p.activity=\$3/);
    assert.match(sql, /\$4::timestamptz IS NULL OR \(p.starts_at<\$5::timestamptz AND p.ends_at>\$4::timestamptz\)/);
    if (params[5] !== 'NG') return [];
    return params[6] ? [local] : [local, neighbour];
  };
  const get = () => handler(new Request('https://function.test/pacemate/api/pace-meet/plans?' + query));
  try {
    const response = await get();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { plans: [local], nearby: [neighbour] });
    query.set('cityOnly', '1');
    assert.deepEqual(await (await get()).json(), { plans: [local], nearby: [] });
    query.delete('cityOnly');
    query.set('country', 'PT');
    assert.deepEqual(await (await get()).json(), { plans: [], nearby: [] });
    query.set('country', 'NG');
    for (const field of ['activity', 'start', 'end']) query.delete(field);
    assert.deepEqual(await (await get()).json(), { plans: [local], nearby: [neighbour] });
  } finally { delete globalThis.__paceMeetQuery; }
});

test('guest reports derive their target from the room and a block closes the private chat', async () => {
  const viewer = '17000000-0000-0000-0000-000000000000';
  const other = '19000000-0000-0000-0000-000000000000';
  const room = '18000000-0000-0000-0000-000000000000';
  const writes = [];
  let blocked = false;
  globalThis.__paceMeetQuery = (query, params) => {
    if (query.includes('WHERE token_hash=$1')) return [{ id: viewer, name: 'Runner', country: 'NG' }];
    if (query.includes('FOR NO KEY UPDATE')) return [{ id: viewer }];
    if (query.includes('FOR SHARE OF r')) {
      assert.match(query, /b.blocker_id=\$2 AND b.blocked_id=g.id/);
      assert.match(query, /b.blocker_id=g.id AND b.blocked_id=\$2/);
      return blocked ? [] : [{ title: 'Other guest', otherId: other }];
    }
    if (query.includes('SELECT sender_id FROM')) {
      assert.match(query, /request_id=\$2 AND sender_id<>\$3/);
      assert.deepEqual(params.slice(1), [room, viewer]);
      return params[0] === '41' ? [{ sender_id: other }] : [];
    }
    if (query.includes('SELECT count(*)')) return [{ n: 0 }];
    if (query.includes('INSERT INTO public.pace_meet_reports')) writes.push(params);
    else if (query.includes('INSERT INTO public.pace_meet_blocks')) {
      assert.deepEqual(params, [viewer, other]);
      blocked = true;
    } else assert.fail(query);
    return [];
  };
  const call = (operation, body) => handler(new Request(
    `https://function.test/pacemate/api/pace-meet/private/${room}/${operation}`,
    {
      method: body ? 'POST' : 'GET',
      headers: { 'x-pace-meet-token': '1'.repeat(64), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    },
  ));
  try {
    assert.equal((await call('report', { messageId: '42', reason: 'Harassment' })).status, 404);
    assert.equal(writes.length, 0);
    assert.equal((await call('report', { messageId: '41', reason: 'Harassment', details: 'Unwanted messages', target: viewer })).status, 201);
    assert.deepEqual(writes, [[viewer, other, null, room, '41', 'Harassment', 'Unwanted messages']]);
    assert.equal((await call('report', { reason: 'Spam or scam' })).status, 201);
    assert.deepEqual(writes[1], [viewer, other, null, room, null, 'Spam or scam', '']);
    assert.equal((await call('block', {})).status, 200);
    assert.equal((await call('messages')).status, 403);
    assert.equal((await call('messages', { body: 'One more message' })).status, 403);
  } finally { delete globalThis.__paceMeetQuery; }
});
