const CACHE='pacemate-shell-v4';
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(['/offline.html','/app-icon.svg','/logo-mark.svg','/auto-theme.js'])));self.skipWaiting();});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('pacemate-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin===self.location.origin&&event.request.method==='GET'&&['/auto-theme.js','/logo-mark.svg','/app-icon.svg'].includes(url.pathname)){event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request)));return;}
  // Never cache authenticated HTML, API responses, private photos or wellness data.
  if(url.origin===self.location.origin&&event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')));
});
async function updateAppBadge(count){
  if(!Number.isSafeInteger(count)||count<0)return;
  try{
    if(count===0&&typeof self.navigator?.clearAppBadge==='function')await self.navigator.clearAppBadge();
    else if(typeof self.navigator?.setAppBadge==='function')await self.navigator.setAppBadge(count);
  }catch{}
}
self.addEventListener('push',event=>{
  let data;try{data=event.data.json()||{};}catch{data={};}
  event.waitUntil(Promise.all([updateAppBadge(data.unreadCount),self.registration.showNotification(data.title||'Pacemate',{body:data.body||'',icon:'/icon-192.png?v=leaf-1',badge:'/icon-192.png?v=leaf-1',tag:data.tag||'pacemate',data:{href:data.conversationId ? `/chat/${encodeURIComponent(data.conversationId)}` : data.href||'/app/notifications'}})]));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  let url;try{url=new URL(event.notification.data?.href||'/app/notifications',self.location.origin);}catch{return;}
  if(url.origin!==self.location.origin)return;
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
    for(const client of clients){if(new URL(client.url).origin===url.origin){
      // A ready app acknowledges navigation; older or booting tabs use a full navigation.
      const handled=await new Promise(resolve=>{
        const channel=new MessageChannel();
        const timer=setTimeout(()=>{channel.port1.close();resolve(false);},800);
        channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data===true);};
        try{client.postMessage({type:'pacemate:navigate',href:url.pathname+url.search+url.hash},[channel.port2]);}
        catch{clearTimeout(timer);channel.port1.close();resolve(false);}
      });
      if(!handled)await client.navigate(url.href);
      return client.focus();
    }}
    return self.clients.openWindow(url.href);
  }));
});
