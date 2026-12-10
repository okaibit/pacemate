<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import CountrySelect from '../pace-meet/CountrySelect.vue';
import { countryLabel } from '../pace-meet/countries.js';
import Modal from '../components/Modal.vue';
import { paceMeetRadiusKm } from '../../supabase/functions/pacemate/server/pace-meet-nearby.js';
import { paceMeetReportReasons } from '../../supabase/functions/pacemate/pace-meet-safety.js';
import { PACE_MEET_FAVICON } from '../seo.js';
import { EVENT_KINDS } from '../options.js';
import { paceMeetRequest } from '../pace-meet/client.js';
import { activityQuestions, meetupWindow, timeChoices } from '../pace-meet/meetups.js';

const cityKey = 'pacemeet:city';
const countryKey = 'pacemeet:country';
const cityOnlyKey = 'pacemeet:city-only';
const guestKey = 'pacemeet:guest';
const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key, value) => {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); }
  catch { /* The current tab can still use the session. */ }
};
const screen = ref('Explore');
const city = ref('');
const cityOnly = ref(false);
const country = ref('');
const activity = ref('');
const windowChoice = ref('');
const results = ref([]);
const searched = ref(false);
const resultCity = ref('');
const mine = ref([]);
const requests = ref([]);
const token = ref(null);
const viewer = ref(null);
const name = ref('');
const guestCountry = ref('');
const identity = ref(false);
const draft = ref(null);
const thread = ref(null);
const safety = ref(null);
const messages = ref([]);
const message = ref('');
const error = ref('');
const notice = ref('');
const loading = ref(false);
const working = ref(false);
const heading = ref(null);
const nearbyHeading = ref(null);
const chatLog = ref(null);
let pendingAction;
let timer;
let searchVersion = 0;
let activeFetch = null;
let disposed = false;

const resultAreas = computed(() => [
  { key: 'city', sections: categorizePlans(results.value.filter(plan => !plan.isNearby)) },
  { key: 'nearby', sections: categorizePlans(results.value.filter(plan => plan.isNearby)).filter(section => section.plans.length) },
].filter(area => area.sections.length));

function categorizePlans(plans) {
  return [
    { mode: 'partner', label: 'People', plans: plans.filter(plan => plan.mode === 'partner') },
    { mode: 'group', label: 'Club sessions', plans: plans.filter(plan => plan.mode === 'group') },
  ];
}
const groupChats = computed(() => mine.value.filter(plan => plan.mode === 'group' && plan.joined));
const pendingRequests = computed(() => requests.value.filter(request => request.status === 'pending'));
const privateChats = computed(() => requests.value.filter(request => request.status === 'accepted'));

function request(path, options) {
  return paceMeetRequest('/api/pace-meet/' + path, { token: token.value, ...options });
}

function changeScreen(next) {
  if (working.value) return;
  const changed = screen.value !== next || Boolean(thread.value);
  screen.value = next;
  thread.value = null;
  message.value = '';
  error.value = '';
  notice.value = '';
  if (next !== 'Explore') refreshMine();
  if (changed) nextTick(() => heading.value?.focus({ preventScroll: true }));
}

function failure(cause) {
  if (cause.status === 401 && token.value) {
    token.value = null;
    viewer.value = null;
    mine.value = [];
    requests.value = [];
    thread.value = null;
    store(guestKey, null);
  }
  error.value = cause.message;
}

async function search(focusResults = false) {
  const queryCity = city.value.trim();
  const queryCountry = country.value;
  if (!queryCity || !queryCountry) {
    error.value = 'Enter your city and country to see nearby plans.';
    return;
  }
  const version = ++searchVersion;
  store(cityKey, queryCity);
  store(countryKey, queryCountry);
  const query = new URLSearchParams({ city: queryCity, country: queryCountry });
  if (cityOnly.value) query.set('cityOnly', '1');
  if (activity.value) query.set('activity', activity.value);
  if (windowChoice.value) {
    const window = meetupWindow(windowChoice.value);
    query.set('start', window.startsAt);
    query.set('end', window.endsAt);
  }
  loading.value = true;
  error.value = '';
  results.value = [];
  searched.value = false;
  try {
    const page = await request('plans?' + query);
    if (version !== searchVersion || disposed) return;
    results.value = [...page.plans, ...(page.nearby ?? [])];
    resultCity.value = placeLabel(queryCity, queryCountry);
    searched.value = true;
    if (focusResults && screen.value === 'Explore') {
      await nextTick();
      if (version === searchVersion) nearbyHeading.value?.focus();
    }
  } catch (cause) {
    if (version === searchVersion && !disposed) failure(cause);
  } finally {
    if (version === searchVersion) loading.value = false;
  }
}

