<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { api, formatEventTime } from "../api.js";
import { session } from "../auth.js";
import SiteFooter from "../components/SiteFooter.vue";
import { REGIONS, regionOf } from "../options.js";
import { defaultSessionCity, isExampleSession, sessionDetails } from "../session-list.js";
import { FAQ, SESSIONS_FAQ } from "../seo.js";

const stats=ref(null);
const fmt=n=>Number(n||0).toLocaleString();
const threshold = Number(import.meta.env.VITE_PUBLIC_STATS_THRESHOLD?.trim() || 100);
const statsThreshold = Number.isFinite(threshold) && threshold >= 0 ? threshold : 100;
const cityDetails = ref([]);
const topCities = computed(() => [...cityDetails.value]
  .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city))
  .slice(0, 8).map(item => item.city));
const events = ref([]);
const loadingSessions = ref(true);
const cities = ref([]);
const city = ref("");
const region = ref("");
const appHome = computed(() => (session.profile ? "/app/discover" : "/onboarding"));
const primaryTo = computed(() => (session.user ? appHome.value : "/signup"));

const people = [
  { img: "p1", name: "Julia", sport: "Running", routine: "Early riser", city: "Lisbon", shared: "Running" },
  { img: "p2", name: "Lucas", sport: "Surfing", routine: "Dawn patrol", city: "Bali" },
  { img: "p3", name: "Marina", sport: "Yoga", routine: "Morning flow", city: "Barcelona", shared: "Yoga" },
  { img: "p4", name: "Gabriel", sport: "Climbing", routine: "After work", city: "Medellín" },
  { img: "p5", name: "Clara", sport: "Cycling", routine: "Weekend warrior", city: "Berlin", shared: "Cycling" },
  { img: "p6", name: "Tomas", sport: "Padel", routine: "Lunchtime", city: "Mexico City" },
];

const sports=["Running","Cycling","Climbing","Surfing","Yoga","Padel","CrossFit","Swimming","Hiking","Tennis","Triathlon","Bouldering"];
const landingFaq = computed(() => FAQ.filter((f,i)=>[0,1,2,6].includes(i) || f === SESSIONS_FAQ));

const regions = computed(() => [...Object.keys(REGIONS), "Other"].filter((r) => cities.value.some((c) => regionOf(c) === r)));
const regionCities = computed(() => cities.value.filter((c) => !region.value || regionOf(c) === region.value));
const shown = computed(() => events.value.slice(0, 6));

let requestId = 0;
async function loadSessions() {
  const id = ++requestId;
  loadingSessions.value = true;
  const params = new URLSearchParams({ city: city.value, region: region.value, limit: "6" });
  try {
    const result = await api("/api/events?" + params);
    if (id === requestId) events.value = result.events;
  } catch {
    if (id === requestId) events.value = [];
  } finally {
    if (id === requestId) loadingSessions.value = false;
  }
}

watch([city, region], loadSessions);
onMounted(async () => {
  api("/api/stats").then(value => stats.value = value).catch(() => {});
  try {
    const r = await api("/api/events?limit=6");
    cities.value = r.cities;
    cityDetails.value = r.cityDetails ?? [];
    const initialCity = defaultSessionCity(r.cities, cityDetails.value);
    if (initialCity) city.value = initialCity;
    else {
      events.value = r.events;
      loadingSessions.value = false;
    }
  } catch {
    loadingSessions.value = false;
  }
});
</script>

