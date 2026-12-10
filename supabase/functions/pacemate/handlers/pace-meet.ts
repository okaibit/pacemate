import { body, handle, HttpError, json } from '../server/http.ts';
import { paceMeetMessageId, paceMeetReportReasons } from "../pace-meet-safety.js";
import { cachePaceMeetCentre } from '../server/pace-meet-centres.ts';
import { paceMeetRadiusKm, paceMeetSparseCount, paceMeetDistanceSql } from '../server/pace-meet-nearby.js';
import { rows, transaction } from '../server/feature-db.ts';
import {
  activityName, cityName, countryCode, guestToken, PaceMeetError, planInput, text, timeRange, tokenHash,
} from '../server/pace-meet.js';

// Only server-owned column names and placeholders are passed into this SQL fragment.
function unblocked(first: string, second: string) {
  return `NOT EXISTS (SELECT 1 FROM public.pace_meet_blocks b
    WHERE (b.blocker_id=${first} AND b.blocked_id=${second})
       OR (b.blocker_id=${second} AND b.blocked_id=${first}))`;
}

async function availablePair(tx: any, viewer: string, other: string) {
  const [available] = await tx.unsafe(`SELECT id FROM public.pace_meet_guests g
    WHERE g.id=$2 AND g.suspended_at IS NULL AND ${unblocked('$1', 'g.id')}`, [viewer, other]);
  if (!available) throw new HttpError(404, 'This guest is unavailable.');
}

const planColumns = `p.id, p.mode, p.city, p.country_code AS country, p.activity, p.title, p.place, p.note,
  p.starts_at AS "startsAt", p.ends_at AS "endsAt", g.name AS "hostName",
  coalesce(p.owner_id=$1::uuid,false) AS "isHost",
  EXISTS(SELECT 1 FROM public.pace_meet_attendees a WHERE a.plan_id=p.id AND a.guest_id=$1::uuid) AS joined,
  (SELECT count(*)::int FROM public.pace_meet_attendees a WHERE a.plan_id=p.id) AS going,
  (SELECT r.status FROM public.pace_meet_requests r WHERE r.plan_id=p.id AND r.sender_id=$1::uuid) AS "requestStatus"`;

async function guest(req: Request) {
  const token = req.headers.get('x-pace-meet-token');
  if (!token) return null;
  const hash = await tokenHash(token);
  const [viewer] = hash ? await rows('SELECT id,name,country_code AS country,suspended_at FROM public.pace_meet_guests WHERE token_hash=$1', [hash]) : [];
  if (!viewer) throw new HttpError(401, 'This guest session has expired. Choose a display name to continue.');
  if (viewer.suspended_at) throw new HttpError(403, 'This guest session is suspended.');
  return { id: viewer.id, name: viewer.name, country: viewer.country };
}

async function lockedGuest(tx: any, id: string) {
  await tx.unsafe('SELECT id FROM public.pace_meet_guests WHERE id=$1 FOR NO KEY UPDATE', [id]);
}

async function lockedPlan(tx: any, id: string, active = false) {
  const [plan] = await tx.unsafe(`SELECT * FROM public.pace_meet_plans WHERE id=$1
    AND cancelled_at IS NULL AND (NOT $2::boolean OR ends_at>now()) FOR UPDATE`, [id, active]);
  if (!plan) throw new HttpError(404, 'This plan is no longer available.');
  return plan;
}

type Thread = { column: 'plan_id' | 'request_id'; title: string; country?: string | null; otherId?: string };

