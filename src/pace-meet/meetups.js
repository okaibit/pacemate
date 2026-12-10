export function memberMeetups(events, displayed = []) {
  const seen = new Set(displayed.map(event => event.id));
  return events.filter(event => event.host && !event.isExample && !seen.has(event.id));
}

export function nextMeetupOffset(offset, page) {
  const next = offset + page.events.length;
  return page.hasMore && page.events.length > 0 && next <= 10000 ? next : null;
}

export function meetupHref(id) {
  return '/app/events?' + new URLSearchParams({ event: String(id) });
}

export function meetupChatHref(event) {
  if (!event.mine && !event.isHost) return null;
  return `/app/events/${encodeURIComponent(event.id)}/chat?from=pace-meet`;
}

export const hostMeetupHref = '/app/events?host=1';

export const activityQuestions = {
  Run: 'Anyone up for an easy run this weekend?',
  Ride: 'Who’s in for a ride and coffee after?',
  Padel: 'Need a partner for a friendly padel match?',
  Hike: 'Who wants to try a new trail together?',
};

export function activityQuestion(kind) {
  return typeof kind === 'string' && Object.hasOwn(activityQuestions, kind)
    ? activityQuestions[kind]
    : null;
}

export function activityMeetupHref(kind) {
  return activityQuestion(kind)
    ? '/app/events?' + new URLSearchParams({ host: '1', activity: kind })
    : hostMeetupHref;
}

export const personalChatsHref = '/app/matches?from=pace-meet';

export function personalChatHref(id, fromPaceMeet = false) {
  const path = `/app/matches/${encodeURIComponent(id)}`;
  return fromPaceMeet ? path + '?from=pace-meet' : path;
}

export const timeChoices = {
  soon: 'Next 4 hours',
  tonight: 'Tonight',
  tomorrow: 'Tomorrow',
};

export function meetupWindow(choice, now = new Date()) {
  const start = new Date(now);
  const end = new Date(now);
  if (choice === 'tomorrow') {
    start.setDate(start.getDate() + 1);
    start.setHours(0, 0, 0, 0);
    end.setTime(+start);
    end.setDate(end.getDate() + 1);
  } else if (choice === 'tonight') {
    start.setHours(17, 0, 0, 0);
    if (start < now) start.setTime(+now);
    end.setHours(24, 0, 0, 0);
  } else {
    end.setTime(+now + 4 * 3600_000);
  }
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}