<template>
  <div class="land">
    <nav class="top" aria-label="Main"><div class="wrap wide bar">
      <RouterLink class="logo" to="/"><span class="mark" aria-hidden="true"></span>Pacemate</RouterLink>
      <div class="links"><a href="#profiles">Discover</a><a href="#how">How it works</a><a href="#sessions">Sessions</a></div>
      <RouterLink class="nav-login" :to="session.user ? appHome : '/login'">{{ session.user ? 'Open Pacemate' : 'Log in' }} <span aria-hidden="true">↗</span></RouterLink>
    </div></nav>

    <header class="hero">
      <img class="hero-image" src="/images/hero.jpg" alt="Two people enjoying a run together by the sea" width="900" height="1612" fetchpriority="high">
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="wrap wide hero-content">
        <div class="hero-copy"><p class="audience">Sport brings people together</p>
          <h1>Find someone who shares your <em>pace</em></h1>
          <p class="hero-line">Meet through sport, friendship, or a spark. Start with what you love doing.</p>
          <RouterLink class="btn coral join-button" :to="primaryTo">{{ session.user ? 'Discover people' : 'Join free' }} <span aria-hidden="true">↗</span></RouterLink>
          <p class="hero-note">Free to join. 18+.</p>
          <p v-if="!session.user" class="member-link">Already a member? <RouterLink to="/login">Log in</RouterLink></p>
        </div>
      </div>
      <a href="#profiles" class="explore" aria-label="Explore Pacemate"><span aria-hidden="true">↓</span> A little more in common</a>
    </header>

    <div v-if="cities.length || stats" class="community-strip">
      <dl class="wrap wide community-numbers">
        <div><dt>Cities with sessions</dt><dd>{{ fmt(cities.length) }}</dd></div>
        <div><dt>Sessions</dt><dd>{{ fmt(stats?.events ?? cityDetails.reduce((total, item) => total + item.count, 0)) }}</dd></div>
        <div v-if="stats?.members >= statsThreshold"><dt>Members</dt><dd>{{ fmt(stats.members) }}</dd></div>
        <div v-if="stats?.matches >= statsThreshold"><dt>Matches</dt><dd>{{ fmt(stats.matches) }}</dd></div>
      </dl>
      <div v-if="topCities.length" class="wrap wide community-cities">
        <span v-for="name in topCities" :key="name">{{ name }}</span>
        <span v-if="cities.length > 8">+{{ cities.length - 8 }} more</span>
      </div>
    </div>
    <div class="sports-ticker" aria-hidden="true"><div class="sports-track"><div v-for="copy in 2" :key="copy" class="sports-group"><span v-for="sport in sports" :key="sport">{{ sport }}<i>✦</i></span></div></div></div>
    <section id="profiles" class="profiles-section">
      <div class="wrap wide"><div class="section-head"><h2>Your kind<br>of <em>chemistry.</em></h2><p>Same sport. Similar rhythm.<br>A whole new person to discover.</p></div>
        <div class="profile-rail">
          <figure v-for="p in people" :key="p.img" class="person-card"><img :src="'/images/'+p.img+'.jpg'" alt="" loading="lazy" width="640" height="794"><span v-if="p.shared" class="shared-sport">↗ {{ p.shared }}</span><figcaption><h3>{{ p.name }} <span>{{ p.city }}</span></h3><div class="sport-pills"><span>{{ p.sport }}</span><span>{{ p.routine }}</span></div></figcaption></figure>
        </div>
        <div class="profile-footer"><small>Illustrative profiles</small><RouterLink :to="primaryTo">Find your people <span aria-hidden="true">↗</span></RouterLink></div>
      </div>
    </section>

    <section id="how" class="connection-section"><div class="wrap wide connection-grid">
      <div class="connection-copy"><span class="step-index">01 / The connection</span><h2>One like.<br>A lot in <em>common.</em></h2><p>When the feeling’s mutual, the conversation opens.</p><RouterLink class="text-link" :to="primaryTo">See who you click with <span aria-hidden="true">↗</span></RouterLink></div>
      <div class="conversation-demo" aria-label="Illustrative match and chat preview"><div class="demo-pair"><img src="/images/p1.jpg" alt="" loading="lazy"><span aria-hidden="true">♥</span><img src="/images/p4.jpg" alt="" loading="lazy"></div><p class="match-title">Found your pace.</p><div class="common-tags"><span>Running</span><span>Early risers</span></div><div class="chat-example"><div class="chat-incoming">Sunrise run, then coffee? <span>07:12</span></div><div class="chat-outgoing">You had me at coffee ☕ <span>07:13</span></div><div class="chat-incoming">Saturday? I know a good route.<span>07:13</span></div></div><small class="demo-caption">Example conversation</small></div>
    </div></section>

    <section id="events" class="meet-section"><div class="wrap wide"><div class="meet-story"><div class="meet-image"><img src="/images/date.jpg" alt="Two people sharing coffee after a workout" loading="lazy" width="1400" height="781"></div><div class="meet-copy"><span class="step-index">02 / The first plan</span><h2>Less “hey.”<br>More <em>“let’s go.”</em></h2><p>A run, a ride, a coffee after.<br>Or meet at a group session first.</p><a class="text-link" href="#sessions">Find a session <span aria-hidden="true">↓</span></a></div></div>
      <div id="sessions" class="sessions"><div class="sessions-heading"><h3>Sessions</h3><RouterLink to="/sessions">All sessions <span aria-hidden="true">↗</span></RouterLink></div>
        <div v-if="cities.length" class="session-filters"><select v-model="region" @change="city=''" aria-label="Filter sessions by region"><option value="">Worldwide</option><option v-for="r in regions" :key="r" :value="r">{{ r }}</option></select><select v-model="city" aria-label="Filter sessions by city"><option value="">{{ region ? "All cities" : "Worldwide" }}</option><option v-for="c in regionCities" :key="c" :value="c">{{ c }}</option></select></div>
        <div v-if="!loadingSessions && shown.length" class="event-grid"><RouterLink v-for="e in shown" :key="e.id" :to="{ path: '/sessions', query: { event: e.id } }" class="event-card"><time :datetime="e.startsAt">{{ formatEventTime(e.startsAt,e.timezone).day }} <span>{{ formatEventTime(e.startsAt,e.timezone).time }}</span></time><h4>{{ e.title }}</h4><p v-if="e.city || e.kind">{{ [e.city, e.kind].filter(Boolean).join(" · ") }}</p><p v-if="isExampleSession(e)" class="tag">Example</p><p v-else-if="sessionDetails(e)">{{ sessionDetails(e) }}</p><span class="event-arrow" aria-hidden="true">↗</span></RouterLink></div>
        <div v-else-if="!loadingSessions" class="session-empty"><span class="session-symbol" aria-hidden="true">↗</span><p>{{ city || region ? 'No sessions here yet.' : 'Your city. Your sport. Your first session.' }}</p><RouterLink :to="session.user ? '/app/events' : '/signup'">Bring people together</RouterLink></div>
      </div>
    </div></section>

    <section class="daily-strip"><div class="wrap wide daily-inner"><div><span class="daily-dot" aria-hidden="true"></span><h3>Your own pace matters, too.</h3><p>Check in. Log a workout. Cheer each other on.</p></div><RouterLink :to="session.user ? '/app/today' : '/signup'">A little every day <span aria-hidden="true">↗</span></RouterLink></div></section>

    <section id="faq" class="wrap wide faq"><div><h2>A few<br>good questions.</h2><RouterLink class="text-link" to="/help">All questions ↗</RouterLink></div><div class="qa"><details v-for="f in landingFaq" :key="f.q"><summary>{{ f.q }}<span aria-hidden="true">+</span></summary><p>{{ f.a }}</p></details></div></section>

    <section class="closing"><div class="wrap wide closing-inner"><h2>Good things start<br>in <em>motion.</em></h2><RouterLink class="btn coral join-button" :to="primaryTo">{{ session.user ? 'Discover people' : 'Join free' }} <span aria-hidden="true">↗</span></RouterLink><p>Training partners, friends, and dates, brought together by sport.</p></div></section>
  </div>
  <SiteFooter />
