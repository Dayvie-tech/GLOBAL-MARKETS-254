const CACHE_NAME="gma-shell-v20";
const APP_SHELL=[
  "./",
  "./index.html",
  "./about.html",
  "./how-it-works.html",
  "./campaigns.html",
  "./faqs.html",
  "./contact.html",
  "./privacy.html",
  "./terms.html",
  "./styles.css?v=20270101-wallet-input-fix",
  "./app.js?v=20270101-workspace-switch-fix",
  "./wallet.js?v=20270101-referral-auto-payout-v2",
  "./config.js",
  "./manifest.webmanifest",
  "./icons/gma-icon.svg"
];
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET")return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  if(request.mode==="navigate"){
    event.respondWith(fetch(request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy));}
      return response;
    }).catch(async()=>await caches.match(request)||await caches.match("./index.html")));
    return;
  }
  event.respondWith(caches.match(request).then(cached=>{
    const network=fetch(request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(request,copy));}
      return response;
    }).catch(()=>cached);
    return cached||network;
  }));
});
