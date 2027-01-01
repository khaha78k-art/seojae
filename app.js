// 공유/복사된 글에서 구절·책 제목·저자를 가려낸다. (앱, 확장, 구글 서버가 함께 쓴다)
function cleanAuthor(s) {
  s = String(s || '').replace(/중에서\s*$/, '').replace(/^[\s\-–—,|·/(]+|[\s)\-–—|,]+$/g, '');
  s = s.split(/\s+(?:지음|저자|저|글)(?=[\s,)/|]|$)/)[0];
  return s.replace(/[\s,|)]+$/, '').slice(0, 60);
}
function parseShared(raw) {
  var t = String(raw || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim();
  var out = { text: t, title: '', author: '', url: '' };
  var m = t.match(/\s+(https?:\/\/\S+)\s*$/);
  if (m) { out.url = m[1]; t = t.slice(0, m.index).trim(); }
  // "…" - 알라딘 eBook <책> (저자 지음) 중에서
  m = t.match(/\s*[-–—]?\s*알라딘\s*(?:eBook|이북|전자책)?\s*[<〈《](.+?)[>〉》]\s*(?:\(([^)]*)\))?\s*중에서\s*$/i);
  if (m && m.index > 0) {
    out.title = m[1].trim(); out.author = cleanAuthor(m[2]); t = t.slice(0, m.index);
  } else {
    var lines = t.split('\n');
    for (var n = 0; n < 4 && lines.length > 1; n++) {
      var L = lines[lines.length - 1].trim();
      if (!L) { lines.pop(); n--; continue; }
      var promo = /밀리의\s?서재|리디북스|RIDI|교보\s?eBook|예스24/i.test(L) && L.length < 90;
      var body = promo ? L.replace(/[\s\-–—|,·([]*(?:from\s+)?(?:밀리의\s?서재|리디북스|RIDI|교보\s?eBook|예스24)[^\n]*$/i, '').trim() : L;
      if (promo && !body) { lines.pop(); continue; }
      var dash = /^[-–—―]\s*/.test(body), em = /^[–—―]/.test(body);
      var c = body.replace(/^[-–—―]\s*/, '');
      var b = c.match(/^[<〈《『「\[](.+?)[>〉》』」\]]\s*(.*)$/);
      if (b && L.length < 120 && !/[.?!…]$/.test(c)) {
        out.title = b[1].trim(); out.author = cleanAuthor(b[2]); lines.pop(); break;
      }
      if ((dash || promo) && c.length < 90 && !/[.?!…"”]$/.test(c)) {
        var p = c.split(/\s*[,|]\s*|\s+[-–—·]\s+/);
        if (p.length > 1 || em || promo) {
          out.title = p[0].trim(); out.author = cleanAuthor(p[1]); lines.pop(); break;
        }
      }
      break;
    }
    t = lines.join('\n');
  }
  t = t.trim();
  m = t.match(/^["“]([^"“”]+)["”]$/);
  if (m) t = m[1].trim();
  out.text = t;
  return out;
}
// 책 사이트의 창 제목에서 책 이름만 꺼낸다. 책 사이트가 아니면 빈 값.
function bookFromPage(title, url, meta) {
  var host = ''; try { host = new URL(url).hostname; } catch (e) {}
  var t = String(title || ''), a = (meta && meta.author) || '';
  if (/risu/i.test(host + t)) return { title: 'RisuAI', author: '' };
  if (!/aladin\.co\.kr|millie\.co\.kr|kyobobook\.co\.kr|yes24\.com|ridibooks\.com/.test(host)) return { title: '', author: '' };
  t = ((meta && meta.title) || t).replace(/^\s*알라딘\s*[:\-]\s*/, '').replace(/^\s*(\[[^\]]*\]\s*)+/, '');
  var parts = t.split(/\s+[|\-–]\s+|\s*\|\s*/).filter(function (x) {
    return x && !/^(알라딘|밀리의\s?서재|교보문고|예스24|YES24|리디|리디북스|RIDI|전자책|eBook)/i.test(x.trim());
  });
  return { title: (parts[0] || '').trim().slice(0, 120), author: cleanAuthor(a || parts[1]) };
}

// 카드 배경. 사진 파일 없이 그때그때 그려서 용량이 없고, seed를 바꾸면 다른 풍경이 된다.
function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const lin = (g, x0, y0, x1, y1, ...stops) => { const r = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((c, i) => r.addColorStop(i / (stops.length - 1), c)); return r; };
const glow = (g, x, y, r, c, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(.4, `rgba(${c},${a * .35})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
// 도형을 그리지 않고 픽셀마다 빛과 구름을 계산한다. 작은 크기로 칠한 뒤 부드럽게 키운다. (사파리에 없는 canvas filter는 쓰지 않는다)
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
function ramp(...stops) { // [위치, 색]… 을 경계가 보이지 않게 이어 준다
  let t = Array.from({ length: 257 }, (_, i) => { const x = i / 256; let j = 1; while (j < stops.length - 1 && stops[j][0] < x) j++; const [a, c] = stops[j - 1], [b, d] = stops[j]; return mix(hex(c), hex(d), Math.min(1, Math.max(0, (x - a) / (b - a)))); });
  for (let n = 0; n < 3; n++) t = t.map((_, i) => { const s = [0, 0, 0]; let c = 0; for (let j = Math.max(0, i - 9); j <= Math.min(256, i + 9); j++, c++) for (let q = 0; q < 3; q++) s[q] += t[j][q]; return s.map(v => v / c); });
  return x => t[Math.round(Math.min(1, Math.max(0, x)) * 256)];
}
function clouds(r) { // 구름·물결 무늬(그라디언트 노이즈). 값은 대략 -1~1
  const p = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; const a = r() * 6.2832; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0, t = p[i]; p[i] = p[j]; p[j] = t; } for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const n = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, i = X & 255, j = Y & 255, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
    const A = p[p[i] + j], B = p[p[i + 1] + j], C = p[p[i] + j + 1], D = p[p[i + 1] + j + 1], q = gx[A] * a + gy[A] * b, s = gx[B] * (a - 1) + gy[B] * b, t = gx[C] * a + gy[C] * (b - 1), z = gx[D] * (a - 1) + gy[D] * (b - 1);
    return (q + (s - q) * u) * (1 - v) + (t + (z - t) * u) * v; };
  return (x, y, o) => { let s = 0, k = .75; for (let i = 0; i < o; i++) { s += n(x, y) * k; k *= .52; const t = x * 1.6 - y * 1.2 + 7.3; y = x * 1.2 + y * 1.6 + 3.1; x = t; } return s * 1.5; };
}
function shade(g, w, h, r, area, f) { // f(가로 0~1, 세로 0~1, 비율이 맞는 x, y) → 색
  const k = Math.min(1, Math.sqrt(area / (w * h))), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k)), m = Math.sqrt(W * H), c = document.createElement('canvas'); c.width = W; c.height = H;
  const q = c.getContext('2d'), d = q.createImageData(W, H), a = d.data;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const s = f((x + .5) / W, (y + .5) / H, x / m, y / m), j = r() * 1.6 - .8; a[i] = s[0] + j; a[i + 1] = s[1] + j; a[i + 2] = s[2] + j; a[i + 3] = 255; }
  q.putImageData(d, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return c;
}
function stars(g, w, h, r, n, dens) {
  const m = Math.sqrt(w * h), T = ['255,255,255', '214,226,255', '255,236,214'];
  for (let i = 0; i < n; i++) { const u = r(), v = r(), b = r() ** 5, c = T[r() * 3 | 0], k = r(), q = dens(u, v, u * w / m, v * h / m); if (k > q) continue;
    const s = Math.max(.35, m * (.00042 + b * .0011)); g.fillStyle = `rgba(${c},${(.22 + b * .75) * Math.min(1, q * 1.6)})`; g.beginPath(); g.arc(u * w, v * h, s, 0, 7); g.fill(); if (b > .7) glow(g, u * w, v * h, s * 4.5, c, .22 * b); }
}
function blend(g, w, h, r, pal) { // 색 네댓 가지가 번지는 그라데이션
  const c = pal[r() * pal.length | 0].map(hex), at = c.map((_, i) => [(i % 2 ? .85 : .12) + (r() - .5) * .5, i / (c.length - 1) + (r() - .5) * .16]), n = clouds(r);
  shade(g, w, h, r, 6e4, (u, v, x, y) => { const a = u + n(x * .8, y * .8, 2) * .16, b = v + n(x * .8 + 9, y * .8, 2) * .16, s = [0, 0, 0]; let t = 0; for (let i = 0; i < c.length; i++) { const k = Math.exp(-((a - at[i][0]) ** 2 * 1.6 + (b - at[i][1]) ** 2 * 5.5)); t += k; for (let j = 0; j < 3; j++) s[j] += c[i][j] * k; } return s.map(z => z / t); });
}
function water(g, w, h, r, o) { // 수평선과 하늘이 비치는 잔잔한 물
  const sky = ramp(...o.sky), n = clouds(r), sx = .15 + r() * .7, cl = hex(o.cloud), land = hex(o.land), deep = hex(o.deep), H = o.hor;
  const air = (u, t, x, y) => { let c = sky(t + .13 * t * (Math.exp(-(((u - sx) / .45) ** 2)) - .45)); c = mix(c, cl, ss(.08, .62, n(x * 1.1, y * 8, 5)) * ss(.5, .8, t) * .6); const f = 1 + n(x * .9 + 5, y * 2.6, 4) * .09; return [c[0] * f, c[1] * f, c[2] * f]; };
  shade(g, w, h, r, 3.4e5, (u, v, x, y) => {
    if (v < H) { const c = air(u, v / H, x, y), top = H - .007 - .011 * ss(-.5, .7, n(x * 1.7 + 3, 1.5, 4)) * o.hill; return mix(c, land, ss(top - .0022, top + .0022, v) * .85); }
    const d = (v - H) / (1 - H), z = 1 / (d + .07), k = n(x * (1.2 + z * .55), z * 5.5, 3), rp = k * o.wave * ss(0, .12, d);
    let c = air(u + rp * .06, 1 - d * o.look + rp * .13, x + rp * .1, y); c = mix(c, deep, .1 + d * o.dark); c = mix(c, land, .4 * Math.exp(-d * 45)); const f = 1 + rp * .16; return [c[0] * f, c[1] * f, c[2] * f]; });
}
// 사진 배경. 구글 스크립트가 //를 주석으로 오해하지 않도록 base64의 /를 _로 바꿔 담았다.
const PHOTOS = {};
const photosReady = Promise.all(Object.keys(PHOTOS).map(id => new Promise(ok => { const i = new Image(); i.onload = i.onerror = ok; i.src = 'data:image/webp;base64,' + PHOTOS[id].join('').replace(/_/g, '/'); PHOTOS[id] = i; })));
const photoScene = (id, at, dim) => (g, w, h, r) => { // 화면을 채우게 자르고, seed에 따라 위치와 좌우를 바꾼다
  const p = PHOTOS[id]; g.fillStyle = '#23243a'; g.fillRect(0, 0, w, h); if (!p.naturalWidth) return;
  const k = Math.max(w / p.width, h / p.height), sw = w / k, sh = h / k, y = Math.min(1, Math.max(0, at + (r() - .5) * .4)), flip = r() > .5;
  g.save(); if (flip) { g.translate(w, 0); g.scale(-1, 1); } g.imageSmoothingQuality = 'high'; g.drawImage(p, (p.width - sw) / 2, (p.height - sh) * y, sw, sh, 0, 0, w, h); g.restore();
  if (dim) { g.fillStyle = `rgba(8,14,20,${dim})`; g.fillRect(0, 0, w, h); }
};
const SCENES = [
  { id: 'mist', name: '옅은 빛', ink: 'dark', draw(g, w, h, r) { blend(g, w, h, r, [['#dcd6e6', '#f1dfdc', '#f7eadb', '#e3dbe6'], ['#cfdde6', '#e6e6ea', '#f5e9de', '#dde0e8'], ['#dfe5da', '#f3ecdc', '#ecdcd2', '#e2e6dd'], ['#f0d9d6', '#f6e6dc', '#e2dbea', '#d5dcea']]); } },
  { id: 'haze', name: '짙은 빛', ink: 'light', draw(g, w, h, r) { blend(g, w, h, r, [['#1c1c3a', '#3a2f5c', '#6b4a72', '#8a5b6e'], ['#14263a', '#23425a', '#3f6472', '#54707a'], ['#2a1f33', '#54354e', '#7d4c58', '#8e6258'], ['#16282b', '#2b4544', '#4a6257', '#66705a']]); } },
  { id: 'dusk', name: '노을', ink: 'light', draw(g, w, h, r) { const o = [
    { sky: [[0, '#0f0c2a'], [.38, '#221a50'], [.58, '#553c7c'], [.76, '#a06f94'], [.9, '#e2a184'], [1, '#f3bd86']], cloud: '#6a4a7c', land: '#1d1636', deep: '#4a3358' },
    { sky: [[0, '#1a1c3c'], [.4, '#3c3462'], [.62, '#7c4f76'], [.8, '#c0737a'], [.93, '#ea9f78'], [1, '#f6c58c']], cloud: '#5e3f66', land: '#241a34', deep: '#4c2f4c' },
    { sky: [[0, '#101a34'], [.4, '#25365e'], [.62, '#565a86'], [.8, '#a37e94'], [.93, '#dda592'], [1, '#f0c8a4']], cloud: '#57547c', land: '#161d34', deep: '#33385a' }][r() * 3 | 0]; water(g, w, h, r, { ...o, hor: .84, hill: 1, wave: .7, look: .5, dark: .35 }); } },
  { id: 'galaxy', name: '은하수', ink: 'light', draw(g, w, h, r) {
    const n = clouds(r), an = (r() > .5 ? 1 : -1) * (.75 + r() * .45), ca = Math.cos(an), sa = Math.sin(an), m = Math.sqrt(w * h), cx = w / m * (.35 + r() * .3), cy = h / m * (.38 + r() * .2), sky = ramp([0, '#070a1c'], [.55, '#10163a'], [.85, '#262650'], [1, '#4a3a5e']);
    const band = (x, y) => { const a = x - cx, b = y - cy, l = a * ca + b * sa, d = b * ca - a * sa + n(x * 1.3, y * 1.3, 3) * .09; return [Math.exp(-((d / .19) ** 2)), l, d]; };
    shade(g, w, h, r, 2.6e5, (u, v, x, y) => { const [b, l, d] = band(x, y), core = Math.exp(-((l / .5) ** 2)), f = n(x * 3 + 4, y * 3, 6), dust = ss(-.05, .5, n(x * 2.4 + 20, y * 2.4 + 8, 6) + .22 * Math.exp(-((d / .06) ** 2))) * b;
      let c = sky(v); const k = b * (.5 + .5 * core) * (.75 + f * .7) * (1 - dust * .8), e = mix([96, 104, 176], [222, 176, 176], core * Math.exp(-((d / .11) ** 2)) * .85); const q = Math.max(0, k) * .72; return [c[0] + e[0] * q, c[1] + e[1] * q, c[2] + e[2] * q]; });
    stars(g, w, h, r, 5200, (u, v, x, y) => (.16 + .62 * band(x, y)[0]) * (1 - ss(.8, 1, v) * .7)); } },
  { id: 'moon', name: '달밤', ink: 'light', draw(g, w, h, r) {
    const n = clouds(r), m = Math.sqrt(w * h), mx = w / m * (.62 + r() * .22), my = h / m * (.13 + r() * .06), R = .034, sky = ramp([0, '#0b1024'], [.5, '#18203f'], [1, '#37395c']);
    const veil = (x, y) => { const q = n(x * 1.1, y * 2, 3); return ss(-.12, .75, n(x * 1.3 + q * .5, y * 2.7 + q * .6 + 4, 6)); };
    shade(g, w, h, r, 3.4e5, (u, v, x, y) => { const d = Math.hypot(x - mx, y - my), c = veil(x, y), near = Math.exp(-d * 3.4); let s = sky(v); s = mix(s, mix([58, 62, 96], [186, 180, 196], near), c * (.42 + near * .3)); const a = Math.exp(-d * 9) * .5 + Math.exp(-d * 2.6) * .13; s = [s[0] + 214 * a, s[1] + 208 * a, s[2] + 214 * a];
      const k = ss(R + .0022, R - .0022, d) * (1 - c * .5); return mix(s, [250, 244, 230].map(z => z * (.93 + .16 * n(x * 32, y * 32, 3))), k); });
    stars(g, w, h, r, 900, (u, v, x, y) => Math.hypot(x - mx, y - my) < R * 2.2 ? 0 : .5 * (1 - veil(x, y)) * (1 - v * .6)); } },
  { id: 'cloud', name: '구름', ink: 'dark', draw(g, w, h, r) {
    const n = clouds(r), [a, b, lit, dim] = [['#a9bfd6', '#ecd9d6', '#fff6ee', '#cdbfcf'], ['#b9b8d6', '#f3d5cc', '#fff1e6', '#d3b9c6'], ['#a8c6cf', '#e8e4d8', '#fffaf0', '#bfcbd0']][r() * 3 | 0], sky = ramp([0, a], [1, b]), L = hex(lit), D = hex(dim);
    const den = (x, y) => { const q = n(x * 1.1, y * 1.5, 3); return n(x * 1.5 + q * .5, y * 2.3 + q * .5 + 6, 6); };
    shade(g, w, h, r, 2.4e5, (u, v, x, y) => { const e = den(x, y), k = ss(-.12 - v * .2, .6 - v * .15, e), l = ss(-.22, .3, e - den(x - .02, y - .045)); return mix(sky(v), mix(D, L, .35 + l * .65), k * .85); }); } },
  { id: 'night', name: '먹색 종이', ink: 'light', draw(g, w, h, r) {
    const c = [['#3a3034', '#2a2327'], ['#2e3a3a', '#222b2c'], ['#33364a', '#262838']][r() * 3 | 0]; g.fillStyle = lin(g, 0, 0, w, h, c[0], c[1]); g.fillRect(0, 0, w, h);
    glow(g, w * .3, h * .2, w * .9, '255,240,230', .1); for (let i = 0; i < 240; i++) { g.strokeStyle = `rgba(255,245,235,${r() * .07})`; g.lineWidth = w * .001; const x = r() * w, y = r() * h, a = r() * 6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * w * .02, y + Math.sin(a) * w * .02, x + Math.cos(a + .6) * w * .035, y + Math.sin(a + .6) * w * .035); g.stroke(); } } },
];
let _grain;
function grain(g, w, h, a) {
  if (!_grain) { _grain = document.createElement('canvas'); _grain.width = _grain.height = 256; const c = _grain.getContext('2d'), d = c.createImageData(256, 256), r = rng(7); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = r() * 255; d.data[i + 3] = 255; } c.putImageData(d, 0, 0); }
  g.save(); g.globalAlpha = a; g.globalCompositeOperation = 'soft-light'; g.fillStyle = g.createPattern(_grain, 'repeat'); g.fillRect(0, 0, w, h); g.restore();
}
// 예전 배경으로 만든 카드는 가장 비슷한 새 배경으로 이어 준다
const OLD_SCENES = { ...{ window: 'mist', forest: 'haze', snow: 'cloud', inkwash: 'mist', linen: 'mist', sea: 'field', rain: 'nebula' }, ...{"woods":"haze","nebula":"galaxy","aquarelle":"mist","violet":"haze","field":"dusk","sea":"dusk","rain":"galaxy"} };
const sceneOf = id => SCENES.find(x => x.id === (OLD_SCENES[id] || id)) || SCENES[0];
let _last; // 글자만 고칠 때 배경을 다시 계산하지 않도록 마지막 큰 배경을 들고 있는다
function drawScene(g, w, h, id, seed) {
  const s = sceneOf(id), key = [s.id, seed, w, h].join();
  if (_last && _last.key === key) { g.drawImage(_last.c, 0, 0); return s; }
  const c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d');
  s.draw(q, w, h, rng((seed || 1) * 7919)); if (!s.photo) grain(q, w, h, .16); g.drawImage(c, 0, 0); if (w > 400) _last = { key, c }; return s;
}

const FONTS = [
  { id: 'batang', name: '고운바탕', css: '"Gowun Batang"', lh: 1.75 },
  { id: 'myeongjo', name: '나눔명조', css: '"Nanum Myeongjo"', lh: 1.75 },
  { id: 'noto', name: '본명조', css: '"Noto Serif KR"', lh: 1.7 },
  { id: 'dodum', name: '고운돋움', css: '"Gowun Dodum"', lh: 1.75 },
  { id: 'pen', name: '손글씨', css: '"Nanum Pen Script"', lh: 1.45, k: 1.35 },
];
const RATIOS = { '4:5': [1080, 1350], '1:1': [1080, 1080], '9:16': [1080, 1920], '3:2': [1350, 900] };
const TEXT = 38;   // 구절 기본 글자 크기(1080px 폭 기준). 길이와 상관없이 같고, 넘칠 때만 줄인다
// 예전 카드는 짧을수록 글자가 컸다. 고칠 때 모양이 바뀌지 않도록 예전 크기를 지금 기준의 배율로 바꾼다
const oldSize = (st, text) => { const n = (text || '').length; return st.v ? st : { ...st, v: 2, size: (n < 30 ? 66 : n < 70 ? 56 : n < 140 ? 47 : n < 260 ? 40 : 34) / TEXT * (st.size || 1) }; };
const STYLE0 = { v: 2, scene: 'woods', seed: 1, font: 'batang', size: 1, align: 'left', pos: 'middle', ratio: '4:5', ink: 'auto', dim: 0, blur: 0 };
function wrapText(g, text, max) {
  const out = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (const word of para.trim().split(/\s+/)) {
      const t = line ? line + ' ' + word : word;
      if (g.measureText(t).width <= max) { line = t; continue; }
      if (line) out.push(line); line = '';
      for (const ch of word) { if (line && g.measureText(line + ch).width > max) { out.push(line); line = ch; } else line += ch; }
    }
    if (line) out.push(line);
  }
  return out;
}
// 글자가 놓일 자리의 밝기를 재서 더 잘 읽히는 색을 고른다
const LIGHT = '#faf5ee', DARK = '#2b2329';
function readable(g, x, y, w, h, prefer) {
  const d = g.getImageData(x | 0, y | 0, Math.max(1, w | 0), Math.max(1, h | 0)).data; let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 148) { const [r, q, b] = [d[i], d[i + 1], d[i + 2]].map(v => (v /= 255) <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); sum += .2126 * r + .7152 * q + .0722 * b; n++; }
  const L = sum / n, c = { light: .97 / (L + .05), dark: (L + .05) / .069 }; return c[prefer] >= 4.5 || c[prefer] >= c[prefer === 'light' ? 'dark' : 'light'] ? prefer : prefer === 'light' ? 'dark' : 'light';
}
// 웹 글꼴은 화면을 띄운 뒤에 받는다. 구글이 늦어도 첫 화면이 비지 않는다. 못 받았으면 다음에 쓸 때 다시 받는다
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Gowun+Dodum&family=IBM+Plex+Sans+KR:wght@400;500;600&family=Nanum+Myeongjo&family=Nanum+Pen+Script&family=Noto+Serif+KR&display=swap';
let _css = null;
const fontCss = () => _css || (_css = new Promise(ok => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.crossOrigin = 'anonymous'; l.href = FONT_CSS;
  l.onload = () => { ok(true); if (WEB && window.caches) caches.open('fonts2').then(async c => await c.match(FONT_CSS, { ignoreVary: true }) || c.add(FONT_CSS)).catch(() => {}); };
  l.onerror = () => { l.remove(); _css = null; ok(false); }; document.head.append(l);
}));
// 한글 웹폰트는 글자별로 나뉘어 있어서, 실제 쓸 글자를 넘겨 받아 둔다. 다 받았으면 true
async function fontReady(css, text) {
  if (!document.fonts || !await fontCss()) return false;
  return (await Promise.all([`40px ${css}`, '40px "Gowun Batang"'].map(f => document.fonts.load(f, text + '가').catch(() => [])))).every(a => a.length);
}
// wait: 글꼴을 기다릴 최대 시간. 그 안에 안 오면 기본 글꼴로 그리고 ok = false, 나중에 도착하면 late가 true로 끝난다
async function drawCard(cv, st, q, photo, wait) {
  await photosReady;
  st = { ...STYLE0, ...st }; const [w, h] = RATIOS[st.ratio] || RATIOS['4:5'], F = FONTS.find(f => f.id === st.font) || FONTS[0];
  const meta1 = q.title || '', meta2 = [q.author, q.publisher, q.page ? (/^\d+$/.test(q.page) ? q.page + '쪽' : q.page) : ''].filter(Boolean).join('  ·  ');
  const all = (q.text || '') + meta1 + meta2;
  const late = fontReady(F.css, all), ok = await Promise.race([late, new Promise(r => setTimeout(r, wait, false))]);
  const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; const g = tmp.getContext('2d');
  let ink = st.ink, auto = ink === 'auto';
  if (st.scene === 'photo' && photo) {
    const k = Math.max(w / photo.width, h / photo.height) * (st.blur ? 1.05 : 1), pw = photo.width * k, ph = photo.height * k;
    if (st.blur) g.filter = `blur(${st.blur}px)`; g.drawImage(photo, (w - pw) / 2, (h - ph) / 2, pw, ph); g.filter = 'none'; if (auto) ink = readable(g, w * .1, h * .2, w * .8, h * .6, 'light');
  } else { const s = drawScene(g, w, h, st.scene, st.seed); if (ink === 'auto') ink = s.ink; }
  if (st.dim) { g.fillStyle = ink === 'light' ? `rgba(18,14,20,${st.dim})` : `rgba(250,246,242,${st.dim})`; g.fillRect(0, 0, w, h); }
  const m = w * .075, mw = w - m * 2;
  // 구절이 기본 크기보다 작아지면 제목·작가 줄도 같은 비율(r)로 줄인다. 구절이 커져도 제목은 커지지 않는다
  const base = TEXT * (F.k || 1); let r, metaH, room;
  const measure = s => { r = Math.min(1, s / base); metaH = meta1 || meta2 ? (34 + (meta1 ? 40 : 0) + (meta2 ? 34 : 0)) * r : 0; room = h - m * 2 - (metaH ? metaH + 50 * r : 0); };
  const font = s => { g.font = `${s}px ${F.css}, "Gowun Batang", serif`; };
  let size = base * st.size, lines;
  for (; ; size *= .95) { font(size); measure(size); lines = wrapText(g, q.text || '', mw); if (size < 13 || lines.length * size * F.lh <= room) break; }
  const lh = size * F.lh, th = lines.length * lh, cx = st.align === 'center' ? w / 2 : m;
  let y = st.pos === 'top' ? m : st.pos === 'bottom' ? m + room - th : m + (room - th) / 2;
  if (metaH && auto) { const c = ink === 'light' ? '16,14,24' : '252,246,242'; g.fillStyle = lin(g, 0, h - m - metaH - h * .13, 0, h, `rgba(${c},0)`, `rgba(${c},.5)`, `rgba(${c},.62)`); g.fillRect(0, 0, w, h); }
  const paint = k => { g.fillStyle = k === 'light' ? LIGHT : DARK; g.shadowColor = k === 'light' ? 'rgba(15,12,20,.4)' : 'rgba(255,250,245,.5)'; g.shadowBlur = 15; }, metaInk = metaH && auto ? readable(g, st.align === 'center' ? w * .3 : m, h - m - metaH, w * .4, metaH, ink) : ink;
  g.textAlign = st.align === 'center' ? 'center' : 'left'; g.textBaseline = 'middle';
  paint(ink);
  for (const l of lines) { g.fillText(l, cx, y + lh / 2); y += lh; }
  g.shadowBlur = 0;
  if (metaH) {
    paint(metaInk); let my = h - m - metaH; g.globalAlpha = .6; g.fillRect(st.align === 'center' ? w / 2 - 24 * r : m, my, 48 * r, 2); my += 34 * r; g.globalAlpha = 1;
    const fit = (t, s) => { do g.font = `${s}px "Gowun Batang", serif`; while (g.measureText(t).width > mw && (s -= 1) > 14 * r); };
    if (meta1) { fit(meta1, 28 * r); g.fillText(meta1, cx, my + 12 * r); my += 40 * r; }
    if (meta2) { fit(meta2, 24 * r); g.globalAlpha = .9; g.fillText(meta2, cx, my + 10 * r); }
  }
  cv.width = w; cv.height = h; cv.getContext('2d').drawImage(tmp, 0, 0); return { ok, late };
}

const $app = document.getElementById('app');
const GAS = typeof google !== 'undefined' && google.script && google.script.run, EXT = typeof chrome !== 'undefined' && chrome.storage && chrome.runtime && chrome.runtime.id, WEB = !GAS && !EXT;
const PHONE = '';   // 폰용 화면을 올린 주소. 비어 있으면 구글 웹 앱 주소를 대신 쓴다
const INBOX = '아직 안 꽂은 글';
const COLORS = [['#5b4a63', '#f4e9ee'], ['#6f7f6c', '#f5f3e8'], ['#a9685c', '#fff1e8'], ['#40566a', '#eaf0f2'], ['#c5a56c', '#33261a'], ['#d6c6bd', '#443338'], ['#7c3f4c', '#fbe9e4'], ['#8a9aa5', '#1f2930'], ['#3a3438', '#e9dcd0']];
let cfg = { url: '', pw: '' }, db = { books: [], items: [], folder: '', alias: {}, pending: 0 }, state = { v: 'home' }, query = '', synced = false;

function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const k in a || {}) { const v = a[k]; if (v == null || v === false) continue; if (k.startsWith('on')) e[k] = v; else if (k === 'style') e.style.cssText = v; else if (k === 'value' || k === 'checked') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e;
}
const ls = { get(k) { try { return JSON.parse(localStorage.getItem('seojae.' + k)); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('seojae.' + k) : localStorage.setItem('seojae.' + k, JSON.stringify(v)); } catch (e) {} } };
let _tt; function toast(m, ms) { const t = document.getElementById('toast'); t.textContent = m; t.hidden = false; clearTimeout(_tt); _tt = setTimeout(() => t.hidden = true, ms || 3000); }
const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

// ── 저장과 동기화: 화면은 늘 이 기기의 저장소(store.js)만 보고, 구글 드라이브와는 뒤에서 맞춘다
const okUrl = u => /^https:\/\/script\.google\.com\/.+\/exec$/.test(u) || /^http:\/\/localhost[:/]/.test(u);
Store.transport = async (p, c) => {
  c = c || cfg; const body = JSON.stringify({ ...p, pw: c.pw });
  if (GAS) return new Promise((ok, no) => google.script.run.withSuccessHandler(ok).withFailureHandler(no).api(body));
  return (await fetch(c.url, { method: 'POST', body, credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: AbortSignal.timeout(300000) })).text();
};
if (GAS) Store.durable = false;   // 구글 화면 안에서는 기기 저장이 지워질 수 있다. 그래도 기다리지 않고 뒤에서 보내되, 다 보내기 전에 창을 닫으면 알린다
addEventListener('beforeunload', e => { if (!Store.durable && db.pending) { e.preventDefault(); e.returnValue = ''; } });
Store.onchange = what => { if (what === 'cfg') { if (!GAS) location.reload(); } else refresh(); };
const LOCAL = { dirs: 1, sorted: 1, file: 1, thumb: 1, photo: 1, upd: 1 };
let sig = '', seq = 0, sending = 0, fails = 0, retryT, lastPull = 0, lastErr = '';
async function refresh() {
  const n = ++seq, v = await Store.view(); if (n !== seq) return; db = v; synced = !!v.at; pill();
  const s = JSON.stringify([v.books, v.items, synced], (k, x) => LOCAL[k] ? undefined : x); if (s === sig) return; sig = s; setTimeout(follow); if (state.v === 'studio' && bookMenu) bookMenu();
  if (!cfg.pw || (state.v !== 'home' && state.v !== 'book') || query || document.querySelector('dialog')) return;
  const y = scrollY; render(); scrollTo(0, y);
}
async function commit(a, p, blobs) { const r = await Store.commit(a, p, blobs); await refresh(); kick(); if (EXT) chrome.runtime.sendMessage('send').catch(() => {}); return r; }   // 옆 패널을 바로 닫아도 bg.js가 이어서 보낸다
async function kick(pull, say) {
  if (!cfg.pw) return false; clearTimeout(retryT); sending++; pill(); let ok = false;
  try { const notes = await Store.run({ pull }); ok = true; fails = 0; lastErr = ''; if (pull) lastPull = Date.now(); if (notes.length) toast(notes[0], 6000); }
  catch (e) {
    lastErr = e.message;
    if (e.auth) { cfg.pw = ''; if (state.v !== 'studio' && !document.querySelector('dialog')) setup(e.message); else toast(e.message, 6000); }
    else { if (say) toast(e.message, 6000); retryT = setTimeout(async () => { if (await Store.pending()) kick(); }, Math.min(3e4 * 2 ** fails++, 6e5)); }
  }
  sending--; await refresh(); return ok;
}
addEventListener('online', () => kick(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastPull > 6e4) kick(true); });
const pillEl = h('button', { id: 'sync', hidden: true, style: 'position:fixed;left:12px;bottom:max(12px,env(safe-area-inset-bottom,0px));z-index:4;background:var(--wall2);color:var(--ink);border:1px solid var(--line);border-radius:6px;padding:8px 14px;font-size:14px;min-height:40px', onclick: () => kick(true, true) }); document.body.append(pillEl);
function pill() { pillEl.hidden = !db.pending || state.v === 'studio' || state.v === 'item' || !cfg.pw; pillEl.textContent = sending ? `드라이브로 보내는 중 · ${db.pending}개${Store.durable ? '' : ' · 창을 닫지 마세요'}` : `동기화 안 됨 ${db.pending}개 · 다시 보내기`; pillEl.title = lastErr; }
async function busy(btn, label, fn) {
  const t = btn.textContent; btn.disabled = true; btn.textContent = label;
  try { return await fn(); } catch (e) { toast(e.message, 6000); } finally { btn.disabled = false; btn.textContent = t; }
}

// ── 파일 다루기
const unb64 = (s, mime) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Blob([u], { type: mime }); };
// toBlob은 브라우저가 한가해질 때까지 1초쯤 미루기도 해서, 바로 만들어 내는 방법을 쓴다
const jpeg = (c, q) => unb64(c.toDataURL('image/jpeg', q).split(',')[1], 'image/jpeg');
const loadImg = blob => new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(blob); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1e4); }; i.onerror = () => no(new Error('이미지를 열 수 없어요.')); i.src = u; });
async function shrink(src, max, q) { const k = Math.min(1, max / Math.max(src.width, src.height)), c = document.createElement('canvas'); c.width = Math.max(1, src.width * k); c.height = Math.max(1, src.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height); return jpeg(c, q); }
const plain = html => { const d = new DOMParser().parseFromString(html, 'text/html'); d.querySelectorAll('script,style,noscript').forEach(x => x.remove()); d.querySelectorAll('p,div,li,tr,br,h1,h2,h3,h4,h5,h6,blockquote,section,article').forEach(x => x.after('\n')); return (d.body.textContent || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim(); };
async function sendFile(f, book) {
  if (f.size > 25e6) throw new Error(f.name + ': 25MB보다 큰 파일은 담을 수 없어요.');
  const ext = (f.name || '').split('.').pop().toLowerCase(), item = { id: uid(), name: f.name || '' }, blobs = {};
  if (/^image\/(jpeg|png|webp|gif)$/.test(f.type)) { item.kind = 'image'; item.mime = f.type; blobs.thumb = await shrink(await loadImg(f), 520, .8); }
  else if (/html?$/.test(ext) || f.type === 'text/html') { item.kind = 'html'; item.mime = 'text/html'; item.text = plain(await f.text()).slice(0, 600); }
  else if (/^(txt|md)$/.test(ext) || f.type.startsWith('text/')) {
    item.kind = 'text'; item.mime = ext === 'md' ? 'text/markdown' : 'text/plain';
    const buf = await f.arrayBuffer(); let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { s = new TextDecoder('euc-kr').decode(buf); } // 옛 메모장 파일
    item.text = s; f = new Blob([s]);
  } else throw new Error((f.name || '이 파일') + ': 이미지, HTML, TXT, MD만 담을 수 있어요.');
  blobs.data = f; return commit('add', { item, book }, blobs);
}
async function importFiles(files, bookId) {
  files = [...files]; if (!files.length) return;
  const book = bookId ? { id: bookId } : await pickBook('어느 책에 꽂을까요?'); if (!book) return;
  let n = 0, last; for (const f of files) { toast(`담는 중… ${n + 1}/${files.length}`, 60000); try { last = await sendFile(f, book); if (!book.id) { delete book.title; book.id = last.book.id; } n++; } catch (e) { toast(e.message, 6000); await new Promise(r => setTimeout(r, 1800)); } }
  if (last) { toast(`『${last.book.title}』에 ${n}개 꽂았어요`); go({ v: 'book', id: last.book.id }); }
}
const chooseFiles = (bookId, accept) => { const i = h('input', { type: 'file', multiple: true, accept: accept || '.html,.htm,.txt,.md' }); i.onchange = () => importFiles(i.files, bookId); i.click(); };

// 미리보기 이미지: 한 번 받은 건 기기에 보관
const mem = new Map(), itemOf = id => db.items.find(i => i.id === id);
let want = [], wantT, asking = 0;
async function thumb(img, it) {
  it = itemOf(it.id) || it; const k = it.thumb; let s = mem.get(k);
  if (!s) { const b = await Store.blob(k); if (b) mem.set(k, s = URL.createObjectURL(b)); }
  if (s) { img.src = s; return; }
  want.push({ img, it }); clearTimeout(wantT); wantT = setTimeout(flush, 60);
}
function flush() {   // 4장씩, 세 묶음까지 동시에
  while (asking < 3 && want.length) {
    const part = want.splice(0, 4); asking++;
    Store.call('thumbs', { ids: part.map(x => x.it.id) }).then(r => part.forEach(({ img, it }) => { const s = r.thumbs[it.id]; if (!s) return; const b = unb64(s, 'image/jpeg'), k = r.ids && r.ids[it.id], u = URL.createObjectURL(b); if (k) { mem.set(k, u); Store.cache(k, b, true); } img.src = u; }))
      .catch(() => { want = []; }).finally(() => { asking--; flush(); });
  }
}
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); thumb(e.target, e.target._it); } }), { rootMargin: '500px' });

// ── 화면 이동
function go(s, replace) { state = s; try { history[replace ? 'replaceState' : 'pushState'](s, ''); } catch (e) {} render(); scrollTo(0, 0); }
addEventListener('popstate', e => { document.querySelectorAll('dialog').forEach(d => d.close()); state = e.state || { v: 'home' }; render(); });
const back = to => h('button', { class: 'b q', onclick: () => go(to || { v: 'home' }) }, to ? '← 책으로' : '← 서재로');
const driveLink = id => id ? h('a', { class: 'b q', href: 'https://drive.google.com/drive/folders/' + id, target: '_blank', rel: 'noreferrer' }, '드라이브에서 열기') : null;   // 아직 드라이브로 보내지 않은 책은 폴더가 없다
function render() {
  if (!cfg.pw || (!GAS && !cfg.url)) return setup();
  pill(); const V = { home, book: bookView, item: itemView, studio, settings }[state.v] || home; $app.replaceChildren(...[V()].flat());
}
const bookOf = id => { id = db.alias[id] || id; return db.books.find(b => b.id === id); };
const by = b => [b.author, b.publisher].filter(Boolean).join(' · ');
const hue = b => { const c = COLORS[(b.color || 0) % COLORS.length]; return `--c:${c[0]};--f:${c[1]}`; };
const hash = s => [...String(s)].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) >>> 0;
const day = t => new Date(t).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
const newest = a => [...a].sort((x, y) => y.at - x.at);

// 분류: 이미지(만든 것과 올린 것), HTML, 글. 드라이브의 책 폴더 안에서도 같은 이름의 폴더로 나뉜다(Code.gs)
const GROUPS = [['', '전체'], ['image', '이미지'], ['html', 'HTML'], ['text', '글']], groupOf = it => it.kind === 'card' ? 'image' : it.kind;
const inGroup = (a, f) => f ? a.filter(i => groupOf(i) === f) : a;
const search = (a, q) => { const k = (q || '').trim().toLowerCase(); return k ? a.filter(i => { const b = bookOf(i.book) || {}; return [i.text, i.name, b.title, b.author].join(' ').toLowerCase().includes(k); }) : a; };
function tabs(items, onpick) {
  const s = h('div', { class: 'tabs', role: 'group', 'aria-label': '분류' });
  GROUPS.forEach(([v, t]) => { const n = inGroup(items, v).length; if (v === 'text' && !n && state.f !== v) return;
    s.append(h('button', { type: 'button', 'aria-pressed': String((state.f || '') === v), onclick: e => { state = { ...state, f: v }; try { history.replaceState(state, ''); } catch (x) {} [...s.children].forEach(c => c.setAttribute('aria-pressed', String(c === e.currentTarget))); onpick(); } }, t, h('i', {}, String(n)))); });
  return s;
}
// 보기 화면에서 좌우로 넘길 순서: 열었던 목록과 같다
function listOf(from) { const b = from.v === 'book' && (bookOf(from.id) || {}).id; return newest(search(inGroup(b ? db.items.filter(i => i.book === b) : db.items, from.f), from.q)); }

function tile(it, showBook, from) {
  const b = bookOf(it.book) || {}, kind = { html: 'HTML', image: '이미지', text: it.mime === 'text/markdown' ? 'MD' : '글', card: '이미지' }[it.kind];
  const t = h('button', { class: 'tile', onclick: () => go({ v: 'item', id: it.id, from }) });
  if (it.thumb) { const i = h('img', { alt: it.text ? it.text.slice(0, 200) : it.name || '이미지' }); if (it.style) { const r = RATIOS[it.style.ratio] || RATIOS['4:5']; i.style.aspectRatio = r[0] + '/' + r[1]; } i._it = it; seen.observe(i); t.append(i); if (it.kind === 'card' && !showBook) return t; }
  else { if (it.name) t.append(h('h3', {}, it.name)); t.append(h('p', {}, it.text || '')); }
  t.append(h('small', {}, (showBook ? (b.title || '') + ' · ' : '') + kind)); return t;
}
// 가로 순서(1 2 / 3 4)로 단마다 돌아가며 놓는다. 단 수는 폭에 맞춰 정하고, 폭이 바뀌면 다시 나눈다
let cols = 2;
const grid = (items, sb, from) => {
  const g = h('div', { class: 'grid' }), a = newest(items), tiles = []; let n = 0;
  const place = i => { for (; i < tiles.length; i++) g.children[i % cols].append(tiles[i]); };
  const split = () => { g.replaceChildren(...Array.from({ length: cols }, () => h('div', {}))); place(0); };
  const more = h('button', { class: 'b q', onclick: add }, '더 보기');
  function add() { const i = tiles.length; a.slice(n, n += 60).forEach(x => tiles.push(tile(x, sb, from))); place(i); more.hidden = n >= a.length; }
  split(); add();
  new ResizeObserver(() => { const c = getComputedStyle(g), gap = +c.getPropertyValue('--gap'), k = Math.max(1, Math.floor((g.clientWidth + gap) / (+c.getPropertyValue('--col') + gap))); if (!g.clientWidth || k === g.children.length) return; cols = k; split(); }).observe(g);
  return [g, more.hidden ? null : h('div', { class: 'row', style: 'padding-bottom:60px' }, more)].filter(Boolean);
};

function home() {
  const quotes = db.items.filter(i => (i.kind === 'card' || i.kind === 'text') && i.text && i.text.length < 260 && !i.name), d = new Date(), key = d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate();
  const q = quotes.length ? quotes[hash('d' + key) % quotes.length] : null, st = q && q.style && q.style.scene !== 'photo' ? q.style : { scene: ['woods', 'nebula', 'aquarelle', 'violet', 'field'][key % 5], seed: key % 50 + 1 };
  const cv = h('canvas', { 'aria-hidden': 'true' }), ink = sceneOf(st.scene).ink, qb = q && bookOf(q.book);
  const hero = h('section', { class: 'hero' + (ink === 'dark' ? ' dark' : '') }, cv, h('div', { class: 'pad' },
    h('header', {}, h('h1', {}, '서재'), h('button', { class: 'b', onclick: () => go({ v: 'settings' }) }, '설정'), h('button', { class: 'b', onclick: () => chooseFiles() }, 'HTML 담기'), h('button', { class: 'b main', onclick: () => compose() }, '이미지 담기')),
    q ? h('button', { class: 'open', onclick: () => go({ v: 'item', id: q.id, from: { v: 'home' } }) }, h('blockquote', {}, q.text), h('cite', { style: 'display:block' }, [qb && qb.title !== INBOX && qb.title, qb && qb.author].filter(Boolean).join(', ')))
      : h('blockquote', {}, synced ? '마음에 남은 문장을\n여기에 꽂아 두세요.' : '책장을 여는 중이에요.')));
  photosReady.then(() => requestAnimationFrame(() => { const w = cv.clientWidth, H = cv.clientHeight, k = Math.min(devicePixelRatio || 1, 2); if (!w) return; cv.width = w * k; cv.height = H * k; const g = cv.getContext('2d'); drawScene(g, cv.width, cv.height, st.scene, st.seed); g.fillStyle = lin(g, 0, 0, 0, cv.height, ...(ink === 'dark' ? ['rgba(250,245,242,0)', 'rgba(250,245,242,.45)'] : ['rgba(20,14,24,.05)', 'rgba(20,14,24,.42)'])); g.fillRect(0, 0, cv.width, cv.height); }));
  const cnt = {}; db.items.forEach(i => cnt[i.book] = (cnt[i.book] || 0) + 1);
  const shelf = h('div', { class: 'shelf' }, [...db.books].sort((a, b) => a.at - b.at).map(b => { const n = cnt[b.id] || 0, x = hash(b.id);
    return h('div', { class: 'slot' }, h('button', { class: 'spine', style: `${hue(b)};width:${Math.min(40 + n * 2.5, 92)}px;height:${152 + x % 7 * 7}px`, title: `${b.title}${by(b) ? ' · ' + by(b) : ''}`, 'aria-label': `${b.title}, 기록 ${n}개`, onclick: () => go({ v: 'book', id: b.id }) }, h('b', {}, b.title), h('i', {}, String(n)))); }),
    h('div', { class: 'slot' }, h('button', { class: 'spine new', onclick: () => editBook() }, h('b', {}, '새 책 꽂기'))));
  const list = h('div', {}), head = h('h2', {}, '');
  const fill = () => { const k = query.trim().toLowerCase(); head.textContent = k ? '찾은 기록' : state.f ? GROUPS.find(x => x[0] === state.f)[1] : '최근에 꽂은 것';
    const f = state.f || '', r = search(inGroup(db.items, f), k);
    list.replaceChildren(...(r.length ? grid(k || f ? r : newest(r).slice(0, 24), true, { v: 'home', f, q: k }) : [h('div', { class: 'empty' }, h('b', {}, k ? `"${query}"이(가) 들어간 기록이 없어요.` : synced ? (f ? '이 분류에는 아직 없어요.' : '아직 꽂힌 기록이 없어요.') : ''), !k && synced ? '구절을 붙여넣어 이미지로 만들거나, 이미지·HTML·TXT 파일을 이 화면에 끌어다 놓으세요.' : '')])); };
  fill(); const s = h('input', { type: 'search', id: 'q', placeholder: '구절, 책, 작가 찾기', 'aria-label': '찾기', value: query, oninput: () => { query = s.value; fill(); } });
  return [hero, h('div', { class: 'pad' }, shelf, h('div', { class: 'bar' }, head, driveLink(db.folder), s), db.items.length ? tabs(db.items, fill) : null, list)];
}

function bookView() {
  const b = bookOf(state.id); if (!b) return home(); const items = db.items.filter(i => i.book === b.id), list = h('div', {});
  const fill = () => { const r = inGroup(items, state.f); list.replaceChildren(...(r.length ? grid(r, false, { v: 'book', id: b.id, f: state.f || '' }) : [h('div', { class: 'empty' }, h('b', {}, items.length ? '이 분류에는 아직 없어요.' : '첫 기록을 기다리는 책이에요.'))])); }; fill();
  return [h('section', { class: 'bookhead', style: hue(b) }, h('div', { class: 'pad' }, h('div', { class: 'top' }, back(), h('span', { class: 'grow' }), h('button', { class: 'b q', onclick: () => editBook(b) }, '책 수정'), h('button', { class: 'b q', onclick: e => deleteBook(b, e.currentTarget) }, '책 삭제')),
    h('div', { class: 't' }, h('h2', {}, b.title), h('p', {}, [by(b), `기록 ${items.length}개`].filter(Boolean).join(' · ')), h('div', { class: 'row', style: 'margin-top:20px' }, h('button', { class: 'b', onclick: () => compose({ bookId: b.id }) }, '이미지 담기'), h('button', { class: 'b q', onclick: () => chooseFiles(b.id) }, 'HTML 담기'), driveLink(b.folder))))),
  h('div', { class: 'pad', style: 'padding-top:22px' }, items.length ? tabs(items, fill) : null, list)];
}

const dlName = it => (it.name || (it.text || '이미지').slice(0, 30)).replace(/[\\/:*?"<>|\n]+/g, ' ').trim();
const EXTS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'text/html': '.html', 'text/plain': '.txt', 'text/markdown': '.md' };
function fileName(it) { let n = dlName(it) || '이름 없음', x = EXTS[it.mime] || ''; if (x && n.toLowerCase().endsWith(x)) x = ''; return n + x; }
async function getFile(it, which) {   // 기기에 있으면 바로, 없을 때만 드라이브에서
  it = itemOf(it.id) || it; let b = await Store.blob(which === 'photo' ? it.photo : it.file);
  if (!b && !which && it.kind === 'text' && !it.more && it.text != null) b = new Blob([it.text]);
  if (!b) { const r = await Store.call('file', { id: it.id, which }); b = unb64(r.data, r.mime); if (r.id) await Store.cache(r.id, b); }
  return { blob: new Blob([b], { type: which ? 'image/jpeg' : it.mime }), name: fileName(it) };
}
function download(f) { const a = h('a', { href: URL.createObjectURL(f.blob), download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
const copy = async t => { try { await navigator.clipboard.writeText(t); } catch (e) { const a = h('textarea', { value: t }); document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } toast('복사했어요'); };
// HTML 안에서 도는 부분: 가로 폭에 맞추고, 크기 조절과 좌우 넘기기를 이어 준다. 글자 그대로 꺼내 HTML에 넣기도 하므로 바깥 것을 쓰면 안 된다
function inFrame(w, k, nav) {
  var d = w.document, r = d.documentElement, x = 0, y = 0, on = false;
  function fit() {
    if (!d.body) return; r.style.zoom = 1;
    var W = w.innerWidth, need = Math.max(r.scrollWidth, d.body.scrollWidth);
    r.style.zoom = (need > W + 1 ? r.clientWidth / need : 1) * k;
  }
  w.addEventListener('load', fit); w.addEventListener('resize', fit); d.addEventListener('DOMContentLoaded', fit); fit();
  d.addEventListener('keydown', function (e) { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.key === 'ArrowLeft') nav(-1); if (e.key === 'ArrowRight') nav(1); if (e.key === 'Escape') nav(0); });
  d.addEventListener('touchstart', function (e) { on = e.touches.length === 1 && r.scrollWidth <= r.clientWidth + 2; x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
  d.addEventListener('touchend', function (e) { var t = e.changedTouches[0], a = t.clientX - x, b = t.clientY - y; if (on && Math.abs(a) > 70 && Math.abs(a) > Math.abs(b) * 2) nav(a < 0 ? 1 : -1); on = false; });
  return function (n) { k = n; fit(); };
}
function htmlFrame(src, title, k, nav) {
  const css = '<style>:where(img,video){max-width:100%;height:auto}</style>', put = s => { const m = src.match(/<head(\s[^>]*)?>/i) || src.match(/<html(\s[^>]*)?>/i) || src.match(/^\s*<!doctype[^>]*>/i), i = m ? m.index + m[0].length : 0; return src.slice(0, i) + s + src.slice(i); };
  if (EXT) {   // 확장 화면에서는 HTML 속 스크립트가 원래 막힌다. 스크립트를 끈 채로 밖에서 맞춘다
    let set; const f = h('iframe', { sandbox: 'allow-same-origin', title, srcdoc: put(css) }); f.onload = () => { set = inFrame(f.contentWindow, k, nav); }; f._zoom = n => { k = n; if (set) set(n); }; return f;
  }
  const js = '(' + inFrame + ')(window,' + k + ',function(n){parent.postMessage({seojae:n},"*")})';
  const f = h('iframe', { sandbox: 'allow-scripts', title, srcdoc: put(css + '<scr' + 'ipt>(function(){var z=' + js + ';addEventListener("message",function(e){if(e.source===parent&&e.data&&e.data.seojaeZoom)z(e.data.seojaeZoom)})})()</scr' + 'ipt>') });
  f._nav = nav; f._zoom = n => f.contentWindow.postMessage({ seojaeZoom: n }, '*'); return f;
}
addEventListener('message', e => { const f = document.querySelector('.stage iframe'); if (f && f._nav && e.source === f.contentWindow && e.data && [-1, 0, 1].includes(e.data.seojae)) f._nav(e.data.seojae); });
// 이미지: 화면에 맞춰 가운데에. 누르면 그 자리를 확대하고, 확대한 동안에는 끌어서 옮긴다
const ROOMY = matchMedia('(hover:hover) and (min-width:700px)'); let picW = '100%';   // 넘길 때 버튼이 튀지 않게 앞 이미지의 폭에서 시작한다
function imageStage(stage) {
  let img = null, k = 1, small = false, drag = null, moved = false;
  const size = () => { if (!img || !img.naturalWidth || !stage.clientWidth) return; const s = Math.min((stage.clientWidth - (ROOMY.matches ? 112 : 0)) / img.naturalWidth, stage.clientHeight / img.naturalHeight, small ? Infinity : 1); img.style.width = picW = img.naturalWidth * s * k + 'px'; stage.parentNode.style.setProperty('--w', picW); stage.classList.toggle('big', k > 1); };
  const zoom = (n, e) => {
    if (!img) return; n = Math.min(6, Math.max(1, n)); const a = img.getBoundingClientRect(), s = stage.getBoundingClientRect(), px = e ? e.clientX : s.left + s.width / 2, py = e ? e.clientY : s.top + s.height / 2, fx = (px - a.left) / a.width, fy = (py - a.top) / a.height;
    k = n; size(); const b = img.getBoundingClientRect(); stage.scrollLeft += b.left + b.width * fx - px; stage.scrollTop += b.top + b.height * fy - py;
  };
  stage.onpointerdown = e => { moved = false; if (e.pointerType === 'mouse' && e.button === 0 && k > 1) { drag = [e.clientX, e.clientY, stage.scrollLeft, stage.scrollTop]; } };
  stage.onpointermove = e => { if (!drag) return; if (!(e.buttons & 1)) { drag = null; return; } const x = e.clientX - drag[0], y = e.clientY - drag[1]; if (Math.abs(x) + Math.abs(y) > 5) moved = true; stage.scrollLeft = drag[2] - x; stage.scrollTop = drag[3] - y; };
  stage.onpointerup = stage.onpointerleave = () => { drag = null; };
  stage.onclick = e => { if (e.target === img && !moved) zoom(k > 1 ? 1 : 2.5, e); };
  new ResizeObserver(size).observe(stage);
  return { zoom, get k() { return k; }, show(i, isThumb) { i.draggable = false; const on = () => { img = i; small = isThumb; if (i.parentNode !== stage) stage.replaceChildren(i); size(); }; if (isThumb) { stage.replaceChildren(i); i.onload = () => { if (i.parentNode) on(); }; } else i.onload = () => { on(); URL.revokeObjectURL(i.src); }; } };
}
let turn = null;   // 지금 보기 화면의 좌우 넘기기 (자판용)
document.addEventListener('keydown', e => { if (state.v !== 'item' || !turn || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; const d = { ArrowLeft: -1, ArrowRight: 1, Escape: 0 }[e.key]; if (d != null) { e.preventDefault(); turn(d); } });
function itemView() {
  const it = itemOf(state.id); if (!it) return home(); const b = bookOf(it.book) || {}, from = state.from || { v: 'book', id: it.book }; let file;
  let all = listOf(from), at = all.findIndex(i => i.id === it.id); if (at < 0) { all = [it]; at = 0; }
  // 목록에서 들어왔으면 그 목록으로 되돌아간다. 그래야 폰의 뒤로가기를 눌렀을 때 닫은 화면이 다시 열리지 않는다
  let left = false;   // 닫기를 빠르게 두 번 눌러도 한 번만
  const leave = r => left ? null : (left = true, !r && state.from && history.state && history.state.id === state.id && history.state.from) ? history.back() : go(from.v === 'book' ? { v: 'book', id: from.id, f: from.f } : { v: 'home', f: from.f }, r);
  const nav = turn = d => { if (!d) return leave(); const n = all[at + d]; if (n) go({ v: 'item', id: n.id, from }, true); };
  const pic = groupOf(it) === 'image', stage = h('div', { class: 'stage' }, h('p', { class: 'note' }, '불러오는 중…')), S = pic && imageStage(stage), s = (label, fn, x) => h('button', { class: 's', type: 'button', onclick: fn, ...x }, label);
  const dl = s('내려받기', () => download(file), { disabled: true }), share = s('공유', () => navigator.share({ files: [new File([file.blob], file.name, { type: file.blob.type })] }).catch(() => {}), { hidden: true });
  // 글과 HTML의 글자 배율은 다음에 열 때도 이어진다
  let k = pic ? 1 : ls.get('zoom') || 1, frame = null, txt = null;
  const zoom = n => { if (pic) return S.zoom(n); k = Math.min(3, Math.max(.5, Math.round(n * 100) / 100)); ls.set('zoom', k); if (frame) frame._zoom(k); if (txt) txt.style.fontSize = 18 * k + 'px'; };
  const by1 = d => zoom(pic ? S.k * (d > 0 ? 1.5 : 1 / 1.5) : k + d * .1);
  if (pic && it.thumb) { const i = h('img', { alt: '' }); S.show(i, true); thumb(i, it); }
  getFile(it).then(async f => { file = f; dl.disabled = false; try { if (navigator.canShare && navigator.canShare({ files: [new File([f.blob], f.name, { type: f.blob.type })] })) share.hidden = false; } catch (e) {}
    if (it.kind === 'html') stage.replaceChildren(frame = htmlFrame(await f.blob.text(), it.name || 'HTML', k, nav));
    else if (it.kind === 'text') { it._full = await f.blob.text(); stage.replaceChildren(txt = h('div', { class: 'txt' }, it._full)); zoom(k); }
    else { const i = h('img', { alt: it.text || it.name || '' }); S.show(i); i.src = URL.createObjectURL(f.blob); }
  }).catch(e => stage.replaceChildren(h('p', { class: 'err' }, e.message)));
  let tx = 0, ty = 0, one = false;   // 손가락으로 넘기기: 확대하지 않았을 때만
  stage.addEventListener('touchstart', e => { one = e.touches.length === 1 && !(S && S.k > 1) && !(window.visualViewport && visualViewport.scale > 1.05); tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', e => { const t = e.changedTouches[0], x = t.clientX - tx, y = t.clientY - ty; if (one && Math.abs(x) > 60 && Math.abs(x) > Math.abs(y) * 1.5) nav(x < 0 ? 1 : -1); one = false; });
  const arrow = (d, t, l) => h('button', { class: 'arrow ' + (d < 0 ? 'l' : 'r'), type: 'button', 'aria-label': l, disabled: !all[at + d], onclick: () => nav(d) }, t);
  const info = [b.title, by(b), it.page && (/^\d+$/.test(it.page) ? it.page + '쪽' : it.page), it.name, day(it.at)].filter(Boolean).join(' · ');
  return h('div', { class: 'viewer' },
    h('div', { class: 'head' }, h('button', { class: 'b q', type: 'button', onclick: () => leave() }, from.v === 'book' ? '← 책으로' : '← 서재로'), h('span', { class: 'info', title: info }, info), h('button', { class: 'b q', type: 'button', onclick: () => leave() }, '✕ 닫기')),
    h('div', { class: 'mid ' + groupOf(it), style: pic ? '--w:' + picW : null }, stage, arrow(-1, '‹', '이전'), arrow(1, '›', '다음')),
    h('div', { class: 'tools' }, h('div', { class: 'line acts' }, s('‹', () => nav(-1), { 'aria-label': '이전', disabled: !all[at - 1] }), h('span', { class: 'n' }, `${at + 1} / ${all.length}`), s('›', () => nav(1), { 'aria-label': '다음', disabled: !all[at + 1] }),
      s('−', () => by1(-1), { 'aria-label': '작게' }), s('맞춤', () => zoom(1)), s('+', () => by1(1), { 'aria-label': '크게' }), dl, share,
        it.text && it.kind !== 'html' ? s('글 복사', () => copy(it._full || it.text)) : null,
        it.kind === 'card' ? s('이미지 고치기', () => compose({ edit: it.id })) : null,
        it.kind === 'text' ? s('고치기 · 이미지로 만들기', async e => { if (it.more && !it._full && !await busy(e.currentTarget, '글을 받는 중…', async () => it._full = await (await getFile(it)).blob.text())) return; compose({ edit: it.id, full: it._full }); }) : null,
        it.url && /^https?:/.test(it.url) ? h('a', { class: 's', href: it.url, target: '_blank', rel: 'noreferrer' }, '담아 온 곳') : null,
        s('다른 책으로', async e => { const btn = e.currentTarget, to = await pickBook('어느 책으로 옮길까요?'); if (to) busy(btn, '옮기는 중…', async () => { const r = await commit('update', { item: { id: it.id }, book: to }); toast(`『${r.book.title}』(으)로 옮겼어요`); render(); }); }),
        s('지우기', async e => { const btn = e.currentTarget; if (await ask('이 기록을 지울까요?', '구글 드라이브 휴지통으로 옮겨져요.', '지우기')) busy(btn, '지우는 중…', async () => { await commit('remove', { id: it.id }); leave(true); }); }, { class: 's bad' }))));
}

// ── 이미지 담기 (구절을 이미지로 만들기)
let draft = null, bookMenu = null;   // bookMenu: 담기 화면의 책 목록 다시 채우기 (열어 둔 사이 새 목록을 받았을 때)
function compose(o) {
  o = o || {}; const last = ls.get('style') || {}; if (!last.v) delete last.size;   // 예전 기준으로 맞춰 둔 크기는 버리고 새 기본값에서 시작
  if (o.edit) { const it = db.items.find(i => i.id === o.edit), b = bookOf(it.book) || {}; draft = { edit: it.id, kind: it.kind, text: o.full || it.text, bookId: b.id, book: b.title, author: b.author, publisher: b.publisher, page: it.page || '', url: it.url, style: { ...STYLE0, ...last, ...(it.style && oldSize(it.style, o.full || it.text)), v: 2 }, needPhoto: !!it.photo }; if (draft.style.scene === 'photo' && !it.photo && (it.style || !draft.style.photoId)) draft.style.scene = 'woods'; }
  if (o.edit) {   // 직접 고쳐 넣은 칸은 그 값으로, 나머지는 책의 지금 값으로 연다
    const { meta } = draft.style, b = bookOf(draft.bookId); delete draft.style.meta; delete draft.style.was; draft.from = b && labelOf(b);
    if (meta) (meta.own || []).forEach(k => { draft[k === 'title' ? 'book' : k] = meta[k]; });
  }
  else { let b = o.bookId && bookOf(o.bookId), saved = !o.text && !b && ls.get('draft');
    if (saved && !(saved.text || '').trim() && !saved.book && !saved.direct) saved = null;   // 구절도 책도 없는 초안은 이어 쓸 것이 없다
    if (!saved && !b && !o.title) b = shelfBooks()[0];   // 책을 따로 정하지 않았으면 마지막으로 꽂은 책
    if (saved && saved.style && !saved.style.v) Object.assign(saved.style, { v: 2, size: 1 });
    draft = saved || { from: b ? labelOf(b) : null, text: o.text || '', bookId: b ? b.id : '', book: b ? b.title : o.title || '', author: b ? b.author : o.author || '', publisher: b ? b.publisher : '', page: '', url: o.url || '', style: { ...STYLE0, seed: Math.random() * 999 + 1 | 0, ...last, v: 2 } };   // 마지막으로 쓰던 모양 그대로 연다
    if (draft.style.scene === 'photo' && !draft.style.photoId) draft.style.scene = 'woods';
    ls.set('style', { ...draft.style }); }
  if (draft.book === INBOX) draft.book = draft.bookId = '';
  if (draft.style.scene !== 'photo') draft.style.scene = sceneOf(draft.style.scene).id;
  draft.id = draft.id || uid(); go({ v: 'studio' });
}
function seg(label, opts, get, set) { const s = h('div', { class: 'seg', role: 'group', 'aria-label': label }); opts.forEach(([v, t]) => s.append(h('button', { type: 'button', 'aria-pressed': String(get() === v), onclick: e => { set(v); [...s.children].forEach(c => c.setAttribute('aria-pressed', String(c === e.currentTarget))); } }, t))); return h('div', {}, h('label', {}, label), s); }
// 고를 수 있는 책. 최근에 꽂은 책이 위로 온다
function shelfBooks() { const last = {}; db.items.forEach(i => { last[i.book] = Math.max(last[i.book] || 0, i.at || 0); }); const at = b => last[b.id] || b.at || 0; return db.books.filter(b => b.title !== INBOX).sort((x, y) => at(y) - at(x)); }
// 제목으로 책 찾기. 같은 제목이 여럿이면 작가까지 같은 책을, 없으면 최근에 꽂은 책을 고른다
const bookNamed = (title, author) => { const k = Store.norm(title), a = Store.norm(author), hits = k ? shelfBooks().filter(b => Store.norm(b.title) === k) : []; return hits.find(b => a && Store.norm(b.author) === a) || hits[0] || null; };
// 책 고르는 목록의 선택지. 제목과 작가가 모두 같은 책은 기록 수를 붙여 구별한다
function bookOptions() { const name = b => [b.title, b.author].filter(Boolean).join(' · '), all = shelfBooks(), n = {}; all.forEach(b => { n[name(b)] = (n[name(b)] || 0) + 1; }); return all.map(b => h('option', { value: b.id }, name(b) + (n[name(b)] > 1 ? ` (기록 ${db.items.filter(i => i.book === b.id).length}개)` : ''))); }
// 글꼴이 늦으면 기본 글꼴로 먼저 저장해 두고, 글꼴이 도착했을 때 뒤에서 바꿔 넣는다. 그사이 고친 기록은 건드리지 않는다
async function refont(item, late, again) {
  const id = item.id, mark = () => { const i = itemOf(id); return i && JSON.stringify([i.text, i.style, i.upd]); }, was = mark();
  try { const b = await late && await again(); if (!was || mark() !== was) return; if (b) { await commit('update', { item }, b); sig = ''; return void await refresh(); } } catch (e) {}
  toast('글꼴을 받지 못해 기본 글꼴로 저장했어요. [이미지 고치기]로 다시 저장하면 바뀌어요.', 8000);
}
function studio() {
  if (!draft) return home(); const d = draft, st = d.style; let photo = null, photoBlob = null, own = '', turn = 0, t, seq = 0;   // photo: 지금 고른 내 사진, own: 고치는 기록에 이미 들어 있는 사진
  const cv = h('canvas', { role: 'img', 'aria-label': '이미지 미리보기' });
  const info = () => ({ text: d.text || '여기에 구절이 놓여요', title: d.book, author: d.author, publisher: d.publisher, page: d.page });
  let made = null; const keyOf = () => JSON.stringify([st, info()]);   // 미리보기로 다 그려 둔 이미지. 저장할 때 다시 그리지 않고 그대로 쓴다
  const draw = async () => { const n = ++seq, c = document.createElement('canvas'), key = keyOf(), ph = photo; const r = await drawCard(c, { ...st }, info(), ph, 300); if (n !== seq) return; made = r.ok ? { key, ph, c } : null; cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); if (!r.ok) r.late.then(x => { if (x && n === seq) draw(); }); };
  const later = () => { clearTimeout(t); t = setTimeout(draw, 120); if (!d.edit) { ls.set('draft', { ...d }); ls.set('style', { ...st }); } };
  const f = (k, label, x) => h('label', {}, label, h('input', { id: 'f-' + k, value: d[k] || '', autocomplete: 'off', oninput: e => { d[k] = e.target.value; later(); }, ...x }));
  const ta = h('textarea', { id: 'f-text', rows: 7, value: d.text, placeholder: '마음에 든 구절을 붙여넣으세요', oninput: () => { d.text = ta.value; later(); } });
  const author = f('author', '작가'), pub = f('publisher', '출판사'), title = f('book', '책 제목', { placeholder: '비워 두면 나중에 꽂을 수 있어요', onchange: () => { const b = picked(true); if (b) setBook(b); } }), who = h('div', { class: 'two' }, author, pub);
  // 책 고르기: 고른 책은 bookId로 잇고, 직접 입력(direct)일 때만 제목 칸을 연다
  const picked = typed => { if (d.direct && !typed) return null; return (!typed && d.bookId && bookOf(d.bookId)) || bookNamed(d.book, d.author); };
  const setBook = (b, direct) => { d.direct = !!direct; d.from = b.id ? labelOf(b) : null; d.bookId = b.id || ''; d.book = title.lastChild.value = b.title || ''; d.author = author.lastChild.value = b.author || ''; d.publisher = pub.lastChild.value = b.publisher || ''; fillBooks(); later(); };
  const sel = h('select', { id: 'f-pick', onchange: async () => {
    const v = sel.value; if (v === '+direct') { setBook({}, true); return title.lastChild.focus(); }
    if (v !== '+new') return setBook(bookOf(v) || {});
    fillBooks(); const b = await editBook(null, d.direct ? { title: d.book, author: d.author, publisher: d.publisher } : null); if (b) setBook(b);
  } });
  const fillBooks = bookMenu = () => {
    const b = picked(); if (b) d.bookId = b.id; else if (d.book) d.direct = true;   // 서재에 없는 제목이 들어오면 직접 입력으로 보여 준다
    const o = (v, t) => h('option', { value: v }, t);
    sel.replaceChildren(o('', '나중에 꽂기'), ...bookOptions(), o('+new', '+ 새 책 추가하기'), o('+direct', '직접 입력'));
    sel.value = d.direct ? '+direct' : b ? b.id : ''; title.hidden = !d.direct; who.hidden = !d.direct && !b;
  };
  { const b = picked(); if (b && !d.edit && !d.bookId) setBook(b); else fillBooks(); }
  const take = s => { const r = parseShared(s); d.text = ta.value = r.text; if (r.title && !d.edit) { setBook(r); const b = picked(true); if (b) setBook(b); } if (r.url) d.url = r.url; later(); };
  ta.addEventListener('paste', e => { const s = e.clipboardData.getData('text/plain'); if (!ta.value.trim() && s) { e.preventDefault(); take(s); } });
  const paste = h('button', { class: 'b q', type: 'button', onclick: async () => { try { const s = await navigator.clipboard.readText(); if (s) take(s); } catch (e) { ta.focus(); toast('글 칸을 길게 눌러 붙여넣어 주세요'); } } }, '복사한 글 붙여넣기');
  const scenes = h('div', { class: 'scenes' }), press = () => { const on = st.scene === 'photo' ? 'photo:' + st.photoId : st.scene; [...scenes.children].forEach(c => c.setAttribute('aria-pressed', String(c._id === on))); drop.hidden = st.scene !== 'photo' || !kept.has(st.photoId); };
  // 내 사진: 한 번 넣으면 이 기기에 남아 배경 목록에 계속 보인다
  const kept = new Set(), tileOf = id => [...scenes.children].find(c => c._id === 'photo:' + id);
  const addTile = async (id, thumb, blob) => { if (tileOf(id)) return; const c = h('canvas', { width: 128, height: 160 }), b = h('button', { type: 'button', onclick: () => usePhoto(id, blob) }, c, '내 사진'); b._id = 'photo:' + id; up.before(b); try { const i = await loadImg(thumb), k = Math.max(128 / i.width, 160 / i.height); c.getContext('2d').drawImage(i, (128 - i.width * k) / 2, (160 - i.height * k) / 2, i.width * k, i.height * k); } catch (e) {} };
  const keep = async (id, blob, thumb) => { try { await Store.keepPhoto(id, blob, thumb); kept.add(id); } catch (e) { toast('사진을 목록에 남겨 두지 못했어요. ' + e.message, 6000); } };
  const usePhoto = (id, blob) => ready = (async n => { try { const b = blob || await Store.photo(id); if (!b) throw new Error('이 기기에서 사진을 찾지 못했어요.'); const i = await loadImg(b); if (n !== turn) return; photo = i; photoBlob = b; st.scene = 'photo'; st.photoId = id; press(); later(); } catch (e) { toast(e.message); } })(++turn);
  const drop = h('button', { class: 'b q', type: 'button', hidden: true, style: 'margin-top:8px', onclick: async () => {
    const id = st.photoId; if (!await ask('이 사진을 목록에서 뺄까요?', '이 사진으로 이미 만든 이미지는 그대로 있어요.', '빼기')) return;
    try { await Store.dropPhoto(id); } catch (e) { return toast(e.message, 6000); }
    kept.delete(id); if (id !== own) { const b = tileOf(id); if (b) b.remove(); if (st.photoId === id && st.scene === 'photo') { turn++; st.scene = SCENES[0].id; delete st.photoId; } } press(); later();
  } }, '고른 사진 목록에서 빼기');
  const minis = [];
  SCENES.forEach(s => { const c = h('canvas', { width: 128, height: 160 }); const b = h('button', { type: 'button', onclick: () => { turn++; if (st.scene === s.id) st.seed = Math.random() * 999 + 1 | 0; st.scene = s.id; press(); mini(); later(); } }, c, s.name); b._id = s.id; const mini = () => drawScene(c.getContext('2d'), 128, 160, s.id, st.seed); minis.push(mini); scenes.append(b); });
  const pick = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => { const file = pick.files[0]; if (!file) return; pick.value = ''; const n = ++turn; ready = (async () => { try { const i = await loadImg(file), b = await shrink(i, 1920, .88), th = await shrink(i, 320, .8), id = await Store.photoId(b); await keep(id, b, th); addTile(id, th, b); if (n !== turn) return; if (!st.dim) { st.dim = .3; dim.value = .3; } await usePhoto(id, b); } catch (e) { toast(e.message); } })(); } });
  const up = h('button', { type: 'button', onclick: () => pick.click() }, h('span', { class: 'up' }, '+'), '사진 추가'); up._id = '+'; scenes.append(up); press();
  const range = (k, label, min, max, step) => { const i = h('input', { type: 'range', id: 'f-' + k, min, max, step, value: st[k], oninput: () => { st[k] = +i.value; later(); } }); return [i, h('label', {}, label, i)]; };
  const [dim, dimL] = range('dim', '글자 뒤 가리기', 0, .75, .05), [, sizeL] = range('size', '글자 크기', .6, 2.4, .05);
  const S = (k, l, o) => seg(l, o, () => st[k], v => { st[k] = v; later(); });
  const noPhoto = e => { toast('배경 사진을 불러오지 못했어요. ' + e.message, 6000); if (st.scene === 'photo') { st.scene = SCENES[0].id; delete st.photoId; press(); } };
  let ready = (async n => {
    try { (await Store.photos()).forEach(x => { kept.add(x.id); addTile(x.id, x.thumb); }); } catch (e) {}
    try {
      let b = null, id = st.photoId;
      if (d.needPhoto) { b = (await getFile({ id: d.edit }, 'photo')).blob; id = own = await Store.photoId(b); }
      else if (st.scene === 'photo') { b = await Store.photo(id); if (!b) throw new Error('이 기기에서 사진을 찾지 못했어요.'); }
      if (b) { const i = await loadImg(b); if (own) addTile(id, await shrink(i, 320, .8), b); if (n === turn) { photo = i; photoBlob = b; st.photoId = id; } }
    } catch (e) { if (n === turn) noPhoto(e); }
    press();
  })(turn);
  // 화면을 먼저 띄우고, 큰 미리보기 다음에 배경 견본을 한 장씩 그린다
  const next = () => { const m = minis.shift(); if (m && cv.isConnected) { m(); setTimeout(next, 16); } };
  ready.then(() => setTimeout(() => draw().finally(() => photosReady.then(() => setTimeout(next, 16))), 30));
  const save = kind => async e => {
    if (!d.text.trim()) { toast('구절을 먼저 넣어 주세요'); return ta.focus(); }
    await busy(e.currentTarget, '꽂는 중…', async () => {
      await ready; const item = { id: d.edit || d.id, kind, text: d.text.trim(), page: d.page, url: d.url || '' }, blobs = {}; let late = null, again = null; const p = { item, book: { id: (picked() || {}).id, title: d.book.trim() || INBOX, author: d.author, publisher: d.publisher } };
      if (kind === 'card') {
        clearTimeout(t); const { photoId, ...look } = st, q = info(), ph = photo; let c = made && made.ph === ph && made.key === keyOf() ? made.c : null;
        if (!c) { c = document.createElement('canvas'); const r = await drawCard(c, look, q, ph, 150); if (!r.ok) { late = r.late; again = async () => { const c = document.createElement('canvas'); return (await drawCard(c, look, q, ph, 5000)).ok ? { data: jpeg(c, .93), thumb: await shrink(c, 520, .82) } : null; }; } }
        const mine = labelOf(q), home = picked() || bookNamed(d.book, d.author), base = labelOf(home || {});   // 책의 값과 다르게 적은 칸만 '직접 고친 것'으로 남긴다. 책에 비어 있던 작가·출판사는 여기 적은 값으로 채워지므로 자동이다
        look.meta = { ...mine, own: home ? LABEL.filter(k => mine[k] !== base[k] && !(d.from && mine[k] === d.from[k]) && !(k !== 'title' && !base[k])) : [] };
        item.style = look; item.mime = 'image/jpeg'; item.name = ''; blobs.data = jpeg(c, .93); blobs.thumb = await shrink(c, 520, .82); if (look.scene === 'photo' && photoBlob) { if (photoId !== own) blobs.photo = photoBlob; if (!kept.has(photoId)) await keep(photoId, photoBlob, await shrink(ph, 320, .8)); } }
      else { item.mime = 'text/plain'; blobs.data = new Blob([item.text]); }
      const r = await commit(d.edit ? 'update' : 'add', p, blobs); ls.set('style', { ...st }); if (!d.edit) ls.set('draft', null); draft = null; toast(`『${r.book.title}』에 꽂았어요`); go({ v: 'book', id: r.book.id }, true); if (late) refont(item, late, again);
    });
  };
  return [h('div', { class: 'pad' }, h('div', { class: 'top' }, h('button', { class: 'b q', onclick: () => { const e = d.edit; if (!e) ls.set('draft', null); draft = null; go(e ? { v: 'item', id: e } : { v: 'home' }, true); } }, '그만두기')),
    h('div', { class: 'studio' }, h('div', { class: 'pv' }, cv), h('div', { class: 'side' }, h('div', {}, h('label', { for: 'f-text' }, '구절'), ta), d.edit ? null : h('div', { class: 'row' }, paste, h('button', { class: 'b q', type: 'button', onclick: () => chooseFiles((picked(d.direct) || {}).id, 'image/*') }, '이미지 파일 그대로 담기')), h('label', {}, '책', sel), title, who, h('div', { class: 'two' }, f('page', '쪽수'), h('span')),
      h('div', {}, h('label', {}, '배경 (한 번 더 누르면 다른 풍경)'), scenes, drop, pick), h('label', {}, '글꼴', h('select', { id: 'f-font', onchange: e => { st.font = e.target.value; later(); } }, FONTS.map(x => h('option', { value: x.id, selected: x.id === st.font }, x.name)))),
      S('ratio', '크기', Object.keys(RATIOS).map(r => [r, r])), S('align', '정렬', [['left', '왼쪽'], ['center', '가운데']]), S('pos', '글 위치', [['top', '위'], ['middle', '가운데'], ['bottom', '아래']]), S('ink', '글자색', [['auto', '자동'], ['light', '밝게'], ['dark', '어둡게']]), sizeL, dimL))),
  h('div', { class: 'save' }, h('div', { class: 'row pad' }, d.edit && d.kind === 'card' ? null : h('button', { class: 'b q', onclick: save('text') }, '글만 담기'), h('button', { class: 'b', onclick: save('card') }, '이미지로 담기')))];
}

// ── 책 정보를 따라가는 이미지: 책의 제목·작가·출판사를 바꾸면, 그대로 쓴 칸만 이미지에서도 바뀐다
// style.meta = 이미지에 찍힌 값과 직접 고친 칸(own). style.was = 그 기록이 없는 예전 이미지에서, 책을 고치기 전의 값
const LABEL = ['title', 'author', 'publisher'], labelOf = b => Object.fromEntries(LABEL.map(k => [k, k === 'title' && b.title === INBOX ? '' : String(b[k] || '').trim()]));
const sameLabel = (a, b) => LABEL.every(k => a[k] === b[k]);
const labelNow = it => { const m = it.style.meta, b = labelOf(bookOf(it.book)); if (m) (m.own || []).forEach(k => { b[k] = m[k]; }); return b; };
const behind = it => it.kind === 'card' && it.style && bookOf(it.book) && (it.style.was || (it.style.meta && !sameLabel(it.style.meta, labelNow(it))));
// 아래쪽 제목·작가 줄이 같은 그림인지 본다. 작은 칸으로 나눠 밝기를 견주므로 JPEG 잡티는 넘어가고 글자가 다르면 걸린다
function sameFoot(a, b) {
  const w = a.width, H = a.height, y = Math.round(H - w * .075 - 112), n = 12; if ((b.naturalWidth || b.width) !== w || (b.naturalHeight || b.height) !== H) return false;
  const px = s => { const c = document.createElement('canvas'); c.width = w; c.height = H - y; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(s, 0, -y); return g.getImageData(0, 0, w, H - y).data; }, p = px(a), q = px(b);
  for (let v = 0; v + n <= H - y; v += n) for (let u = 0; u + n <= w; u += n) { let d = 0; for (let j = v; j < v + n; j++) for (let i = u; i < u + n; i++) { const k = (j * w + i) * 4; d += Math.abs(p[k] + p[k + 1] + p[k + 2] - q[k] - q[k + 1] - q[k + 2]); } if (d / (n * n * 3) > FOOT) return false; }
  return true;
}
const FOOT = 7;   // 재 보니 같은 글자는 3 이하, 한 글자만 달라도 13 이상이다
async function relabel(it) {   // 돌려주는 값: 새로 그렸으면 'done', 직접 고친 것으로 보여 두었으면 'kept'
  const { meta, was, ...st } = oldSize(it.style, it.text), now = labelNow(it), id = it.id, mark = () => { const i = itemOf(id); return i && bookOf(i.book) && JSON.stringify([i.text, i.page, i.style, i.upd, labelNow(i)]); }, old = mark();
  const save = async (style, blobs) => { if (mark() !== old) return ''; await commit('update', { item: { id, style } }, blobs); return blobs ? 'done' : 'same'; };
  if (it.more || (st.scene === 'photo' && !it.photo)) { await save(st); return 'kept'; }
  const ph = st.scene === 'photo' ? await loadImg((await getFile(it, 'photo')).blob) : null;
  const paint = async q => { const c = document.createElement('canvas'), r = await drawCard(c, st, { text: it.text, page: it.page, ...q }, ph, 8000); if (!r.ok) throw new Error('글꼴을 받지 못했어요.'); return c; };
  if (was && !sameFoot(await paint(was), await loadImg((await getFile(it)).blob))) return await save(st) && 'kept';
  const style = { ...st, meta: { ...now, own: (meta && meta.own) || [] } };
  if (was && sameLabel(was, now)) return save(style);
  const c = await paint(now); return save(style, { data: jpeg(c, .93), thumb: await shrink(c, 520, .82) });
}
const passed = new Set(); let following = false;   // passed: 이번에는 바꾸지 못해 다음에 열 때 다시 할 것
addEventListener('online', () => { passed.clear(); follow(); });
async function follow() {
  if (following || !cfg.pw) return; following = true;
  const keyOf = it => it.id + JSON.stringify(labelNow(it)), todo = () => db.items.filter(i => behind(i) && !passed.has(keyOf(i)) && !(draft && draft.edit === i.id));
  const run = async () => {
    const n = { done: 0, kept: 0, fail: 0, pc: 0 }; let a;
    while (cfg.pw && (a = todo()).length) {
      const it = a[0], key = keyOf(it);
      if (WEB && it.style.scene !== 'photo' && !SCENES.some(s => s.id === it.style.scene)) { passed.add(key); n.pc++; continue; }   // 폰용에는 없는 배경. 여기서 그리면 배경이 바뀐다
      toast(`이미지에 바뀐 책 정보를 넣는 중… ${a.length}개 남음`, 60000);
      try { const r = await relabel(it); if (n[r] != null) n[r]++; } catch (e) { passed.add(key); n.fail++; }
      await new Promise(r => setTimeout(r, 30));
    }
    const m = [n.done && `이미지 ${n.done}개에 바뀐 책 정보를 넣었어요.`, n.kept && `${n.kept}개는 직접 고친 이미지로 보여 그대로 두었어요.`, n.pc && `${n.pc}개는 폰에 없는 배경이라 PC에서 서재를 열 때 바뀌어요.`, n.fail && `${n.fail}개는 지금 바꾸지 못해 다음에 열 때 다시 할게요.`].filter(Boolean);
    if (m.length) toast(m.join(' '), 7000); else document.getElementById('toast').hidden = true;
  };
  try { if (todo().length) await (navigator.locks ? navigator.locks.request('seojae-follow', { ifAvailable: true }, l => l && run()) : run()); } catch (e) {} finally { following = false; }
}
// 책을 고친 직후: 무엇이 찍혔는지 기록이 없는 예전 이미지에 고치기 전 값을 적어 둔다. 그래야 중간에 닫거나 다른 기기에서 열어도 이어진다
async function noteOld(id, was) { for (const it of db.items.filter(i => i.book === id && i.kind === 'card' && i.style && !i.style.meta && !i.style.was)) await commit('update', { item: { id: it.id, style: { ...it.style, was } } }); }

// ── 대화상자
function modal(build) { return new Promise(ok => { const dlg = h('dialog', {}); let res = null; const done = v => { res = v; dlg.close(); }; dlg.append(build(done)); dlg.onclose = () => { dlg.remove(); ok(res); }; document.body.append(dlg); dlg.showModal(); }); }
const ask = (t, m, yes) => modal(done => h('form', { onsubmit: e => { e.preventDefault(); done(true); } }, h('h2', {}, t), h('p', { class: 'note' }, m), h('div', { class: 'row' }, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'b q', onclick: () => done(false) }, '취소'), h('button', { class: 'b' }, yes))));
const pickBook = t => modal(done => {
  const sel = h('select', { id: 'pick', onchange: async () => { if (sel.value !== '+new') return; sel.value = ''; const b = await editBook(); if (b) { fill(); sel.value = b.id; } } });
  const fill = () => sel.replaceChildren(h('option', { value: '' }, '나중에 꽂기'), ...bookOptions(), h('option', { value: '+new' }, '+ 새 책 추가하기'));
  fill(); sel.value = (shelfBooks()[0] || {}).id || '';   // 마지막으로 꽂은 책을 미리 골라 둔다
  return h('form', { onsubmit: e => { e.preventDefault(); done(sel.value ? { id: sel.value } : { title: INBOX }); } }, h('h2', {}, t), h('label', {}, '책', sel), h('div', { class: 'row' }, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'b q', onclick: () => done(null) }, '취소'), h('button', { class: 'b' }, '꽂기'))); });
async function deleteBook(b, btn) {
  const n = db.items.filter(i => i.book === b.id).length;
  if (await ask(`『${b.title}』을(를) 삭제할까요?`, n ? `안에 꽂힌 기록 ${n}개도 함께 구글 드라이브 휴지통으로 가요.` : '빈 책이에요.', '삭제')) busy(btn, '삭제 중…', async () => { await commit('removeBook', { id: b.id }); go({ v: 'home' }, true); });
}
function editBook(b, init) {   // init: 새 책 창에 미리 채울 값. 저장하면 그 책을 돌려준다
  init = b || init || {};
  let c = b ? b.color || 0 : db.books.length % COLORS.length;
  return modal(done => { const T = h('input', { id: 'b-title', required: true, value: init.title || '' }), A = h('input', { id: 'b-author', value: init.author || '' }), P = h('input', { id: 'b-pub', value: init.publisher || '' }), go1 = h('button', { class: 'b' }, b ? '저장' : '꽂기');
    const cols = h('div', { class: 'cols' }, COLORS.map((x, i) => h('button', { type: 'button', style: `--c:${x[0]}`, 'aria-label': `책등 색 ${i + 1}`, 'aria-pressed': String(i === c), onclick: e => { c = i; [...cols.children].forEach((n, j) => n.setAttribute('aria-pressed', String(j === i))); } })));
    return h('form', { onsubmit: e => { e.preventDefault(); if (!T.value.trim()) return; busy(go1, '저장 중…', async () => { const was = b && labelOf(bookOf(b.id) || b), r = await commit('book', { book: { id: b && b.id, title: T.value.trim(), author: A.value, publisher: P.value, color: c } }); if (b && r.book && !sameLabel(was, labelOf(r.book))) await noteOld(r.book.id, was); done(r.book); if (state.v !== 'studio') render(); }); } }, h('h2', {}, b ? '책 수정' : '새 책 꽂기'), h('label', {}, '제목', T), h('label', {}, '작가', A), h('label', {}, '출판사', P), h('div', {}, h('label', { style: 'margin-bottom:6px' }, '책등 색'), cols),
      h('div', { class: 'row' }, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'b q', onclick: () => done(0) }, '취소'), go1)); });
}

// ── 연결
async function saveCfg() { ls.set('cfg', cfg); if (EXT) await chrome.storage.local.set({ cfg }); }
const pack = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unpack = s => { try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; } };
// 연결은 먼저 확인하고 바꾼다. 다른 서재로 바뀌는 경우에는 이 기기의 것을 지우기 전에 묻는다
async function connect(c) {
  const r = await Store.call('list', {}, c), v = await Store.view();
  if (v.folder && r.folder !== v.folder) {
    if (!await ask('다른 서재로 바꿀까요?', v.pending ? `지금 서재에 아직 보내지 않은 것이 ${v.pending}개 있어요. 바꾸면 그것과 배경에 넣어 둔 내 사진 목록은 사라져요.` : '지금 연결된 서재와 다른 서재예요. 드라이브에 있는 것은 그대로 남고, 이 기기의 배경에 넣어 둔 내 사진 목록은 지워져요.', '바꾸기')) throw new Error('연결을 바꾸지 않았어요.');
    await Store.reset();
  }
  cfg = c; await Store.adopt(r); await saveCfg(); lastPull = Date.now(); try { navigator.storage.persist(); } catch (e) {} Store.emit('cfg');
}
function setup(msg) {
  pillEl.hidden = true;
  const U = h('input', { id: 's-url', type: 'url', value: cfg.url, placeholder: 'https://script.google.com/macros/s/…/exec', oninput: () => { const m = U.value.match(/#c=([\w-]+)/), c = m && unpack(m[1]); if (c && c.pw) { U.value = c.url; P.value = c.pw; } } }), P = h('input', { id: 's-pw', type: 'password', autocomplete: 'current-password', required: true, value: cfg.pw }), btn = h('button', { class: 'b' }, '서재 열기'), er = h('p', { class: 'err' }, msg || '');
  $app.replaceChildren(h('form', { class: 'setup', onsubmit: async e => { e.preventDefault(); er.textContent = ''; const u = U.value.trim(); if (!GAS && !okUrl(u)) { er.textContent = '주소는 https://script.google.com/ 으로 시작하고 /exec 로 끝나야 해요.'; return; }
    btn.disabled = true; btn.textContent = '여는 중…'; try { await connect({ url: u, pw: P.value.trim() }); start(true); } catch (x) { er.textContent = x.message; btn.disabled = false; btn.textContent = '서재 열기'; } } },
  h('h1', {}, '서재'), h('p', {}, GAS ? '설치할 때 정한 비밀번호를 넣어 주세요. 이 기기에서는 한 번만 넣으면 돼요.' : '구글에서 배포한 웹 앱 주소와 비밀번호를 넣어 주세요. PC에서 복사한 연결 주소를 주소 칸에 붙여넣으면 둘 다 채워져요.'), GAS ? null : h('label', {}, '웹 앱 주소', U), h('label', {}, '비밀번호', P), er, btn));
}
// 안드로이드 HTTP Shortcuts 앱이 읽는 설정 파일 (형식 90). 바로 저장하지 않고, 공유한 글을 채운 담기 화면을 연다. 글은 # 뒤에 실어 서버로 가지 않는다
function shareSetup(page) {
  const v = 'b0a5b7e2-3f0c-4a51-9c0e-5d1f6a7c8e01';
  return JSON.stringify({ version: 90, compatibilityVersion: 90, categories: [{ id: 'b0a5b7e2-3f0c-4a51-9c0e-5d1f6a7c8e02', name: '서재', layoutType: 'linear_list', shortcuts: [{ id: 'b0a5b7e2-3f0c-4a51-9c0e-5d1f6a7c8e03', name: '서재에 담기', iconName: 'flat_color_star', executionType: 'browser', url: `${page}#t={{${v}}}`, launcherShortcut: true }] }],
    variables: [{ id: v, key: 'seojae_text', type: 'constant', value: '', isShareText: true, urlEncode: true }] }, null, 1);
}
const sharedText = hash => { const m = hash.match(/(?:^#?|&)t=([^&]*)/); if (!m) return ''; try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } };
function settings() {
  const base = GAS ? gasUrl : cfg.url, page = WEB ? location.origin + location.pathname : PHONE || base;
  return h('div', { class: 'pad', style: 'max-width:720px' }, h('div', { class: 'top' }, back()), h('div', { class: 'side', style: 'gap:26px;padding-bottom:60px' }, h('h2', {}, '설정'),
    h('div', {}, h('b', {}, '구글 드라이브'), h('p', { class: 'note' }, '책마다 폴더가 하나씩 있고, 그 안에 이미지 · HTML · 글 폴더로 나뉘어 파일이 그대로 들어 있어요. 드라이브에서 직접 옮기거나 지우면 서재 목록과 어긋나니 정리는 여기서 해 주세요.'), db.folder ? h('p', { style: 'margin-top:8px' }, h('a', { href: 'https://drive.google.com/drive/folders/' + db.folder, target: '_blank', rel: 'noreferrer', style: 'color:inherit' }, '드라이브 폴더 열기')) : null),
    h('div', {}, h('b', {}, '다른 기기에서 열기'), h('p', { class: 'note' }, '이 주소를 폰으로 보내 열면 비밀번호 없이 바로 연결돼요. 비밀번호가 들어 있는 주소라서 나에게만 보내세요.'), base ? h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'b q', onclick: () => copy(page + '#c=' + pack({ url: base, pw: cfg.pw })) }, '연결 주소 복사')) : null),
    h('div', {}, h('b', {}, '갤럭시 공유 메뉴'), h('p', { class: 'note' }, (WEB ? '홈 화면에 설치하면 공유 목록에 서재가 바로 나와요. 공유 목록에 서재가 안 보일 때만 아래 방법을 쓰세요. ' : '') + 'HTTP Shortcuts 앱의 가져오기에서 이 파일을 고르면 설정이 끝나요. 글을 공유하면 담기 화면이 열리고, 책을 정해 저장하면 돼요. 예전에 받은 파일로 설정했다면 다시 받아 가져오세요.'), base ? h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'b q', id: 'hs', onclick: () => download({ blob: new Blob([shareSetup(page)], { type: 'application/json' }), name: 'seojae-share.json' }) }, '공유 설정 파일 받기')) : null),
    h('div', {}, h('b', {}, '이 기기'), h('p', { class: 'note' }, (db.pending ? `아직 드라이브로 보내지 않은 것이 ${db.pending}개 있어요. 브라우저 데이터를 지우면 사라지니 먼저 보내 주세요.` : '모두 드라이브에 저장되어 있어요.') + (lastErr ? ' ' + lastErr : '')), h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'b q', onclick: e => busy(e.currentTarget, '맞추는 중…', async () => { if (await kick(true, true)) { await Store.dropCache(); toast('드라이브와 맞췄어요'); if (state.v === 'settings') render(); } }) }, '지금 동기화'), h('button', { class: 'b q bad', onclick: async () => { if (await ask('연결을 끊을까요?', db.pending ? `아직 드라이브로 보내지 않은 것이 ${db.pending}개 있어요. 끊으면 그것과 배경에 넣어 둔 내 사진 목록은 사라져요.` : '이 기기에서만 로그아웃돼요. 드라이브에 저장한 것은 그대로 있고, 이 기기의 배경에 넣어 둔 내 사진 목록은 지워져요.', '끊기')) { cfg.pw = ''; ls.set('draft', null); await saveCfg(); await Store.reset(); Store.emit('cfg'); await refresh(); render(); } } }, '연결 끊기')))));
}