function changeSearchArea(event) {
  cityOnly.value = event.target.checked;
  store(cityOnlyKey, cityOnly.value ? '1' : null);
  if ((searched.value || loading.value) && city.value.trim() && country.value) search();
}

async function refreshMine(showError = true) {
  if (!viewer.value) return;
  if (activeFetch) {
    if (!showError) return;
    await activeFetch.catch(() => {});
    if (disposed || !viewer.value || activeFetch) return;
  }
  const session = token.value;
  const fetch = request('mine');
  activeFetch = fetch;
  try {
    const data = await fetch;
    if (disposed || session !== token.value) return;
    mine.value = data.plans;
    requests.value = data.requests;
  } catch (cause) {
    if (showError && !disposed && session === token.value) failure(cause);
  } finally {
    activeFetch = null;
  }
}

async function write(action) {
  if (working.value) return;
  error.value = '';
  notice.value = '';
  if (!viewer.value?.country) {
    name.value = viewer.value?.name || name.value;
    guestCountry.value = guestCountry.value || draft.value?.country || country.value;
    pendingAction = action;
    identity.value = true;
    return;
  }
  working.value = true;
  try { await action(); }
  catch (cause) { failure(cause); }
  finally { working.value = false; }
}

async function createGuest() {
  if (working.value) return;
  error.value = '';
  working.value = true;
  let next;
  try {
    const data = await request('guest', {
      method: viewer.value ? 'PUT' : 'POST',
      body: { name: name.value, country: guestCountry.value },
    });
    if (data.token) {
      token.value = data.token;
      store(guestKey, data.token);
    }
    viewer.value = data.viewer;
    identity.value = false;
    next = pendingAction;
    pendingAction = null;
  } catch (cause) { failure(cause); }
  finally { working.value = false; }
  if (next) await write(next);
}

function cancelIdentity() {
  if (working.value) return;
  identity.value = false;
  pendingAction = null;
  error.value = '';
}

