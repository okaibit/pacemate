import { createApp } from "vue";
import App from "./App.vue";
import { router } from "./router.js";
import { initAuth } from "./auth.js";
import "./styles.css";
import { registerWorker } from "./pwa.js";
registerWorker().catch(() => {});

const boot=document.createElement('div');
boot.className='app-boot';boot.setAttribute('role','status');
const mark=document.createElement('img');mark.src='/logo-mark.svg';mark.alt='';mark.setAttribute('aria-hidden','true');mark.className='boot-mark';
const message=document.createElement('span');message.textContent='Getting you on track…';
const track=document.createElement('div');track.className='boot-track';track.setAttribute('aria-hidden','true');
boot.append(mark,message,track);document.body.append(boot);
let mounted = false;
function mountApp() {
  if (mounted) return;
  mounted = true;
  createApp(App).use(router).mount("#app");
  boot.remove();
}

const authReady = initAuth();
if (router.resolve(window.location.pathname).meta.campaign) mountApp();
authReady.finally(async () => {
  mountApp();
  await router.isReady();
  navigator.serviceWorker?.addEventListener('message', async event => {
    if(event.data?.type!=='pacemate:navigate')return;
    try {
      const target=new URL(event.data.href,window.location.origin);
      if(target.origin!==window.location.origin)throw new Error('Invalid destination');
      await router.push(target.pathname+target.search+target.hash);
      event.ports[0]?.postMessage(true);
    } catch { event.ports[0]?.postMessage(false); }
  });
});
