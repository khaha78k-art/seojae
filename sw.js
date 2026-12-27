// 폰용 서재: 화면 파일을 기기에 보관해 인터넷 없이도 바로 열리게 한다. 기록은 여기서 다루지 않는다(store.js).
const CACHE = 'seojae-50a0ed0b2b', FILES = ['./', 'app.js', 'store.js', 'manifest.webmanifest', 'icon192.png', 'icon512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k === 'fonts' || (k.startsWith('seojae-') && k !== CACHE)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), here = new URL('./', self.registration.scope);
  if (e.request.method === 'POST' && u.pathname === here.pathname + 'share') return e.respondWith(shared(e.request, here));
  if (e.request.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(caches.open('fonts2').then(async c => { const k = await c.match(e.request, { ignoreVary: true }); if (k) return k; const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; }));
  if (u.origin !== here.origin || !u.pathname.startsWith(here.pathname)) return;
  e.respondWith(caches.open(CACHE).then(async c => (await c.match(e.request.mode === 'navigate' ? here.href : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
// 갤럭시 공유 메뉴에서 온 글과 파일을 잠깐 맡아 두었다가 화면에 넘긴다
async function shared(req, here) {
  try {
    const f = await req.formData(), files = f.getAll('files').filter(x => x && x.size), c = await caches.open('shared');
    await Promise.all(files.map((x, i) => c.put('file' + i, new Response(x))));
    await c.put('meta', new Response(JSON.stringify({ text: f.get('text') || f.get('title') || '', url: f.get('url') || '', files: files.map(x => ({ name: x.name, type: x.type })) })));
  } catch (e) {}
  return Response.redirect(here.href + '?shared=1', 303);
}