async function thread(tx: any, type: string, id: string, viewer: string): Promise<Thread> {
  if (type === 'group') {
    const [group] = await tx.unsafe(`SELECT p.title FROM public.pace_meet_plans p
      JOIN public.pace_meet_attendees a ON a.plan_id=p.id AND a.guest_id=$2
      JOIN public.pace_meet_guests host ON host.id=p.owner_id
      WHERE p.id=$1 AND p.mode='group' AND p.cancelled_at IS NULL
      AND host.suspended_at IS NULL AND ${unblocked('$2', 'p.owner_id')} FOR SHARE OF p,a`, [id, viewer]);
    if (group) return { column: 'plan_id', title: group.title };
  }
  if (type === 'private') {
    const [direct] = await tx.unsafe(`SELECT g.id AS "otherId",g.name AS title,g.country_code AS country FROM public.pace_meet_requests r
      JOIN public.pace_meet_guests g ON g.id=CASE WHEN r.sender_id=$2 THEN r.recipient_id ELSE r.sender_id END
      WHERE r.id=$1 AND $2 IN (r.sender_id,r.recipient_id) AND r.status='accepted'
      AND g.suspended_at IS NULL AND ${unblocked('$2', 'g.id')} FOR SHARE OF r`, [id, viewer]);
    if (direct) return { column: 'request_id', title: direct.title, country: direct.country, otherId: direct.otherId };
  }
  throw new HttpError(403, 'Join the club session or accept the chat request first.');
}