function openDraft(mode, kind = activity.value || 'Run', title = '') {
  const defaultWindow = windowChoice.value || 'soon';
  const start = new Date(meetupWindow(defaultWindow).startsAt);
  if (start <= new Date()) start.setMinutes(start.getMinutes() + 30);
  const localStart = new Date(+start - start.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  draft.value = { mode, city: city.value, country: country.value, activity: kind, title, place: '', note: '', start: localStart, window: defaultWindow };
  error.value = '';
  notice.value = '';
}

function closeDraft() {
  if (working.value) return;
  draft.value = null;
  error.value = '';
}

function savePlan() {
  write(async () => {
    const form = draft.value;
    let range = meetupWindow(form.window);
    if (form.mode === 'group') {
      const start = new Date(form.start);
      if (!Number.isFinite(+start) || start <= new Date()) throw new Error('Choose a future club session time.');
      range = { startsAt: start.toISOString(), endsAt: new Date(+start + 2 * 3600_000).toISOString() };
    }
    const title = form.mode === 'partner' ? `Looking for a ${form.activity.toLowerCase()} partner` : form.title;
    await request('plans', { method: 'POST', body: { ...form, title, ...range } });
    city.value = form.city.trim();
    country.value = form.country;
    store(countryKey, country.value);
    store(cityKey, city.value);
    draft.value = null;
    screen.value = 'My plans';
    await refreshMine();
    notice.value = 'Your plan is up.';
  });
}

function join(plan) {
  write(async () => {
    await request(`plans/${plan.id}/join`, { method: 'POST' });
    if (!plan.joined) plan.going++;
    plan.joined = true;
    await refreshMine();
    openThread('group', plan.id, plan.title);
  });
}

function manage(plan) {
  write(async () => {
    await request(`plans/${plan.id}${plan.isHost ? '' : '/join'}`, { method: 'DELETE' });
    if (plan.isHost) results.value = results.value.filter(result => result.id !== plan.id);
    else {
      const result = results.value.find(result => result.id === plan.id);
      if (result?.joined) {
        result.joined = false;
        result.going = Math.max(0, result.going - 1);
      }
    }
    await refreshMine();
    notice.value = plan.isHost ? 'Plan cancelled.' : 'You’ve left the club session.';
  });
}

function askToChat(plan) {
  write(async () => {
    const data = await request(`plans/${plan.id}/request`, { method: 'POST' });
    plan.requestStatus = data.request.status;
    notice.value = 'Chat request sent. Check Chats for a reply.';
    await refreshMine();
  });
}

function decide(chat, decision) {
  write(async () => {
    await request(`requests/${chat.id}`, { method: 'POST', body: { decision } });
    await refreshMine();
    if (decision === 'accepted') openThread('private', chat.id, chat.otherName, chat.otherCountry);
  });
}

function openThread(type, id, title, code = null) {
  screen.value = 'Chats';
  thread.value = { type, id, title, country: code };
  messages.value = [];
  message.value = '';
  error.value = '';
  notice.value = '';
  refreshThread();
  nextTick(() => heading.value?.focus({ preventScroll: true }));
}

async function refreshThread(showError = true) {
  const current = thread.value;
  if (!current || current.loading) return;
  current.loading = true;
  try {
    const data = await request(`${current.type}/${current.id}/messages`);
    if (thread.value !== current || disposed) return;
    const log = chatLog.value;
    const nearBottom = !log || log.scrollHeight - log.scrollTop - log.clientHeight < 50;
    current.country = data.country;
    messages.value = data.messages;
    if (nearBottom) {
      await nextTick();
      if (thread.value === current && chatLog.value) chatLog.value.scrollTop = chatLog.value.scrollHeight;
    }
  } catch (cause) {
    if (thread.value !== current || disposed) return;
    if (cause.status === 403 || cause.status === 404) {
      thread.value = null;
      safety.value = null;
      messages.value = [];
      message.value = '';
      notice.value = 'This chat is no longer available.';
      refreshMine(false);
    } else if (showError) failure(cause);
  } finally { current.loading = false; }
}

function send() {
  write(async () => {
    const current = thread.value;
    if (!current || !message.value.trim()) return;
    await request(`${current.type}/${current.id}/messages`, { method: 'POST', body: { body: message.value } });
    if (thread.value === current) {
      message.value = '';
      await refreshThread();
    }
  });
}

function openSafety(operation, entry = null) {
  if (!thread.value || entry?.mine) return;
  safety.value = {
    operation, entry, room: thread.value,
    target: entry?.name || thread.value.title, reason: '', details: '',
  };
  error.value = '';
}

function closeSafety() {
  if (working.value) return;
  safety.value = null;
  error.value = '';
}

function saveSafety() {
  write(async () => {
    const item = safety.value;
    if (!item) return;
    const { room, operation, entry, reason, details } = item;
    await request(`${room.type}/${room.id}/${operation}`, {
      method: 'POST',
      body: { messageId: entry?.id ?? null, reason, details },
    });
    safety.value = null;
    if (operation === 'report') {
      notice.value = 'Report sent for review.';
      return;
    }
    results.value = [];
    searched.value = false;
    notice.value = `Blocked ${item.target}.`;
    if (thread.value === room) {
      messages.value = [];
      if (room.type === 'private') {
        thread.value = null;
        message.value = '';
      } else {
        thread.value = { ...room, loading: false };
        await refreshThread();
      }
    }
    await refreshMine();
  });
}

function dateTime(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function placeLabel(city, code) {
  return [city, countryLabel(code)].filter(Boolean).join(', ');
}

async function setupLocation() {
  city.value = read(cityKey) || '';
  const rememberedCountry = read(countryKey);
  if (countryLabel(rememberedCountry)) country.value = rememberedCountry;
  if (city.value && country.value) {
    await search();
    return;
  }
  try {
    const response = await fetch('/pace-meet-location', { signal: AbortSignal.timeout?.(3500) });
    const data = await response.json();
    if (disposed || !countryLabel(data.country) || typeof data.city !== 'string' || !data.city.trim()) return;
    const suggestedCity = data.city.trim();
    if (city.value && city.value.trim().toLowerCase() !== suggestedCity.toLowerCase()) return;
    if (country.value && country.value !== data.country) return;
    city.value ||= suggestedCity;
    country.value ||= data.country;
    await search();
  } catch { /* The editable location fields work when IP location is unavailable. */ }
}

onMounted(async () => {
  cityOnly.value = read(cityOnlyKey) === '1';
  token.value = read(guestKey);
  if (token.value) {
    try { viewer.value = (await request('guest')).viewer; }
    catch (cause) { failure(cause); }
  }
  if (disposed) return;
  setupLocation();
  refreshMine(false);
  timer = setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (thread.value) refreshThread(false);
    else if (screen.value !== 'Explore') refreshMine(false);
  }, 5000);
});
onBeforeUnmount(() => { disposed = true; clearInterval(timer); });
</script>

