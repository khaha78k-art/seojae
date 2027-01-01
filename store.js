/* 서재 저장소: 모든 것을 먼저 이 기기에 저장하고, 구글 드라이브로는 뒤에서 보낸다.
   화면(app.js)과 확장의 뒤쪽 일꾼(bg.js)이 같은 저장소를 함께 쓴다.
     kv.base  마지막으로 받아 온 드라이브 쪽 목록
     q        아직 보내지 않은 일 (순서대로)
     kv.mine:… 배경으로 넣어 둔 내 사진의 견본 (원본은 b의 같은 열쇠. m에 적지 않아서 저절로 비워지지 않는다)
     b        이미지·글 원본. 열쇠는 드라이브 파일 id, 아직 안 보낸 것은 "local:…"
     m        받아 둔 원본의 크기와 날짜 (너무 커지면 오래된 것부터 비운다)
   화면에 보이는 목록 = base 위에 q를 차례로 얹은 것 */
var Store = (function () {
  var API = 2, INBOX = '아직 안 꽂은 글', LIMIT = 400e6, STORES = ['kv', 'q', 'b', 'm'];
  var uid = function () { return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2); };
  var norm = function (s) { return String(s || '').toLowerCase().replace(/[\s\[\](){}<>:·.,'"!?~\-]/g, ''); };
  var S = { transport: null, onchange: null, durable: true };

  // ── IndexedDB. 못 쓰는 환경이면 메모리로 대신하고 durable = false
  var dbp = null, mem = null, memN = 0;
  function open() {
    if (mem) return Promise.resolve(null);
    return dbp || (dbp = new Promise(function (ok) {
      var fail = function () { mem = { kv: new Map(), q: new Map(), b: new Map(), m: new Map() }; S.durable = false; ok(null); };
      try {
        var r = indexedDB.open('seojae2', 1);
        r.onupgradeneeded = function () { STORES.forEach(function (s) { r.result.createObjectStore(s, s === 'q' ? { keyPath: 'n', autoIncrement: true } : undefined); }); };
        r.onsuccess = function () { var d = r.result; d.onclose = function () { dbp = null; }; d.onversionchange = function () { d.close(); dbp = null; }; ok(d); };
        r.onerror = fail;
      } catch (e) { fail(); }
    }));
  }
  async function tx(names, mode, fn) {
    for (var again = 0; ; again++) {
      var d = await open();
      try {
        return await new Promise(function (ok, no) {
          var t = d.transaction(names, mode), get = fn(t);
          t.oncomplete = function () { ok(get()); };
          t.onabort = t.onerror = function () { no(t.error || new Error('기기 저장소 오류')); };
        });
      } catch (e) {
        if (again || !/InvalidState|UnknownError/.test(e.name)) throw e.name === 'QuotaExceededError' ? new Error('이 기기의 저장 공간이 부족해서 담지 못했어요.') : e;
        dbp = null;   // 폰이 잠든 사이 연결이 끊긴 경우: 다시 열어 한 번 더
      }
    }
  }
  async function get(s, k) {
    await open(); if (mem) return mem[s].get(k);
    return tx([s], 'readonly', function (t) { var r = t.objectStore(s).get(k); return function () { return r.result; }; });
  }
  async function all(s) {
    await open(); if (mem) return Array.from(mem[s].values());
    return tx([s], 'readonly', function (t) { var r = t.objectStore(s).getAll(); return function () { return r.result; }; });
  }
  // 여러 변경을 한 번에: 전부 되거나 전부 안 되거나
  async function batch(list) {
    await open();
    if (mem) { list.forEach(function (x) { var m = mem[x.s]; if (x.clear) m.clear(); else if (x.del !== undefined) m.delete(x.del); else if (x.s === 'q') { x.v.n = x.v.n || ++memN; m.set(x.v.n, x.v); } else m.set(x.k, x.v); }); return; }
    return tx(STORES, 'readwrite', function (t) {
      list.forEach(function (x) { var o = t.objectStore(x.s); if (x.clear) o.clear(); else if (x.del !== undefined) o.delete(x.del); else if (x.k === undefined) o.put(x.v); else o.put(x.v, x.k); });
      return function () {};
    });
  }

  // ── 여러 창과 확장이 동시에 보내지 않도록 한 줄로 세운다
  var chain = Promise.resolve();
  function lock(fn) {
    if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('seojae', fn);
    var r = chain.then(fn); chain = r.catch(function () {}); return r;
  }
  var bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('seojae') : null;
  if (bc) bc.onmessage = function (e) { if (S.onchange) S.onchange(e.data); };
  function emit(what) { try { if (bc) bc.postMessage(what || 'data'); } catch (e) {} if (!what && S.onchange) S.onchange('data'); }

  // ── 화면에 보일 목록 만들기
  var empty = function () { return { books: [], items: [], folder: '', alias: {} }; };
  async function getBase() { return (await get('kv', 'base')) || empty(); }
  function findBook(v, b) {
    var id = v.alias[b.id] || b.id, hit = id && v.books.find(function (x) { return x.id === id; }), same;
    if (hit || !b.title) return hit || null;
    same = v.books.filter(function (x) { return norm(x.title) === norm(b.title); });   // 같은 제목이 여럿이면 작가까지 같은 책 먼저
    return same.find(function (x) { return b.author && norm(x.author) === norm(b.author); }) || same[0] || null;
  }
  function putBook(v, b, at, dup) {  // 서버의 bookFor_와 같은 규칙. dup: 제목이 같아도 따로 꽂는 책
    var i = v.books.indexOf(findBook(v, dup ? { id: b.id } : b)), h;
    if (i < 0) { h = { id: b.id, title: b.title, author: b.author || '', publisher: b.publisher || '', color: b.color != null ? b.color : v.books.length % 9, at: at }; v.books.push(h); return h; }
    h = v.books[i] = Object.assign({}, v.books[i]); if (b.id && h.id !== b.id) v.alias[b.id] = h.id;
    if (!h.author && b.author) h.author = b.author; if (!h.publisher && b.publisher) h.publisher = b.publisher; return h;
  }
  function fill(t, op) {
    var i = op.item, f = op.files || {};
    ['kind', 'mime', 'name', 'page', 'url', 'style'].forEach(function (k) { if (i[k] != null) t[k] = i[k]; });
    if (i.text != null) { t.text = i.text.slice(0, 3000); t.more = i.text.length > 3000; }
    if (f.data) t.file = f.data; if (f.thumb) t.thumb = f.thumb; if (f.photo) t.photo = f.photo;
  }
  function apply(v, op) {
    var id = op.id || (op.item && op.item.id) || (op.book && (v.alias[op.book.id] || op.book.id)), i, t;
    if (op.a === 'remove') v.items = v.items.filter(function (x) { return x.id !== id; });
    else if (op.a === 'removeBook') { id = v.alias[id] || id; v.books = v.books.filter(function (x) { return x.id !== id; }); v.items = v.items.filter(function (x) { return x.book !== id; }); }
    else if (op.a === 'book') {
      if (op.isNew) { t = putBook(v, op.book, op.ts, op.dup); t.color = op.book.color; if (op.dup) t.title = op.book.title; return; }
      i = v.books.findIndex(function (x) { return x.id === id; }); if (i < 0 || v.books[i].upd > op.ts) return;
      t = v.books[i] = Object.assign({}, v.books[i]); ['title', 'author', 'publisher', 'color'].forEach(function (k) { if (op.book[k] != null) t[k] = op.book[k]; });
    } else {
      i = v.items.findIndex(function (x) { return x.id === id; });
      if (op.a === 'add') { if (i >= 0) return; }
      else if (i >= 0 ? v.items[i].upd > op.ts : !(op.files && op.files.data)) return;
      t = i >= 0 ? Object.assign({}, v.items[i]) : { id: id, at: op.ts };
      if (op.book) t.book = putBook(v, op.book, op.ts).id;
      if (op.a !== 'add') t.upd = op.ts;
      fill(t, op); if (i >= 0) v.items[i] = t; else v.items.push(t);
    }
  }
  S.view = async function () {
    var b = await getBase(), q = await all('q'), v = { books: b.books.slice(), items: b.items.slice(), folder: b.folder, alias: Object.assign({}, b.alias), pending: q.length, at: b.at || 0 };
    q.forEach(function (op) { apply(v, op); }); return v;
  };

  // ── 저장: 기기에 쓰는 순간 끝난다
  var pack = async function (blob) { return { buf: await blob.arrayBuffer(), type: blob.type }; };
  S.commit = async function (a, p, blobs) {
    var v = await S.view(), op = { a: a, ts: Date.now(), tries: 0 }, puts = [], k, key;
    if (a === 'remove' || a === 'removeBook') op.id = p.id;
    else {
      if (p.item) { op.item = Object.assign({}, p.item); if (op.item.text != null) op.item.text = String(op.item.text).slice(0, 3001); }
      if (a === 'book') op.isNew = !p.book.id;
      var b = p.book || (a === 'add' ? {} : null);
      if (b && a === 'book' && b.id) op.book = Object.assign({}, b);
      else if (b) {
        var title = String(b.title || '').trim().slice(0, 120), hit = findBook(v, { id: b.id, title: title || (b.id ? '' : INBOX), author: b.author });
        if (hit && op.isNew && norm(title) !== norm(INBOX)) { op.dup = true; hit = null; }   // 새 책으로 꽂으면 제목이 같아도 합치지 않는다
        op.book = hit ? { id: hit.id, title: hit.title, author: hit.author || b.author || '', publisher: hit.publisher || b.publisher || '', color: b.color != null ? b.color : hit.color }
          : { id: uid(), title: title || INBOX, author: b.author || '', publisher: b.publisher || '', color: b.color != null ? b.color : v.books.length % 9 };
      }
      for (k in blobs || {}) if (blobs[k]) { op.files = op.files || {}; key = op.files[k] = 'local:' + uid(); puts.push({ s: 'b', k: key, v: await pack(blobs[k]) }); }
    }
    await batch(puts.concat([{ s: 'q', v: op }])); emit();
    v = await S.view();
    return { item: op.item && v.items.find(function (x) { return x.id === op.item.id; }), book: op.book && findBook(v, op.book) };
  };

  // ── 원본 꺼내기 / 받아 둔 것 보관하기
  S.blob = async function (k) { var x = k && await get('b', k); return x ? new Blob([x.buf], { type: x.type }) : null; };
  S.cache = async function (k, blob, keep) {
    try {
      await batch([{ s: 'b', k: k, v: await pack(blob) }].concat(keep ? [] : [{ s: 'm', k: k, v: { k: k, size: blob.size, at: Date.now() } }]));
      if (!keep) await trim();
    } catch (e) {}
  };
  async function trim(all_) {
    var m = await all('m'), sum = m.reduce(function (a, x) { return a + x.size; }, 0), out = [];
    m.sort(function (a, b) { return a.at - b.at; }).forEach(function (x) { if (all_ || sum > LIMIT) { sum -= x.size; out.push({ s: 'b', del: x.k }, { s: 'm', del: x.k }); } });
    if (out.length) await batch(out);
  }
  S.dropCache = function () { return trim(true); };

  // ── 배경으로 쓰는 내 사진: 지울 때까지 이 기기에 계속 둔다. 열쇠는 내용으로 만들어 같은 사진이 두 번 쌓이지 않는다
  var MINE = 'mine:';
  S.photoId = async function (blob) {
    if (!crypto.subtle) return uid();
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), function (x) { return x.toString(16).padStart(2, '0'); }).join('').slice(0, 32);
  };
  S.photos = async function () {
    await open(); var r;
    if (mem) r = Array.from(mem.kv).filter(function (x) { return x[0].indexOf(MINE) === 0; }).map(function (x) { return x[1]; });
    else r = await tx(['kv'], 'readonly', function (t) { var q = t.objectStore('kv').getAll(IDBKeyRange.bound(MINE, MINE + '\uffff')); return function () { return q.result; }; });
    return r.sort(function (x, y) { return x.at - y.at; }).map(function (x) { return { id: x.id, thumb: new Blob([x.thumb.buf], { type: x.thumb.type }) }; });
  };
  S.photo = function (id) { return S.blob(id && MINE + id); };
  S.keepPhoto = async function (id, blob, thumb) {
    if (await get('kv', MINE + id)) return;
    await batch([{ s: 'b', k: MINE + id, v: await pack(blob) }, { s: 'kv', k: MINE + id, v: { id: id, at: Date.now(), thumb: await pack(thumb) } }]);
  };
  S.dropPhoto = function (id) { return batch([{ s: 'b', del: MINE + id }, { s: 'kv', del: MINE + id }]); };

  // ── 구글과 이야기하기
  var fault = function (msg, k) { var e = new Error(msg); e[k] = true; return e; };
  S.call = async function (a, p, cfg) {
    var txt, r; try { txt = await S.transport(Object.assign({}, p, { a: a }), cfg); } catch (e) { throw e.auth || e.net ? e : fault('구글에 연결하지 못했어요. 인터넷과 주소를 확인해 주세요.', 'net'); }
    try { r = JSON.parse(txt); } catch (e) { throw fault('구글이 응답하지 않았어요. 주소가 맞는지, 배포의 액세스 권한이 "모든 사용자"인지 확인해 주세요.', 'net'); }
    if (r.error) { var e = new Error(r.error); e.auth = r.auth; e.gone = r.gone; throw e; } return r;
  };
  var b64 = async function (k) {
    var x = await get('b', k); if (!x) throw new Error('이 기기에 있던 원본을 찾지 못했어요.');
    var u = new Uint8Array(x.buf), s = []; for (var i = 0; i < u.length; i += 32768) s.push(String.fromCharCode.apply(null, u.subarray(i, i + 32768))); return btoa(s.join(''));
  };
  var toBase = function (r, alias) { return { books: r.books, items: r.items, folder: r.folder, v: r.v || 1, alias: alias || {}, at: Date.now() }; };
  async function pull(base) { var n = toBase(await S.call('list'), base.alias); await batch([{ s: 'kv', k: 'base', v: n }]); emit(); return n; }

  async function push(op, base) {
    var p = { ts: op.ts }, f = op.files || {}, k, r, note = '', drop = false, real = function (id) { return base.alias[id] || id; };
    if (op.id) p.id = op.a === 'removeBook' ? real(op.id) : op.id;
    if (op.item) p.item = op.a === 'add' ? Object.assign({ at: op.ts }, op.item) : op.item;
    if (op.book) { p.book = Object.assign({}, op.book, { id: real(op.book.id) }); if (op.isNew) p.isNew = true; }
    for (k in f) p[k] = await b64(f[k]);
    try {
      if (op.dup) {   // 서버는 새 책의 제목이 같으면 합친다. 겹치지 않는 임시 제목으로 만든 뒤 제 제목으로 바꾼다 (중간에 끊겨도 id가 같아 다시 보내면 이어진다)
        await S.call('book', Object.assign({}, p, { book: Object.assign({}, p.book, { title: p.book.title.slice(0, 80) + ' ' + p.book.id }) }));
        delete p.isNew;
      }
      r = await S.call(op.a, p);
    }
    catch (e) {
      if (!e.gone) throw e;
      if (op.a === 'update' && f.data && op.item.kind) { op.a = 'add'; await batch([{ s: 'q', v: op }]); return push(op, base); }   // 다른 기기에서 지운 기록을 여기서 고쳤다: 고친 내용을 살린다 (책 정보만 자동으로 바꾼 것은 kind가 없고, 되살리지 않는다)
      drop = true; r = {}; if (op.a === 'update' || op.a === 'book') note = '다른 기기에서 지운 것이라 바꾸지 않았어요.';
    }
    if (r.stale) note = '다른 기기에서 더 나중에 고친 내용을 남겼어요.';
    var n = Object.assign({}, base, { books: base.books.slice(), items: base.items.slice(), alias: Object.assign({}, base.alias) });
    var up = function (a, x) { var i = a.findIndex(function (y) { return y.id === x.id; }); if (i < 0) a.push(x); else a[i] = x; };
    if (r.book) { up(n.books, r.book); if (op.book && op.book.id !== r.book.id) n.alias[op.book.id] = r.book.id; }
    if (r.item) up(n.items, r.item);
    if (op.a === 'remove' || (drop && op.item)) n.items = n.items.filter(function (x) { return x.id !== (op.id || op.item.id); });
    if (op.a === 'removeBook' || (drop && op.a === 'book')) { var id = p.id || p.book.id; n.books = n.books.filter(function (x) { return x.id !== id; }); n.items = n.items.filter(function (x) { return x.book !== id; }); }
    // 끝난 일을 지우는 것과 목록을 바꾸는 것은 한 번에. 원본은 드라이브 id로 이름만 바꿔 계속 보관한다
    var done = [{ s: 'kv', k: 'base', v: n }, { s: 'q', del: op.n }], keep = [];
    for (k in f) {
      var to = r.item && !r.stale && r.item[k === 'data' ? 'file' : k], x = to && await get('b', f[k]);
      if (x) { keep.push({ s: 'b', k: to, v: x }); if (k !== 'thumb') keep.push({ s: 'm', k: to, v: { k: to, size: x.buf.byteLength, at: Date.now() } }); }
      done.push({ s: 'b', del: f[k] });
    }
    if (op.a === 'remove') base.items.forEach(function (x) { if (x.id === op.id) [x.file, x.thumb, x.photo].forEach(function (y) { if (y) done.push({ s: 'b', del: y }, { s: 'm', del: y }); }); });
    try { await batch(done.concat(keep)); } catch (e) { await batch(done); }
    emit(); return { base: n, note: note };
  }

  // 밀린 일을 보내고(필요하면) 새 목록을 받는다. 못 보낸 일은 지우지 않고 다음에 다시 보낸다
  S.run = function (o) {
    return lock(async function () {
      var base = await getBase(), err = null, notes = [], tried = {}, held = {}, pulled = false, q = await all('q'), r;
      if ((q.length || (o && o.pull)) && (base.v || 0) < API) { base = await pull(base); pulled = true; }
      if ((base.v || 0) < API) { if (q.length) throw fault('구글 쪽 Code.gs를 새 버전으로 바꾸면 밀린 기록을 보낼 수 있어요. 기록은 이 기기에 안전하게 있어요.', 'old'); return notes; }
      for (;;) {
        var refs = function (op) { return op.a === 'book' || op.a === 'removeBook' ? [op.id || op.book.id] : [op.id || op.item.id]; };
        var op = null; q = await all('q');
        for (var i = 0; i < q.length && !op; i++) {   // 막힌 기록과 얽힌 일은 순서를 지키려고 함께 기다린다
          var ids = refs(q[i]); if (tried[q[i].n] || ids.some(function (x) { return held[x]; })) { ids.concat(q[i].book ? [q[i].book.id] : []).forEach(function (x) { held[x] = 1; }); continue; } op = q[i];
        }
        if (!op) break;
        try { r = await push(op, base); base = r.base; if (r.note) notes.push(r.note); }
        catch (e) {
          err = e; if (e.auth || e.net) break;
          op.tries = (op.tries || 0) + 1; await batch([{ s: 'q', v: op }]); tried[op.n] = 1;
          if (op.tries < 3) break;      // 잠깐의 드라이브 오류일 수 있으니 기다린다. 계속 안 되면 나머지부터 보낸다
        }
      }
      if (o && o.pull && !pulled && !(err && (err.auth || err.net))) base = await pull(base);
      if (err) throw err; return notes;
    });
  };
  S.pending = async function () { return (await all('q')).length; };
  // 처음 연결하거나 다른 서재로 바꿀 때
  S.adopt = function (r) { return lock(async function () { var b = await getBase(); await batch([{ s: 'kv', k: 'base', v: toBase(r, b.alias) }]); emit(); }); };
  S.seed = function (old) { return lock(async function () { if (!(await get('kv', 'base'))) await batch([{ s: 'kv', k: 'base', v: Object.assign(empty(), { books: old.books || [], items: old.items || [], folder: old.folder || '', at: 1 }) }]); }); };
  S.reset = function () { return lock(function () { return batch(STORES.map(function (s) { return { s: s, clear: true }; })); }); };
  S.emit = emit; S.INBOX = INBOX; S.norm = norm;
  return S;
})();