async function dispatch(req: Request, { params }: any) {
  const { action, id, operation } = params;
  if (action === 'guest' && req.method === 'POST' && !id) {
    const input = await body(req);
    const name = text(input.name, 32, 'Display name', 2);
    const country = countryCode(input.country);
    const token = guestToken();
    const [viewer] = await rows('INSERT INTO public.pace_meet_guests(token_hash,name,country_code) VALUES($1,$2,$3) RETURNING id,name,country_code AS country',
      [await tokenHash(token), name, country]);
    return json({ viewer, token }, 201);
  }

  const viewer = await guest(req);
  if (action === 'plans' && !id && req.method === 'GET') {
    const filters = new URL(req.url).searchParams;
    const city = cityName(filters.get('city'));
    const country = countryCode(filters.get('country'));
    const activity = filters.has('activity') ? activityName(filters.get('activity')) : null;
    const [start, end] = filters.has('start') || filters.has('end')
      ? timeRange(filters.get('start'), filters.get('end')) : [null, null];
    const cityOnly = filters.get('cityOnly') === '1';
    if (!cityOnly) await cachePaceMeetCentre(city, country);
    const plans = await rows(`WITH eligible AS (
      SELECT p.* FROM public.pace_meet_plans p JOIN public.pace_meet_guests host ON host.id=p.owner_id
      WHERE p.country_code=$6 AND p.cancelled_at IS NULL AND p.ends_at>now()
      AND host.suspended_at IS NULL AND ${unblocked('$1::uuid', 'p.owner_id')}
      AND (p.mode='partner' OR (
        ($3::text IS NULL OR p.activity=$3)
        AND ($4::timestamptz IS NULL OR (p.starts_at<$5::timestamptz AND p.ends_at>$4::timestamptz))
      ))
    ), local AS (
      SELECT * FROM eligible WHERE lower(city)=lower($2)
    ), local_totals AS (
      SELECT count(DISTINCT owner_id) FILTER (WHERE mode='partner' AND owner_id IS DISTINCT FROM $1::uuid) AS partners,
        count(*) FILTER (WHERE mode='group') AS groups
      FROM local
    ), origin AS (
      SELECT latitude,longitude FROM public.pace_meet_city_centres
      WHERE country_code=$6 AND city_key=lower($2) AND NOT $7::boolean
    ), neighbour_centres AS (
      SELECT c.city_key, ${paceMeetDistanceSql} AS distance
      FROM origin o JOIN public.pace_meet_city_centres c
        ON c.country_code=$6 AND c.city_key<>lower($2)
    ), candidates AS (
      SELECT local.*,false AS is_nearby,NULL::float8 AS distance FROM local
      UNION ALL
      SELECT e.*,true AS is_nearby,c.distance FROM eligible e
      JOIN neighbour_centres c ON c.city_key=lower(e.city)
      CROSS JOIN local_totals t
      WHERE c.distance<=$8 AND (
        (e.mode='partner' AND t.partners<$9 AND e.owner_id IS DISTINCT FROM $1::uuid)
        OR (e.mode='group' AND t.groups<$9)
      )
    ), deduplicated AS (
      SELECT *,row_number() OVER (
        PARTITION BY mode,CASE WHEN mode='partner' THEN owner_id ELSE id END
        ORDER BY is_nearby,distance NULLS FIRST,created_at DESC,id
      ) AS owner_rank FROM candidates
    ), ranked AS (
      SELECT *,row_number() OVER (PARTITION BY mode,is_nearby ORDER BY distance NULLS FIRST,starts_at,id) AS result_rank
      FROM deduplicated WHERE owner_rank=1
    )
    SELECT ${planColumns},p.is_nearby AS "isNearby"
    FROM ranked p JOIN public.pace_meet_guests g ON g.id=p.owner_id
    WHERE p.result_rank<=CASE WHEN p.is_nearby THEN 20 ELSE 60 END
    ORDER BY p.is_nearby,p.mode DESC,p.result_rank`,
    [viewer?.id ?? null, city, activity, start, end, country, cityOnly, paceMeetRadiusKm, paceMeetSparseCount]);
    return json({ plans: plans.filter(plan => !plan.isNearby), nearby: plans.filter(plan => plan.isNearby) });
  }

  if (!viewer) throw new HttpError(401, 'Choose a display name to continue.');
  const guestId = viewer.id;

  if (action === 'guest' && req.method === 'GET' && !id) return json({ viewer });
  if (action === 'guest' && req.method === 'PUT' && !id) {
    const input = await body(req);
    const [updated] = await rows(`UPDATE public.pace_meet_guests SET name=$2,country_code=$3
      WHERE id=$1 RETURNING id,name,country_code AS country`,
    [guestId, text(input.name, 32, 'Display name', 2), countryCode(input.country)]);
    return json({ viewer: updated });
  }

  if (action === 'mine' && !id && req.method === 'GET') {
    const plans = await rows(`SELECT ${planColumns} FROM public.pace_meet_plans p
      JOIN public.pace_meet_guests g ON g.id=p.owner_id
      WHERE p.cancelled_at IS NULL AND g.suspended_at IS NULL AND ${unblocked('$1', 'p.owner_id')}
      AND (p.owner_id=$1 OR EXISTS (
        SELECT 1 FROM public.pace_meet_attendees a WHERE a.plan_id=p.id AND a.guest_id=$1))
      ORDER BY p.starts_at DESC LIMIT 60`, [guestId]);
    const requests = await rows(`SELECT r.id,r.status,r.recipient_id=$1 AS incoming,g.name AS "otherName",
      p.title AS "planTitle",p.activity,g.country_code AS "otherCountry"
      FROM public.pace_meet_requests r JOIN public.pace_meet_plans p ON p.id=r.plan_id
      JOIN public.pace_meet_guests g ON g.id=CASE WHEN r.sender_id=$1 THEN r.recipient_id ELSE r.sender_id END
      WHERE $1 IN(r.sender_id,r.recipient_id) AND g.suspended_at IS NULL AND ${unblocked('$1', 'g.id')}
      AND (r.status='accepted' OR
        (p.cancelled_at IS NULL AND p.ends_at>now()))
      ORDER BY r.created_at DESC LIMIT 100`, [guestId]);
    return json({ plans, requests });
  }

  if (action === 'plans' && !id && req.method === 'POST') {
    const values = planInput(await body(req));
    const plan = await transaction(async tx => {
      await lockedGuest(tx, guestId);
      const [{ n }] = await tx.unsafe(`SELECT count(*)::int AS n FROM public.pace_meet_plans
        WHERE owner_id=$1 AND created_at>now()-interval '1 day'`, [guestId]);
      if (n >= 10) throw new HttpError(429, 'You’ve posted several plans today. Try again tomorrow.');
      const [result] = await tx.unsafe(`INSERT INTO public.pace_meet_plans
        (owner_id,mode,city,activity,title,place,note,starts_at,ends_at,country_code)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [guestId, ...values]);
      if (values[0] === 'group') await tx.unsafe(
        'INSERT INTO public.pace_meet_attendees(plan_id,guest_id) VALUES($1,$2)', [result.id, guestId],
      );
      return result;
    });
    await cachePaceMeetCentre(String(values[1]), String(values[8]));
    return json({ plan }, 201);
  }

  if (action === 'plans' && id && !operation && req.method === 'DELETE') {
    const [deleted] = await rows(`UPDATE public.pace_meet_plans SET cancelled_at=now()
      WHERE id=$1 AND owner_id=$2 AND cancelled_at IS NULL RETURNING id`, [id, guestId]);
    if (!deleted) throw new HttpError(404, 'This plan is no longer available.');
    return json({ ok: true });
  }

  if (action === 'plans' && id && operation === 'join' && ['POST', 'DELETE'].includes(req.method)) {
    await transaction(async tx => {
      const plan = await lockedPlan(tx, id, req.method === 'POST');
      if (plan.mode !== 'group') throw new HttpError(422, 'Send a chat request for a partner plan.');
      if (req.method === 'POST') {
        await availablePair(tx, guestId, plan.owner_id);
        await tx.unsafe(`INSERT INTO public.pace_meet_attendees(plan_id,guest_id)
          VALUES($1,$2) ON CONFLICT DO NOTHING`, [id, guestId]);
      } else {
        if (plan.owner_id === guestId) throw new HttpError(422, 'Cancel your plan to close the club session.');
        await tx.unsafe('DELETE FROM public.pace_meet_attendees WHERE plan_id=$1 AND guest_id=$2', [id, guestId]);
      }
    });
    return json({ ok: true });
  }

  if (action === 'plans' && id && operation === 'request' && req.method === 'POST') {
    const request = await transaction(async tx => {
      await lockedGuest(tx, guestId);
      const plan = await lockedPlan(tx, id, true);
      if (plan.mode !== 'partner' || plan.owner_id === guestId) throw new HttpError(422, 'Choose another guest’s partner plan.');
      await availablePair(tx, guestId, plan.owner_id);
      const [existing] = await tx.unsafe('SELECT id,status FROM public.pace_meet_requests WHERE plan_id=$1 AND sender_id=$2', [id, guestId]);
      if (existing) return existing;
      const [{ n }] = await tx.unsafe(`SELECT count(*)::int AS n FROM public.pace_meet_requests
        WHERE sender_id=$1 AND created_at>now()-interval '1 day'`, [guestId]);
      if (n >= 20) throw new HttpError(429, 'You’ve reached today’s chat request limit.');
      const [created] = await tx.unsafe(`INSERT INTO public.pace_meet_requests(plan_id,sender_id,recipient_id)
        VALUES($1,$2,$3) RETURNING id,status`, [id, guestId, plan.owner_id]);
      return created;
    });
    return json({ request });
  }

  if (action === 'requests' && id && !operation && req.method === 'POST') {
    const { decision } = await body(req);
    if (decision !== 'accepted' && decision !== 'declined') throw new HttpError(422, 'Choose accept or decline.');
    const [updated] = await rows(`UPDATE public.pace_meet_requests r SET status=$3
      FROM public.pace_meet_plans p WHERE r.id=$1 AND r.recipient_id=$2 AND r.status='pending'
      AND p.id=r.plan_id AND p.cancelled_at IS NULL AND p.ends_at>now()
      AND ${unblocked('r.recipient_id', 'r.sender_id')}
      AND EXISTS(SELECT 1 FROM public.pace_meet_guests g WHERE g.id=r.sender_id AND g.suspended_at IS NULL)
      RETURNING r.id,r.status`, [id, guestId, decision]);
    if (!updated) throw new HttpError(404, 'This request is no longer pending.');
    return json({ request: updated });
  }

  if ((action === 'group' || action === 'private') && id &&
      (operation === 'report' || operation === 'block') && req.method === 'POST') {
    const input = await body(req);
    const messageId = paceMeetMessageId(input.messageId);
    if ((input.messageId != null || action === 'group') && !messageId) {
      throw new HttpError(422, 'Choose a message from this chat.');
    }
    const reporting = operation === 'report';
    if (reporting && !paceMeetReportReasons.includes(input.reason)) {
      throw new HttpError(422, 'Choose a reason for the report.');
    }

    await transaction(async tx => {
      await lockedGuest(tx, guestId);
      const context = await thread(tx, action, id, guestId);
      let target = context.otherId;
      if (messageId) {
        const [message] = await tx.unsafe(`SELECT sender_id FROM public.pace_meet_messages
          WHERE id=$1 AND ${context.column}=$2 AND sender_id<>$3`, [messageId, id, guestId]);
        if (!message) throw new HttpError(404, 'Message not found in this chat.');
        target = message.sender_id;
      }
      if (!target || target === guestId) throw new HttpError(422, 'Choose another guest.');

      if (!reporting) {
        await tx.unsafe(`INSERT INTO public.pace_meet_blocks(blocker_id,blocked_id)
          VALUES($1,$2) ON CONFLICT DO NOTHING`, [guestId, target]);
        return;
      }

      const [{ n }] = await tx.unsafe(`SELECT count(*)::int AS n FROM public.pace_meet_reports
        WHERE reporter_id=$1 AND created_at>now()-interval '1 day'`, [guestId]);
      if (n >= 20) throw new HttpError(429, 'You’ve reached today’s report limit.');
      await tx.unsafe(`INSERT INTO public.pace_meet_reports
        (reporter_id,reported_id,plan_id,request_id,message_id,reason,details)
        VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
      [guestId, target, action === 'group' ? id : null, action === 'private' ? id : null,
        messageId, input.reason, text(input.details, 500, 'Details', 0)]);
    });
    return json({ ok: true }, reporting ? 201 : 200);
  }

  if ((action === 'group' || action === 'private') && id && operation === 'messages') {
    if (req.method === 'GET') {
      return await transaction(async tx => {
        const { column, title, country } = await thread(tx, action, id, guestId);
        const messages = await tx.unsafe(`SELECT m.id,m.body,m.created_at AS "createdAt",g.name,g.country_code AS country,
          m.sender_id=$2 AS mine FROM public.pace_meet_messages m
          JOIN public.pace_meet_guests g ON g.id=m.sender_id
          WHERE m.${column}=$1 AND g.suspended_at IS NULL AND ${unblocked('$2', 'm.sender_id')}
          ORDER BY m.id DESC LIMIT 100`, [id, guestId]);
        return json({ title, country: country ?? null, messages: messages.reverse() });
      });
    }
    if (req.method === 'POST') {
      const message = text((await body(req)).body, 1000, 'Message');
      await transaction(async tx => {
        await lockedGuest(tx, guestId);
        const { column } = await thread(tx, action, id, guestId);
        const [{ n }] = await tx.unsafe(`SELECT count(*)::int AS n FROM public.pace_meet_messages
          WHERE sender_id=$1 AND created_at>now()-interval '1 minute'`, [guestId]);
        if (n >= 20) throw new HttpError(429, 'Slow down before sending another message.');
        await tx.unsafe(`INSERT INTO public.pace_meet_messages(${column},sender_id,body)
          VALUES($1,$2,$3)`, [id, guestId, message]);
      });
      return json({ ok: true }, 201);
    }
  }

  throw new HttpError(405, 'Method not allowed.');
}

export default handle(async (req, context) => {
  try { return await dispatch(req, context); }
  catch (error) {
    if (error instanceof PaceMeetError) throw new HttpError(error.status, error.message);
    throw error;
  }
});