</template>
<style scoped>
.land{overflow-x:clip;background:var(--bg)}.wide{max-width:1280px;padding-left:40px;padding-right:40px}.top{position:absolute;inset:0 0 auto;z-index:10;color:#fff}.bar{height:100px;display:flex;align-items:center;justify-content:space-between;gap:24px}.logo{display:flex;align-items:center;gap:10px;font:800 28px var(--display);letter-spacing:-1px;text-decoration:none}.mark{height:27px;width:27px;background:linear-gradient(135deg,#e4eccb 55%,#e3815e 55%);border-radius:50% 50% 50% 7px;transform:rotate(-20deg)}.links{display:flex;gap:32px}.links a,.nav-login{text-decoration:none;font-size:14px;font-weight:600}.links a{color:#ffffffe6}.links a:hover{color:#f5ad8e}.nav-login{border:1px solid #ffffff65;border-radius:999px;padding:11px 20px;white-space:nowrap}.nav-login span{margin-left:18px}.hero{position:relative;isolation:isolate;background:#163b2d;min-height:750px;min-height:max(750px,100svh);display:flex;align-items:center;color:#fff}.hero-image{position:absolute;inset:0 0 0 auto;width:71%;height:100%;object-fit:cover;object-position:50% 40%;z-index:-3}.hero-shade{position:absolute;inset:0;background:linear-gradient(90deg,#102c23 0%,#102c23f2 23%,#102c2390 43%,#102c2310 68%),linear-gradient(0deg,#0c241b90,transparent 32%);z-index:-2}.hero-content{width:100%;padding-top:145px;padding-bottom:110px}.hero-copy{max-width:560px}.audience{font-size:12px;letter-spacing:.1em;font-weight:600;text-transform:uppercase;margin:0 0 26px;color:#dbe4cf}.hero h1{font-size:clamp(64px,6.6vw,94px);letter-spacing:-.055em;line-height:.99;font-weight:700;margin:0}.hero h1 em{color:#f1a27e;font-style:normal}.hero-line{font-size:17px;color:#ffffffe0;margin:26px 0 30px;max-width:30ch}.join-button{font-size:16px;padding:16px 27px;border:0;min-width:236px;justify-content:space-between;background:#ee8b63;color:#17382b}.join-button:hover{background:#f3a080}.hero-note{font-size:11px;color:#d9e1d7;margin:14px 0}.member-link{font-size:12px;color:#d9e1d7;margin:18px 0 0}.member-link a{color:#fff;font-weight:700;text-underline-offset:4px}.explore{position:absolute;bottom:30px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;text-decoration:none;font-size:11px;letter-spacing:.025em;white-space:nowrap;color:#ffffffd6}.explore span{font-size:22px}section[id],#sessions{scroll-margin-top:35px}h2{font:600 clamp(38px,4.6vw,64px)/1.04 var(--display);letter-spacing:-.045em}h2 em{font-family:Georgia,serif;font-weight:400;color:var(--green)}.profiles-section{padding:96px 0 70px}.section-head{display:flex;justify-content:space-between;gap:25px;align-items:end;margin-bottom:38px}.section-head p{font-size:16px;line-height:1.75;color:var(--mute);margin:0 0 4px;max-width:28ch}.profile-rail{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:15px;align-items:center}.person-card{position:relative;isolation:isolate;aspect-ratio:3/5;margin:0;border-radius:18px;overflow:hidden;background:var(--soft)}.person-card:nth-child(even){transform:translateY(24px)}.person-card img{width:100%;height:100%;object-fit:cover;object-position:center top;display:block;transition:transform .3s}.person-card:hover img{transform:scale(1.04)}.person-card:after{content:'';position:absolute;inset:35% 0 0;background:linear-gradient(transparent,#0b251ccc);z-index:0;pointer-events:none}.shared-sport{position:absolute;top:10px;left:10px;font-size:9px;padding:5px 8px;background:#e4eccb;color:#244a35;border-radius:999px;z-index:1;font-weight:700}.person-card figcaption{position:absolute;bottom:16px;left:13px;right:10px;z-index:1;color:#fff}.person-card h3{font-size:20px;letter-spacing:-.035em}.person-card h3 span{display:block;font:400 10px var(--body);margin-top:4px;letter-spacing:0;color:#ffffffe0}.sport-pills{display:flex;flex-wrap:wrap;gap:4px;margin-top:9px}.sport-pills span{font-size:8px;padding:4px 7px;background:#ffffff20;border:1px solid #ffffff30;border-radius:999px}.profile-footer{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:48px}.profile-footer small{font-size:11px;color:var(--mute)}.profile-footer a,.text-link{font-size:14px;font-weight:700;text-decoration:none;display:inline-flex;gap:18px;align-items:center}.profile-footer a:hover,.text-link:hover{text-decoration:underline;text-underline-offset:5px}.connection-section{padding:90px 0;background:var(--soft)}.connection-grid{display:grid;grid-template-columns:1fr 1fr;gap:90px;align-items:center}.step-index{font-size:10px;color:var(--mute);letter-spacing:.1em;text-transform:uppercase;display:block;margin-bottom:25px}.connection-copy>p,.meet-copy>p{font-size:16px;line-height:1.8;color:var(--mute);max-width:30ch;margin:24px 0 28px}.conversation-demo{background:var(--card);padding:35px;border-radius:30px;max-width:440px;width:100%;justify-self:center;box-shadow:0 20px 60px #173c2510;transform:rotate(2deg)}.demo-pair{display:flex;align-items:center;justify-content:center;gap:16px}.demo-pair img{height:76px;width:76px;border-radius:50%;object-fit:cover}.demo-pair>span{color:var(--coral);font-size:21px}.match-title{text-align:center;font:600 30px var(--display);letter-spacing:-1px;margin:20px 0 12px}.common-tags{display:flex;gap:6px;justify-content:center}.common-tags span{font-size:10px;padding:5px 10px;border-radius:999px;background:var(--soft);color:var(--green)}.chat-example{display:flex;flex-direction:column;gap:14px;margin-top:30px}.chat-example>div{max-width:87%;font-size:13px;padding:13px 15px;line-height:1.5}.chat-example span{display:block;text-align:right;font-size:9px;margin-top:6px;opacity:.65}.chat-incoming{background:var(--bg);border-radius:16px 16px 16px 3px;align-self:flex-start}.chat-outgoing{background:#244f3b;color:#fff;border-radius:16px 16px 3px 16px;align-self:flex-end}.demo-caption{display:block;text-align:center;color:var(--mute);font-size:9px;margin-top:22px}.meet-section{padding:100px 0 75px}.meet-story{display:grid;grid-template-columns:1.12fr 1fr;gap:75px;align-items:center}.meet-image{height:470px;border-radius:26px;overflow:hidden}.meet-image img{height:100%;width:100%;object-fit:cover;object-position:52% center}.sessions{margin-top:64px}.sessions-heading{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:22px}.sessions-heading h3{font-size:26px;letter-spacing:-.035em}.sessions-heading>a{font-size:13px;text-decoration:none;font-weight:700}.sessions-heading>a span{margin-left:14px}.session-filters{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px}.session-filters select{width:auto;font-size:12px;padding:8px 12px}.event-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.event-card{position:relative;padding:24px;border:1px solid var(--line);border-radius:18px;text-decoration:none;background:var(--card)}.event-card time{font-size:11px;color:var(--green);font-weight:700}.event-card time span{font-weight:400;margin-left:8px}.event-card h4{font:600 21px var(--display);margin:18px 0 9px}.event-card p{font-size:12px;color:var(--mute);margin:0;padding-right:20px}.event-arrow{position:absolute;bottom:21px;right:24px}.session-empty{display:flex;align-items:center;gap:20px;padding:25px;border:1px solid var(--line);border-radius:18px}.session-symbol{height:48px;width:48px;display:grid;place-items:center;border-radius:50%;background:var(--soft);font-size:24px;flex:none}.session-empty p{font-size:15px;margin:0;flex:1}.session-empty a{font-size:12px;font-weight:700;text-underline-offset:4px}.daily-strip{background:var(--soft);padding:32px 0}.daily-inner{display:flex;justify-content:space-between;gap:24px;align-items:center}.daily-inner>div{position:relative;padding-left:30px}.daily-dot{position:absolute;left:0;top:7px;width:10px;height:10px;border-radius:50%;background:var(--green)}.daily-inner h3{font-size:19px}.daily-inner p{font-size:13px;color:var(--mute);margin:7px 0 0}.daily-inner>a{font-size:12px;white-space:nowrap;font-weight:700;text-decoration:none}.daily-inner>a span{margin-left:14px}.faq{padding-top:90px;padding-bottom:90px;display:grid;grid-template-columns:1fr 1.1fr;gap:75px}.faq h2{font-size:42px}.faq .text-link{margin-top:25px;font-size:12px}.qa details{border-bottom:1px solid var(--line);padding:19px 0}.qa details:first-child{padding-top:0}.qa summary{display:flex;justify-content:space-between;gap:15px;list-style:none;font-size:14px;font-weight:600;cursor:pointer}.qa summary::-webkit-details-marker{display:none}.qa summary>span{color:var(--green);font-size:18px}.qa details[open] summary>span{transform:rotate(45deg)}.qa details p{font-size:13px;line-height:1.8;color:var(--mute);margin:16px 0 0}.closing{background:#193d2e;color:#fff;padding:70px 0}.closing-inner{text-align:center}.closing h2{font-size:clamp(40px,5vw,66px)}.closing h2 em{color:#efa17c}.closing .join-button{margin-top:30px}.closing p{font-size:12px;color:#d7e1d5;margin-top:20px}
@media(min-width:1500px){.hero-content{padding-top:170px;padding-bottom:140px}.hero-image{object-position:50% 38%}}
@media(max-width:1050px){.wide{padding-left:28px;padding-right:28px}.hero h1{font-size:72px}.hero-image{width:80%;object-position:48% 40%}.hero-shade{background:linear-gradient(90deg,#102c23f5,#102c23bb 32%,#102c2320 75%),linear-gradient(0deg,#102c2380,transparent 40%)}.profile-rail{grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.person-card{aspect-ratio:3/4;width:100%;max-width:297px;justify-self:center}.person-card:nth-child(even){transform:none}.person-card h3{font-size:24px}.person-card h3 span{font-size:12px}.sport-pills span{font-size:10px}.shared-sport{font-size:10px}.connection-grid,.meet-story{gap:40px}.conversation-demo{padding:25px}.meet-image{height:410px}.event-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.connection-section{padding:70px 0}.faq{gap:40px}}
@media(max-width:700px){.wide{padding-left:22px;padding-right:22px}.bar{height:78px}.logo{font-size:24px}.mark{height:23px;width:23px}.links{display:none}.nav-login{padding:9px 15px;font-size:12px}.nav-login span{margin-left:10px}.hero{min-height:800px;min-height:max(800px,100svh);align-items:flex-end}.hero-image{width:100%;height:100%;object-position:53% 25%;opacity:.92}.hero-shade{background:linear-gradient(0deg,#102c23 0%,#102c23f5 22%,#102c2390 48%,#102c2310 72%),linear-gradient(180deg,#102c2360,transparent 22%)}.hero-content{padding-top:320px;padding-bottom:76px}.audience{font-size:10px;letter-spacing:.07em;margin-bottom:18px}.hero h1{font-size:clamp(51px,11.8vw,76px);line-height:1;max-width:8ch}.hero-line{font-size:14px;margin:20px 0 24px}.hero .join-button{width:100%;max-width:340px}.hero-note{font-size:10px;margin-top:12px}.member-link{font-size:11px;margin-top:14px}.explore{font-size:9px;bottom:19px}.hero-content .hero-copy{max-width:none}.profiles-section{padding:55px 0}.section-head{display:block;margin-bottom:28px}.section-head h2{font-size:44px}.section-head>p{font-size:14px;margin-top:20px}.profile-rail{display:flex;gap:13px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:14px}.person-card{flex:0 0 72%;max-width:297px;scroll-snap-align:start;border-radius:22px}.person-card:nth-child(even){transform:none}.person-card h3{font-size:28px}.person-card figcaption{left:18px;bottom:22px}.profile-footer{margin-top:18px;align-items:center}.profile-footer a{font-size:12px}.profile-footer small{font-size:9px}.connection-grid,.meet-story{grid-template-columns:1fr;gap:32px}.connection-section{padding:55px 0}.connection-copy h2,.meet-copy h2{font-size:44px}.connection-copy>p,.meet-copy>p{font-size:14px;margin:20px 0}.step-index{font-size:9px;margin-bottom:20px}.text-link{font-size:12px}.conversation-demo{max-width:390px;transform:none;padding:26px}.meet-section{padding:55px 0}.meet-image{height:310px}.meet-copy{padding-top:5px}.sessions{margin-top:42px}.sessions-heading h3{font-size:24px}.session-empty{flex-wrap:wrap;padding:20px;gap:15px}.session-empty p{font-size:14px;flex-basis:calc(100% - 70px)}.session-empty a{margin-left:63px}.event-grid{grid-template-columns:1fr}.daily-inner{align-items:flex-start;flex-direction:column;gap:20px}.daily-inner>a{margin-left:30px}.daily-inner h3{font-size:18px}.daily-inner p{font-size:12px;line-height:1.7}.faq{padding-top:55px;padding-bottom:55px;grid-template-columns:1fr;gap:34px}.faq h2{font-size:36px}.qa summary{font-size:13px}.closing{padding:55px 0}.closing h2{font-size:42px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style>
<style scoped>.community-strip{border-bottom:1px solid var(--line);padding:30px 0;background:var(--soft)}.community-numbers{display:flex;justify-content:center;gap:clamp(35px,7vw,100px);margin:0 auto;flex-wrap:wrap}.community-numbers>div{display:flex;flex-direction:column-reverse;gap:5px;text-align:center}.community-numbers dt{font-size:11px;color:var(--mute)}.community-numbers dd{font:600 34px var(--display);letter-spacing:-1px;margin:0;color:var(--ink)}.community-cities{display:flex;justify-content:center;gap:9px 22px;flex-wrap:wrap;margin-top:22px;font-size:11px;color:var(--mute)}.community-cities span{border:1px solid var(--line);border-radius:999px;padding:5px 10px}.sports-ticker{overflow:hidden;background:#193d2e;color:#f3f4e9;padding:18px 0}.sports-track{display:flex;width:max-content;animation:sports-roll 42s linear infinite}.sports-group{display:flex;flex:none;align-items:center}.sports-group>span{display:flex;align-items:center;gap:34px;padding-right:34px;white-space:nowrap;font:600 20px var(--display);letter-spacing:-.02em}.sports-group i{font-style:normal;font-size:14px;color:#ee8b63}.sports-ticker:hover .sports-track{animation-play-state:paused}@keyframes sports-roll{to{transform:translateX(-50%)}}@media(prefers-reduced-motion:reduce){.sports-track{animation:none}}@media(max-width:700px){.community-strip{padding:24px 0}.community-numbers{gap:24px 36px}.community-numbers dd{font-size:29px}.community-cities{gap:8px 14px;font-size:10px}.sports-ticker{padding:14px 0}.sports-group>span{font-size:17px;gap:25px;padding-right:25px}}</style>