<template>
  <div class="pace-meet">
    <header class="campaign-header">
      <button type="button" class="brand-lockup home" @click="changeScreen('Explore')"><img class="brand-mark" :src="PACE_MEET_FAVICON" alt="">PaceMeet</button>
    </header>

    <main class="campaign-main">
      <nav class="app-nav" aria-label="PaceMeet">
        <button v-for="tab in ['Explore', 'My plans', 'Chats']" :key="tab" type="button"
          :aria-current="screen === tab ? 'page' : undefined" :disabled="working" @click="changeScreen(tab)">{{ tab }}</button>
        <button type="button" :disabled="working" @click="openDraft('group')">Run a club</button>
      </nav>

      <p v-if="!draft && !identity && !safety && error" class="feedback" role="alert">{{ error }}</p>
      <p v-if="notice" class="feedback" role="status">{{ notice }}</p>

      <template v-if="screen === 'Explore'">
        <section class="intro">
          <h1 ref="heading" tabindex="-1">Who’s up for <em>a session?</em></h1>
          <p>See who’s up for playing or training near you.</p>
          <p class="intro-note">No app download or account needed.</p>
        </section>

        <form class="filters" @submit.prevent="search(true)">
          <label class="filter-city">City<input v-model="city" type="text" maxlength="60" autocomplete="address-level2" placeholder="Enter your city" required></label>
          <label class="select-field filter-country">Country<CountrySelect v-model="country" autocomplete="country" /></label>
          <button class="filter-action filter-search" type="submit" :disabled="loading">{{ loading ? 'Looking…' : 'Explore nearby' }}</button>
          <label class="search-area"><input type="checkbox" :checked="cityOnly" @change="changeSearchArea"> This city only</label>
          <details class="meetup-filters">
            <summary>Club session filters</summary>
            <div class="meetup-filter-fields">
              <label class="select-field">Activity<select v-model="activity"><option value="">All activities</option><option v-for="kind in EVENT_KINDS" :key="kind">{{ kind }}</option></select></label>
              <label class="select-field">When<select v-model="windowChoice"><option value="">Any time</option><option v-for="(label, value) in timeChoices" :key="value" :value="value">{{ label }}</option></select></label>
            </div>
          </details>
        </form>

        <section class="feed" aria-label="Nearby plans" :aria-busy="loading">
          <p v-if="loading" role="status">Finding nearby people and club sessions…</p>
          <template v-if="searched">
            <h2 ref="nearbyHeading" tabindex="-1">In {{ resultCity }}</h2>
            <section v-for="area in resultAreas" :key="area.key" class="result-area">
              <h2 v-if="area.key === 'nearby'">Nearby areas <span class="distance-note">Within {{ paceMeetRadiusKm }} km</span></h2>
              <section v-for="section in area.sections" :key="section.mode" class="result-section">
                <h3>{{ section.label }}</h3>
                <p v-if="!section.plans.length">{{ section.mode === 'partner' ? 'Nobody has shared availability here yet.' : 'No club sessions found.' }}</p>
                <article v-for="plan in section.plans" :key="plan.id" class="invitation">
                  <p class="activity">{{ plan.activity }} · {{ placeLabel(plan.city, plan.country) }}</p>
                  <h4>{{ plan.mode === 'partner' ? plan.hostName : plan.title }}</h4>
                  <p class="details"><template v-if="plan.mode === 'group'">{{ plan.hostName }} · </template>{{ dateTime(plan.startsAt) }}<template v-if="plan.mode === 'partner'"> to {{ dateTime(plan.endsAt) }}</template></p>
                  <p v-if="plan.place">{{ plan.place }}</p>
                  <p v-if="plan.note" class="message">{{ plan.note }}</p>
                  <div class="actions">
                    <span v-if="plan.mode === 'group'">{{ plan.going }} going</span>
                    <button v-if="plan.mode === 'group' && plan.joined" type="button" class="primary" @click="openThread('group', plan.id, plan.title)">Group chat</button>
                    <button v-else-if="plan.mode === 'group'" type="button" class="primary" :disabled="working" @click="join(plan)">Join club session</button>
                    <span v-else-if="plan.isHost">Your availability</span>
                    <button v-else-if="plan.requestStatus === 'accepted'" type="button" class="primary" @click="changeScreen('Chats')">Open personal chats</button>
                    <span v-else-if="plan.requestStatus">{{ plan.requestStatus === 'pending' ? 'Request sent' : 'Request declined' }}</span>
                    <button v-else type="button" class="primary" :disabled="working" @click="askToChat(plan)">Request a chat</button>
                  </div>
                </article>
                <button v-if="area.key === 'city' && section.mode === 'partner'" class="outline share-availability" type="button" @click="openDraft('partner')">I’m up for it</button>
              </section>
            </section>
          </template>
        </section>

        <section class="activity-prompts" aria-labelledby="pace-activities">
          <h2 id="pace-activities">Make a plan</h2>
          <button v-if="!searched" class="share-availability" type="button" @click="openDraft('partner')">I’m up for it <span aria-hidden="true">→</span></button>
          <ul><li v-for="(question, kind) in activityQuestions" :key="kind">
            <button type="button" @click="openDraft('group', kind, question)">{{ question }} <span aria-hidden="true">→</span></button>
          </li></ul>
        </section>
      </template>

      <section v-else-if="screen === 'My plans'" class="panel">
        <h1 ref="heading" tabindex="-1">My plans</h1>
        <p v-if="!mine.length">Club sessions you join or publish and availability you share appear here.</p>
        <article v-for="plan in mine" :key="plan.id" class="list-item">
          <div><h2>{{ plan.title }}</h2><p>{{ placeLabel(plan.city, plan.country) }} · {{ dateTime(plan.startsAt) }}</p></div>
          <div class="actions">
            <button v-if="plan.mode === 'group' && plan.joined" class="outline" type="button" @click="openThread('group', plan.id, plan.title)">Group chat</button>
            <button class="outline" type="button" :disabled="working" @click="manage(plan)">{{ plan.isHost ? 'Cancel plan' : 'Leave club session' }}</button>
          </div>
        </article>
      </section>

      <section v-else class="panel">
        <template v-if="thread">
          <button type="button" class="outline" :disabled="working" @click="changeScreen('Chats')">All chats</button>
          <h1 ref="heading" tabindex="-1">{{ thread.title }}</h1>
          <p v-if="thread.country" class="chat-country">{{ countryLabel(thread.country) }}</p>
          <div v-if="thread.type === 'private'" class="chat-safety">
            <button type="button" class="chat-safety-link" :disabled="working" @click="openSafety('report')">Report chat</button>
            <button type="button" class="chat-safety-link" :disabled="working" @click="openSafety('block')">Block guest</button>
          </div>
          <div ref="chatLog" class="chat-log" role="log" aria-label="Messages">
            <p v-if="!messages.length">Say hello and make a plan.</p>
            <div v-for="entry in messages" :key="entry.id" class="chat-message" :class="{ mine: entry.mine }">
              <strong>{{ entry.mine ? 'You' : entry.name }}<template v-if="entry.country"> · {{ countryLabel(entry.country) }}</template></strong><p>{{ entry.body }}</p>
              <div v-if="!entry.mine" class="chat-safety">
                <button type="button" class="chat-safety-link" :disabled="working" aria-label="Report this message" @click="openSafety('report', entry)">Report</button>
                <button v-if="thread.type === 'group'" type="button" class="chat-safety-link" :disabled="working" :aria-label="`Block ${entry.name}`" @click="openSafety('block', entry)">Block</button>
              </div>
            </div>
          </div>
          <form class="composer" @submit.prevent="send">
            <input v-model="message" type="text" maxlength="1000" placeholder="Write a message" aria-label="Message">
            <button class="primary" :disabled="working || !message.trim()">Send</button>
          </form>
        </template>
        <template v-else>
          <h1 ref="heading" tabindex="-1">Chats</h1>
          <p v-if="!groupChats.length && !requests.length">Join a club session or get a chat request accepted to start a conversation.</p>
          <section v-if="pendingRequests.length" class="chat-section">
            <h2>Chat requests</h2>
            <article v-for="chat in pendingRequests" :key="chat.id" class="list-item">
              <div><strong>{{ chat.otherName }}<template v-if="chat.otherCountry"> · {{ countryLabel(chat.otherCountry) }}</template></strong><p>{{ chat.planTitle }}</p></div>
              <div v-if="chat.incoming" class="actions">
                <button class="primary" :disabled="working" @click="decide(chat, 'accepted')">Accept</button>
                <button class="outline" :disabled="working" @click="decide(chat, 'declined')">Decline</button>
              </div>
              <span v-else>Pending</span>
            </article>
          </section>
          <section v-if="privateChats.length" class="chat-section">
            <h2>Personal chats</h2>
            <button v-for="chat in privateChats" :key="chat.id" class="thread-button" @click="openThread('private', chat.id, chat.otherName, chat.otherCountry)">{{ chat.otherName }} <span>{{ chat.activity }}</span></button>
          </section>
          <section v-if="groupChats.length" class="chat-section">
            <h2>Group chats</h2>
            <button v-for="plan in groupChats" :key="plan.id" class="thread-button" @click="openThread('group', plan.id, plan.title)">{{ plan.title }} <span>{{ plan.city }}</span></button>
          </section>
        </template>
      </section>

      <Modal v-if="safety && !identity" flush :label="safety.operation === 'report' ? 'Report to PaceMeet' : 'Block guest'" @close="closeSafety">
        <form class="draft" @submit.prevent="saveSafety">
          <template v-if="safety.operation === 'report'">
            <h2>{{ safety.entry ? 'Report message' : 'Report chat' }}</h2>
            <label class="select-field">Reason<select v-model="safety.reason" required>
              <option value="" disabled>Choose a reason</option>
              <option v-for="reason in paceMeetReportReasons" :key="reason">{{ reason }}</option>
            </select></label>
            <label>Details (optional)<textarea v-model="safety.details" maxlength="500" rows="3"></textarea></label>
          </template>
          <template v-else>
            <h2>Block {{ safety.target }}?</h2>
            <p>They’ll no longer be able to contact you on PaceMeet. You won’t see their plans or group messages.</p>
          </template>
          <p v-if="error" role="alert">{{ error }}</p>
          <div class="actions">
            <button class="primary" :disabled="working">{{ safety.operation === 'report' ? 'Send report' : 'Block guest' }}</button>
            <button type="button" class="outline" :disabled="working" @click="closeSafety">Cancel</button>
          </div>
        </form>
      </Modal>

      <Modal v-if="draft && !identity" flush :label="draft.mode === 'group' ? 'Run a club' : 'I’m up for it'" @close="closeDraft">
        <form class="draft" @submit.prevent="savePlan">
          <h2 id="draft-title">{{ draft.mode === 'group' ? 'Run a club' : 'I’m up for it' }}</h2>
          <label>City<input v-model="draft.city" maxlength="60" required></label>
          <label class="select-field">Country<CountrySelect v-model="draft.country" /></label>
          <label class="select-field">Activity<select v-model="draft.activity"><option v-for="kind in EVENT_KINDS" :key="kind">{{ kind }}</option></select></label>
          <template v-if="draft.mode === 'group'">
            <label>Title<input v-model="draft.title" maxlength="80" required></label>
            <label>Public meeting place<input v-model="draft.place" maxlength="120" required></label>
            <label>Start time<input v-model="draft.start" type="datetime-local" required></label>
          </template>
          <label v-else class="select-field">When<select v-model="draft.window"><option v-for="(label, value) in timeChoices" :key="value" :value="value">{{ label }}</option></select></label>
          <label>Details<textarea v-model="draft.note" maxlength="500" rows="3" placeholder="Pace, level or anything useful"></textarea></label>
          <p v-if="error" role="alert">{{ error }}</p>
          <div class="actions"><button class="primary" :disabled="working">{{ draft.mode === 'group' ? 'Publish club session' : 'Count me in' }}</button><button type="button" class="outline" :disabled="working" @click="closeDraft">Cancel</button></div>
        </form>
      </Modal>

      <Modal v-if="identity" flush label="Choose a display name" @close="cancelIdentity">
        <form class="draft" @submit.prevent="createGuest">
          <h2 id="identity-title">What should people call you?</h2>
          <label>Display name<input v-model="name" minlength="2" maxlength="32" autocomplete="nickname" required></label>
          <label class="select-field">Country shown in chat<CountrySelect v-model="guestCountry" /></label>
          <p v-if="error" role="alert">{{ error }}</p>
          <div class="actions"><button class="primary" :disabled="working">Continue</button><button type="button" class="outline" :disabled="working" @click="cancelIdentity">Back</button></div>
        </form>
      </Modal>
    </main>
  </div>
</template>

<style scoped src="../pace-meet/campaign.css"></style>