// ── 밖에서 들어온 것 받기: 확장 프로그램, 폰 공유, 끌어다 놓기, 붙여넣기
let incoming = null;
function receive(p) { if (!p) return; incoming = p; if (cfg.pw && (GAS || cfg.url)) { const x = incoming; incoming = null; if (x.files && x.files.length) importFiles(x.files); else if (x.text) { const s = parseShared(x.text); compose({ text: s.text, title: s.title || x.title, author: s.author || x.author, url: s.url || x.url }); } } }
const drag = e => [...(e.dataTransfer ? e.dataTransfer.types : [])].some(t => t === 'Files' || t === 'text/plain');
document.addEventListener('dragover', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || !drag(e)) return; e.preventDefault(); document.body.classList.add('drop'); });
['dragleave', 'drop', 'dragend'].forEach(n => document.addEventListener(n, e => { if (n !== 'dragleave' || !e.relatedTarget) document.body.classList.remove('drop'); }));
document.addEventListener('drop', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || !drag(e)) return; e.preventDefault(); if (!cfg.pw) return; const fs = [...e.dataTransfer.files], bid = state.v === 'book' ? state.id : null; if (fs.length) importFiles(fs, bid); else { const t = e.dataTransfer.getData('text/plain'); if (t) receive({ text: t }); } });
document.addEventListener('paste', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || document.querySelector('dialog') || !cfg.pw || state.v === 'studio') return; const fs = [...e.clipboardData.files]; if (fs.length) return importFiles(fs, state.v === 'book' ? state.id : null); const t = e.clipboardData.getData('text/plain'); if (t.trim()) receive({ text: t }); });

let gasUrl = '';
let link = null;
// 다른 탭이 저장소를 붙잡고 있으면 끝없이 기다리게 된다. 빈 화면 대신 까닭을 알리고, 풀리면 저절로 이어서 연다
function stuck(msg) { $app.replaceChildren(h('div', { class: 'setup' }, h('h1', {}, '서재'), h('p', {}, msg), h('button', { class: 'b', onclick: () => GAS ? start() : location.reload() }, '다시 열기'))); }
async function local(fn) {
  const t = setTimeout(stuck, 4000, '이 기기의 저장소가 응답하지 않아 기다리고 있어요. 열려 있는 다른 서재 탭이나 창을 모두 닫고 다시 열어 주세요. 브라우저 데이터는 지우지 마세요.');
  try { await fn(); return true; } catch (e) { stuck('이 기기의 저장소를 열지 못했어요. ' + (e && e.message || e)); return false; } finally { clearTimeout(t); }
}
async function start(fresh) {
  fontCss(); const old = ls.get('db'); if (old && !await local(() => Store.seed(old))) return; if (old) { ls.set('db', null); try { indexedDB.deleteDatabase('seojae'); } catch (e) {} }   // 예전 버전에서 넘어온 기기
  if (link) { const n = link; link = null; $app.replaceChildren(h('div', { class: 'setup' }, h('h1', {}, '서재'), h('p', {}, '연결하는 중이에요.'))); try { await connect(n); fresh = true; } catch (e) { if (!cfg.pw) { cfg.url = n.url; return setup(e.message); } toast(e.message, 6000); } }
  if (!cfg.pw || (!GAS && !cfg.url)) return setup();
  if (!await local(refresh)) return; go({ v: 'home' }, true); const x = incoming; incoming = null; receive(x);
  kick(!fresh, true);
}
(async function boot() {
  cfg = { ...cfg, ...(ls.get('cfg') || {}) };
  if (EXT) { const o = await chrome.storage.local.get('cfg'); if (o.cfg) cfg = o.cfg; }
  let hashStr = location.hash.slice(1), par = Object.fromEntries(new URLSearchParams(location.search));
  if (GAS) await new Promise(ok => { google.script.url.getLocation(l => { hashStr = l.hash || ''; par = l.parameter || {}; ok(); }); setTimeout(ok, 3000); });
  const m = hashStr.match(/(?:^|&)c=([\w-]+)/), c = m && unpack(m[1]);
  if (c && c.pw) { const n = { url: c.url || cfg.url, pw: c.pw }; if (GAS) gasUrl = c.url || ''; else history.replaceState(null, '', location.pathname); if ((GAS || okUrl(n.url)) && (n.pw !== cfg.pw || (!GAS && n.url !== cfg.url))) link = n; }
  if (GAS && !gasUrl) google.script.run.withSuccessHandler(u => gasUrl = u || '').webUrl();
  if (par.shared && 'caches' in window) try { const k = await caches.open('shared'), meta = await k.match('meta'); if (meta) { const s = await meta.json(), files = []; for (let i = 0; i < s.files.length; i++) { const r = await k.match('file' + i); if (r) files.push(new File([await r.blob()], s.files[i].name, { type: s.files[i].type })); } await caches.delete('shared'); incoming = { files, text: [s.text, s.url].filter(Boolean).join('\n'), title: '' }; } } catch (e) {}
  else if (par.text) incoming = { text: par.text };
  const st = sharedText(hashStr); if (st) { incoming = { text: st }; if (!GAS) history.replaceState(null, '', location.pathname); }
  if (WEB) addEventListener('hashchange', () => { const t = sharedText(location.hash); if (t) { history.replaceState(null, '', location.pathname); receive({ text: t }); } });   // 이미 열려 있는 서재로 공유했을 때
  if (par.shared || par.text) try { if (!GAS) history.replaceState(null, '', location.pathname); } catch (e) {}
  if (EXT) { const pull = async () => { const o = await chrome.storage.session.get('pending'); if (o.pending) { await chrome.storage.session.remove('pending'); receive(o.pending); } }; const o = await chrome.storage.session.get('pending'); if (o.pending) { await chrome.storage.session.remove('pending'); incoming = o.pending; }
    chrome.storage.session.onChanged.addListener(ch => { if (ch.pending && ch.pending.newValue) pull(); });
  }
  if (WEB && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  start();
})();
