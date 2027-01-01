/* IMDb 250 M9 app v2 — pure logic (no DOM). Browser: window.M9Core. Node: require(). */
(function (root) {
  "use strict";
  const CATS = [
    ["story", "داستان", "📖"], ["screenplay", "فیلمنامه و روایت", "✍️"], ["directing", "کارگردانی", "🎬"],
    ["acting", "بازیگری", "🎭"], ["visuals", "فیلم‌برداری و جلوه‌های بصری", "🎥"], ["music", "موسیقی", "🎵"],
    ["message", "پیام و مفهوم", "💡"], ["entertainment", "سرگرم‌کنندگی", "🎉"],
    ["rewatch", "ارزش تماشای دوباره", "🔁"], ["ending", "پایان‌بندی", "🏁"],
  ];
  const KEYS = CATS.map((c) => c[0]);
  const AW_FIELDS = [["final", "امتیاز نهایی", "💠"], ["technical", "امتیاز فنی", "📐"], ...CATS];
  const LABEL = {}; AW_FIELDS.forEach((f) => (LABEL[f[0]] = f[1]));
  const ICON = {}; AW_FIELDS.forEach((f) => (ICON[f[0]] = f[2]));
  const SECTIONS = [["verdict", "💬", "جمع‌بندی یک‌خطی"], ["full", "📝", "نقد کامل"], ["strengths", "💪", "نقاط قوت"], ["weaknesses", "⚠️", "نقاط ضعف"],
    ["plot_holes", "🧩", "ایرادات داستانی"], ["characters", "👤", "شخصیت‌پردازی"], ["ending", "🏁", "پایان‌بندی"], ["moments", "✨", "لحظات به‌یادماندنی"],
    ["rewatch", "🔁", "ارزش تماشای دوباره"], ["notes", "🗒", "یادداشت‌های اضافی"]];
  const TONES = { pos: ["🟢", "مثبت"], neu: ["🟡", "خنثی"], neg: ["🔴", "منفی"] };
  const SEASON_SIZE = 10;
  const DIGITS = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9", "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };

  const latin = (s) => String(s == null ? "" : s).replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d]).replace(/[٫,]/g, ".").trim();
  const round1 = (n) => Math.round(n * 10 + 1e-9) / 10;
  const norm = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
  const num = (n, d = 1) => (n == null || isNaN(n) ? "—" : String(Number(Number(n).toFixed(d))));
  const now = () => new Date().toISOString();
  const decode = (s) => String(s == null ? "" : s).replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const list = (x) => (Array.isArray(x) ? x : String(x || "").split(",")).map((s) => decode(s).trim()).filter(Boolean);

  function emptyState() {
    return { v: 2, movies: {}, user: {}, seasons: [], seasonNames: {}, announced: [], counter: 0,
      settings: { scale: 10, nominees: 3, tmdb: "", autoSync: true }, moein: { mode: "auto", order: [] }, wheel_spins: [] };
  }
  function blankUser() { return { status: "", watched_at: null, final: null, scores: {}, review: {}, rhist: [], shist: [], aw: {}, notes: "" }; }
  function normUser(u) {
    const o = { ...blankUser(), ...u };
    o.scores = o.scores || {}; o.aw = o.aw || {}; o.rhist = o.rhist || []; o.shist = o.shist || [];
    const rev = {}; Object.entries(o.review || {}).forEach(([k, v]) => { rev[k] = typeof v === "string" ? { body: v, tone: null } : v; }); o.review = rev;
    return o;
  }
  function fromSeed(seed) {
    const s = emptyState();
    Object.values(seed.movies).forEach((m) => { s.movies[m.id] = { ...m }; });
    Object.entries(seed.user).forEach(([id, u]) => { s.user[id] = normUser(u); });
    s.seasons = seed.seasons.map((x) => x.slice()); s.counter = Object.keys(s.movies).length;
    return s;
  }
  function migrate(s) {
    const e = emptyState();
    const out = { ...e, ...s, settings: { ...e.settings, ...(s.settings || {}) }, moein: { ...e.moein, ...(s.moein || {}) } };
    out.v = 2; out.movies = out.movies || {}; out.seasons = out.seasons || []; out.wheel_spins = out.wheel_spins || []; out.announced = out.announced || []; out.seasonNames = out.seasonNames || {};
    const users = {}; Object.entries(s.user || {}).forEach(([id, u]) => { users[id] = normUser(u); }); out.user = users;
    return out;
  }
  const getUser = (S, id) => S.user[id] || blankUser();
  function ensureUser(S, id) { if (!S.user[id]) S.user[id] = blankUser(); S.user[id] = normUser(S.user[id]); return S.user[id]; }

  // ---- scores ---------------------------------------------------------------------------
  function parseInput(text, scale) {
    const t = latin(text); if (t === "") return { clear: true };
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
    const v = Number(t); if (v > scale) return null;
    return { value: round1((v * 10) / scale) };
  }
  const toInput = (v, scale) => (v == null ? "" : num((v * scale) / 10, 2));
  function technical(scores) {
    const vals = KEYS.map((k) => scores && scores[k]).filter((v) => typeof v === "number");
    if (!vals.length) return { value: null, count: 0, complete: false };
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { value: Math.round(avg * 100 + 1e-9) / 100, count: vals.length, complete: vals.length === KEYS.length };
  }
  function logScore(u, field, old, nw, src) {
    if ((old ?? null) === (nw ?? null)) return;
    u.shist.push({ t: now(), field, old: old ?? null, new: nw ?? null, src: src || "manual" });
    if (u.shist.length > 3000) u.shist.splice(0, u.shist.length - 3000);
  }
  function setScore(S, id, key, v) { const u = ensureUser(S, id); logScore(u, key, u.scores[key], v); if (v == null) delete u.scores[key]; else u.scores[key] = v; return u; }
  function setFinal(S, id, v) { const u = ensureUser(S, id); logScore(u, "final", u.final, v); u.final = v == null ? null : v; return u; }
  function setStatus(S, id, status, today) {
    const u = ensureUser(S, id); u.status = status;
    if (status === "watched" && !u.watched_at && today) u.watched_at = today;
    if (status !== "watched") u.watched_at = null;
    return u;
  }
  function setAward(S, id, field, medal) { const u = ensureUser(S, id); if (medal === null) delete u.aw[field]; else u.aw[field] = medal; }
  function fieldValue(S, id, field) {
    const u = getUser(S, id);
    if (field === "final") return u.final;
    if (field === "technical") return technical(u.scores).value;
    const v = u.scores[field]; return typeof v === "number" ? v : null;
  }

  // ---- reviews with tone and versions -------------------------------------------------
  function setReview(S, id, sec, patch, action) {
    const u = ensureUser(S, id), cur = u.review[sec];
    const body = "body" in patch ? patch.body : cur ? cur.body : "", tone = "tone" in patch ? patch.tone : cur ? cur.tone : null;
    if (cur && (cur.body !== body || cur.tone !== tone)) {
      u.rhist.push({ t: now(), sec, action: action || (cur.body !== body ? "write" : "tone"), body: cur.body || "", tone: cur.tone || null });
      if (u.rhist.length > 1500) u.rhist.splice(0, u.rhist.length - 1500);
    }
    if (!String(body).trim() && !tone) delete u.review[sec]; else u.review[sec] = { body, tone: tone || null, updated: now() };
  }
  function restoreReview(S, id, index) {
    const u = ensureUser(S, id), h = u.rhist[index]; if (!h) return false;
    setReview(S, id, h.sec, { body: h.body, tone: h.tone }, "restore"); return true;
  }
  function searchReviews(S, { q, sec, tone } = {}) {
    const out = [], nq = norm(q);
    Object.values(S.movies).forEach((m) => {
      const u = getUser(S, m.id);
      Object.entries(u.review).forEach(([s, r]) => {
        if (sec && s !== sec) return; if (tone && r.tone !== tone) return;
        if (nq && !norm(r.body).includes(nq)) return; out.push({ m, sec: s, body: r.body, tone: r.tone });
      });
    });
    return out.sort((a, b) => (a.m.rank ?? 1e6) - (b.m.rank ?? 1e6));
  }

  // ---- seasons --------------------------------------------------------------------------
  const seasonOf = (S, id) => { const i = S.seasons.findIndex((s) => s.includes(id)); return i < 0 ? null : i + 1; };
  function addToSeason(S, id) {
    if (seasonOf(S, id)) return seasonOf(S, id);
    let last = S.seasons[S.seasons.length - 1];
    if (!last || last.length >= SEASON_SIZE) { last = []; S.seasons.push(last); }
    last.push(id); return S.seasons.length;
  }
  function removeFromSeason(S, id) {
    S.seasons.forEach((s) => { const i = s.indexOf(id); if (i >= 0) s.splice(i, 1); });
    while (S.seasons.length && !S.seasons[S.seasons.length - 1].length) S.seasons.pop();
  }
  function moveInSeason(S, id, delta) {
    const s = S.seasons.find((x) => x.includes(id)); if (!s) return;
    const i = s.indexOf(id), j = i + delta; if (j < 0 || j >= s.length) return; [s[i], s[j]] = [s[j], s[i]];
  }
  function seasonAvg(S, season) {
    const v = season.map((id) => getUser(S, id).final).filter((x) => typeof x === "number");
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  function seasonInfo(S, i) {
    const ids = S.seasons[i] || [];
    const watched = ids.filter((id) => getUser(S, id).status === "watched").length, rated = ids.filter((id) => getUser(S, id).final != null).length;
    const dates = ids.map((id) => getUser(S, id).watched_at).filter(Boolean).sort();
    const complete = ids.length === SEASON_SIZE && watched === SEASON_SIZE && rated === SEASON_SIZE;
    return { n: i + 1, size: ids.length, watched, rated, complete, start: dates[0] || null, end: complete ? dates[dates.length - 1] || null : null, avg: seasonAvg(S, ids), name: S.seasonNames[i + 1] || "" };
  }
  const newlyCompleted = (S) => S.seasons.map((_, i) => seasonInfo(S, i)).filter((s) => s.complete && !S.announced.includes(s.n)).map((s) => s.n);
  function seasonRanking(S, i, field) {
    return (S.seasons[i] || []).map((id) => ({ m: S.movies[id], v: fieldValue(S, id, field || "final") })).filter((r) => r.m && r.v != null).sort((a, b) => b.v - a.v);
  }
  function compareSeasons(S, a, b) {
    const avg = (i, f) => { const v = (S.seasons[i] || []).map((id) => fieldValue(S, id, f)).filter((x) => x != null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
    return AW_FIELDS.map(([k, l, ic]) => ({ key: k, label: l, icon: ic, a: avg(a, k), b: avg(b, k) }));
  }

  // ---- awards ---------------------------------------------------------------------------
  // val: null = remove, "" = nominee, "gold"/"silver"/"bronze" = medal (one movie per medal inside a season and field)
  function setSeasonAward(S, i, field, id, val) {
    const ids = S.seasons[i] || []; if (!ids.includes(id)) return false;
    if (val === null) { delete ensureUser(S, id).aw[field]; return true; }
    if (["gold", "silver", "bronze"].includes(val)) ids.forEach((o) => { if (o !== id && getUser(S, o).aw[field] === val) ensureUser(S, o).aw[field] = ""; });
    ensureUser(S, id).aw[field] = val; return true;
  }
  function awardPlan(S, i, field, n) {
    n = n || S.settings.nominees || 3;
    const rows = (S.seasons[i] || []).map((id) => ({ id, v: fieldValue(S, id, field) })).filter((r) => r.v != null).sort((a, b) => b.v - a.v);
    const groups = []; rows.forEach((r) => { const g = groups[groups.length - 1]; if (g && g.v === r.v) g.ids.push(r.id); else groups.push({ v: r.v, ids: [r.id] }); });
    const nominees = []; let ties = null, filled = 0;
    for (const g of groups) {
      if (filled >= n) break;
      if (filled + g.ids.length <= n) { nominees.push(...g.ids); filled += g.ids.length; } else { ties = { ids: g.ids, slots: n - filled }; break; }
    }
    let start = 0, ambiguous = !!ties;
    groups.forEach((g) => { if (start < 3 && g.ids.length > 1) ambiguous = true; start += g.ids.length; });
    const medals = { gold: rows[0] && rows[0].id, silver: rows[1] && rows[1].id, bronze: rows[2] && rows[2].id };
    return { rows, nominees, ties, medals, ambiguous };
  }
  function applyAwardPlan(S, i, field) {
    const p = awardPlan(S, i, field); if (p.ambiguous || p.rows.length < 1) return false;
    (S.seasons[i] || []).forEach((id) => { const u = ensureUser(S, id); delete u.aw[field]; });
    p.nominees.forEach((id) => { ensureUser(S, id).aw[field] = ""; });
    Object.entries(p.medals).forEach(([medal, id]) => { if (id && p.nominees.includes(id)) ensureUser(S, id).aw[field] = medal; });
    return true;
  }
  function hall(S) {
    const out = AW_FIELDS.map(([key, label, icon]) => ({ key, label, icon, gold: [], silver: [], bronze: [], nominees: [], best: null }));
    Object.values(S.movies).forEach((m) => {
      Object.entries(getUser(S, m.id).aw).forEach(([f, medal]) => { const row = out.find((x) => x.key === f); if (row) (medal ? row[medal] : row.nominees).push(m); });
    });
    out.forEach((row) => { const r = ranking(S, row.key, "d")[0]; row.best = r ? r.m : null; });
    return out;
  }
  function leaderboard(S) {
    return Object.values(S.movies).map((m) => { const a = Object.values(getUser(S, m.id).aw);
      return { m, gold: a.filter((x) => x === "gold").length, silver: a.filter((x) => x === "silver").length, bronze: a.filter((x) => x === "bronze").length, noms: a.length }; })
      .filter((r) => r.noms).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || b.noms - a.noms);
  }

  // ---- rankings ---------------------------------------------------------------------------
  function autoOrder(S) {
    const rows = Object.values(S.movies).filter((m) => getUser(S, m.id).final != null);
    const t = (m) => technical(getUser(S, m.id).scores).value ?? -1;
    rows.sort((a, b) => getUser(S, b.id).final - getUser(S, a.id).final || t(b) - t(a) || (a.rank ?? 1e6) - (b.rank ?? 1e6) || String(a.id).localeCompare(String(b.id)));
    return rows.map((m) => m.id);
  }
  function m9Order(S) {
    const auto = autoOrder(S); if (S.moein.mode !== "manual") return auto;
    const idx = new Map(auto.map((id, i) => [id, i])), cur = (id) => getUser(S, id).final;
    const order = (S.moein.order || []).filter((o) => idx.has(o.id) && o.f === cur(o.id)), placed = new Set(order.map((o) => o.id));
    auto.forEach((id) => {
      if (placed.has(id)) return; let pos = 0;
      for (let i = 0; i < order.length; i++) if (idx.get(order[i].id) < idx.get(id)) pos = i + 1;
      order.splice(pos, 0, { id, f: cur(id) }); placed.add(id);
    });
    S.moein.order = order; return order.map((o) => o.id);
  }
  function moveM9(S, id, delta) {
    const ids = m9Order(S), i = ids.indexOf(id), j = i + delta; if (i < 0 || j < 0 || j >= ids.length) return;
    S.moein = { mode: "manual", order: ids.map((x) => ({ id: x, f: getUser(S, x).final })) };
    [S.moein.order[i], S.moein.order[j]] = [S.moein.order[j], S.moein.order[i]];
  }
  const m9Auto = (S) => { S.moein = { mode: "auto", order: [] }; };
  function ranking(S, field, dir) {
    if (field === "m9") { let ids = m9Order(S); if (dir === "a") ids = ids.slice().reverse(); return ids.map((id, i) => ({ m: S.movies[id], v: getUser(S, id).final, place: dir === "a" ? ids.length - i : i + 1 })); }
    const rows = Object.values(S.movies).map((m) => ({ m, v: fieldValue(S, m.id, field) })).filter((r) => r.v != null);
    const sign = dir === "a" ? 1 : -1;
    rows.sort((a, b) => (a.v - b.v) * sign || (a.m.rank ?? 1e6) - (b.m.rank ?? 1e6));
    let place = 0, prev = null; rows.forEach((r, i) => { if (i === 0 || r.v !== prev) place = i + 1; r.place = place; prev = r.v; });
    return rows;
  }

  // ---- finder, wheel, stats ---------------------------------------------------------------
  const between = (v, r) => v != null && v >= r[0] && v <= r[1];
  function find(S, c) {
    return Object.values(S.movies).filter((m) => {
      const u = getUser(S, m.id), tech = technical(u.scores).value, s = seasonOf(S, m.id);
      if (c.q && !tokensMatch(m.title + " " + (m.title_fa || ""), c.q)) return false;
      if (c.rank && !between(m.rank, c.rank)) return false;
      if (c.year && !between(m.year, c.year)) return false;
      if (c.genre && !(m.genres || []).includes(c.genre)) return false;
      if (c.director && !norm(m.director).includes(norm(c.director))) return false;
      if (c.rating === "none" ? u.final != null : c.rating && !between(u.final, c.rating)) return false;
      if (c.tech === "none" ? tech != null : c.tech && !between(tech, c.tech)) return false;
      if (c.status && (c.status === "unwatched" ? u.status === "watched" || u.status === "watchlist" : u.status !== c.status)) return false;
      if (c.season === "none" ? s : c.season && s !== Number(c.season)) return false;
      return true;
    }).sort((a, b) => (a.rank ?? 1e6) - (b.rank ?? 1e6));
  }
  function parseRange(text, min, max) {
    const t = latin(text).replace(/تا|–|—/g, "-"); const n = t.match(/\d+(\.\d+)?/g); if (!n || n.length > 2 || /[^\d.\s-]/.test(t)) return null;
    const v = n.map(Number), lo = Math.min(...v), hi = Math.max(...v); return lo < min || hi > max ? null : [lo, hi];
  }
  function wheelPool(S, mode, f) {
    f = f || {};
    return Object.values(S.movies).filter((m) => {
      const u = getUser(S, m.id);
      if (mode === "smart") return u.status !== "watched";
      if (mode === "filter") {
        if (f.status === "watchlist" && u.status !== "watchlist") return false;
        if (f.status === "unwatched" && u.status === "watched") return false;
        if (f.genre && !(m.genres || []).includes(f.genre)) return false;
        if (f.decade && (!m.year || Math.floor(m.year / 10) * 10 !== Number(f.decade))) return false;
      }
      return true;
    });
  }
  function logSpin(S, mode, m, pool, f) { S.wheel_spins.push({ t: now(), mode, id: m.id, title: m.title, pool, filters: f || null }); if (S.wheel_spins.length > 500) S.wheel_spins.shift(); }
  function monthly(S, today, count) {
    const keys = []; let y = today.getFullYear(), mo = today.getMonth() + 1;
    for (let i = 0; i < (count || 12); i++) { keys.unshift(`${y}-${String(mo).padStart(2, "0")}`); mo--; if (mo === 0) { mo = 12; y--; } }
    const out = keys.map((k) => ({ key: k, n: 0, minutes: 0 }));
    Object.values(S.movies).forEach((m) => { const u = getUser(S, m.id); if (u.status !== "watched" || !u.watched_at) return; const r = out.find((x) => x.key === u.watched_at.slice(0, 7)); if (r) { r.n++; r.minutes += m.runtime || 0; } });
    return out;
  }
  function stats(S) {
    const all = Object.values(S.movies), watched = all.filter((m) => getUser(S, m.id).status === "watched");
    const finals = all.map((m) => getUser(S, m.id).final).filter((x) => typeof x === "number");
    const techs = all.map((m) => technical(getUser(S, m.id).scores).value).filter((x) => x != null);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const count = (fn) => { const c = {}; watched.forEach((m) => fn(m).forEach((k) => { c[k] = (c[k] || 0) + 1; })); return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 8); };
    const diffs = all.filter((m) => m.rating && getUser(S, m.id).final != null).map((m) => getUser(S, m.id).final - m.rating);
    const dist = Array.from({ length: 11 }, () => 0); finals.forEach((f) => { dist[Math.min(10, Math.floor(f))]++; });
    const decades = {}; watched.forEach((m) => { if (m.year) { const d = Math.floor(m.year / 10) * 10; decades[d] = (decades[d] || 0) + 1; } });
    const top = ranking(S, "m9", "d");
    return {
      total: all.length, watched: watched.length, watchlist: all.filter((m) => getUser(S, m.id).status === "watchlist").length, rated: finals.length,
      avgFinal: avg(finals), avgTech: avg(techs), decades, dist, diff: avg(diffs), diffN: diffs.length,
      catAvg: CATS.map(([k, label, icon]) => { const v = all.map((m) => getUser(S, m.id).scores[k]).filter((x) => typeof x === "number"); return { key: k, label, icon, avg: avg(v), n: v.length }; }),
      directors: count((m) => (m.director ? [m.director.split(",")[0].trim()] : [])), genres: count((m) => m.genres || []),
      hours: watched.reduce((a, m) => a + (m.runtime || 0), 0) / 60, top: top.slice(0, 5), bottom: top.slice(-5).reverse(),
      medals: all.reduce((a, m) => a + Object.values(getUser(S, m.id).aw).filter((x) => x === "gold").length, 0),
      reviews: all.reduce((a, m) => a + Object.keys(getUser(S, m.id).review).length, 0), spins: S.wheel_spins.length,
    };
  }

  // ---- CSV -------------------------------------------------------------------------------
  function parseCSV(text) {
    const rows = []; let row = [], cell = "", q = false; text = String(text).replace(/^\uFEFF/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    const head = (rows.shift() || []).map((h) => h.trim());
    return rows.filter((r) => r.some((x) => x.trim() !== "")).map((r) => { const o = {}; head.forEach((h, i) => (o[h] = (r[i] ?? "").trim())); return o; });
  }
  function headerKey(h) {
    const n = String(h).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""), has = (...xs) => xs.some((x) => n.includes(x));
    if (!n) return null;
    if (n === "imdbid" || n === "tconst") return "imdb_id";
    if (has("نمرهimdb") || n === "imdbrank") return "rank";
    if (has("فیلمنامه", "screenplay")) return "screenplay";
    if (has("داستان") || n === "story" || n === "plot") return "story";
    if (has("کارگردانی", "directing", "direction")) return "directing";
    if (has("بازیگری", "acting")) return "acting";
    if (has("فیلمبردار", "visuals", "cinematography")) return "visuals";
    if (has("موسیقی", "music")) return "music";
    if (has("پیام", "message")) return "message";
    if (has("سرگرم", "entertain")) return "entertainment";
    if (has("تماشایدوباره", "تماشایمجدد", "rewatch")) return "rewatch";
    if (has("پایانبندی", "ending") || n === "پایان") return "ending";
    if (has("امتیازنهایی", "finalrating") || n === "final" || n === "rating" || n === "myrating") return "final";
    if (has("امتیازفنی", "technical")) return null;
    if (["titleen", "title", "name", "movie", "film", "فیلم", "نامفیلم"].includes(n)) return "title";
    if (["releaseyear", "year", "سال"].includes(n)) return "year";
    if (has("watchedat", "تاریختماشا", "datewatched")) return "watched_at";
    if (n === "rank") return "rank";
    if (has("duration", "runtime")) return "runtime";
    return null;
  }
  const validId = (s) => (/^tt\d{7,}$/.test(String(s || "").trim()) ? String(s).trim() : null);

  // ---- catalogue ------------------------------------------------------------------------
  function findMovie(S, id, title, year) {
    if (id && S.movies[id]) return S.movies[id];
    if (!title) return null; const n = norm(title);
    const hits = Object.values(S.movies).filter((m) => (norm(m.title) === n || norm(m.title_fa) === n) && (!year || !m.year || m.year === year));
    return hits.length === 1 ? hits[0] : hits.find((m) => m.year === year) || null;
  }
  function rekey(S, oldId, newId) {
    if (oldId === newId || S.movies[newId]) return;
    S.movies[newId] = { ...S.movies[oldId], id: newId }; delete S.movies[oldId];
    if (S.user[oldId]) { S.user[newId] = S.user[oldId]; delete S.user[oldId]; }
    S.seasons = S.seasons.map((s) => s.map((x) => (x === oldId ? newId : x)));
    S.moein.order = (S.moein.order || []).map((o) => (o.id === oldId ? { ...o, id: newId } : o));
    S.wheel_spins.forEach((w) => { if (w.id === oldId) w.id = newId; });
  }
  function linkMovie(S, fromId, toId) {
    if (fromId === toId || !S.movies[fromId] || !S.movies[toId]) return false;
    const a = getUser(S, fromId), b = S.user[toId] ? normUser(S.user[toId]) : null;
    if (!b) S.user[toId] = normUser(a);
    else {
      if (b.final == null && a.final != null) b.final = a.final; if (!b.status) b.status = a.status; if (!b.watched_at) b.watched_at = a.watched_at;
      Object.entries(a.scores).forEach(([k, v]) => { if (!(k in b.scores)) b.scores[k] = v; }); Object.entries(a.review).forEach(([k, v]) => { if (!(k in b.review)) b.review[k] = v; });
      Object.entries(a.aw).forEach(([k, v]) => { if (!(k in b.aw)) b.aw[k] = v; }); b.rhist.push(...a.rhist); b.shist.push(...a.shist); S.user[toId] = b;
    }
    S.seasons = S.seasons.map((s) => s.map((x) => (x === fromId ? toId : x)).filter((x, i, arr) => arr.indexOf(x) === i));
    S.moein.order = (S.moein.order || []).map((o) => (o.id === fromId ? { ...o, id: toId } : o));
    S.wheel_spins.forEach((w) => { if (w.id === fromId) w.id = toId; });
    delete S.movies[fromId]; delete S.user[fromId]; return true;
  }
  // Every word must appear (in the title, Persian title, director or year): more words narrow the result.
  function tokensMatch(hay, q) { const h = norm(hay), t = norm(q).split(" ").filter(Boolean); return t.every((w) => h.includes(w)); }
  function matchMovies(S, q, filter, limit) {
    const nq = norm(q);
    const rows = Object.values(S.movies).filter((m) => (!filter || filter(m)) && (!nq || tokensMatch(`${m.title} ${m.title_fa || ""} ${m.director || ""} ${m.year || ""}`, q)));
    rows.sort((a, b) => (nq ? (norm(b.title).startsWith(nq) - norm(a.title).startsWith(nq)) : 0) || (a.rank ?? 1e6) - (b.rank ?? 1e6) || a.title.localeCompare(b.title));
    return limit ? rows.slice(0, limit) : rows;
  }
  const unlinked = (S) => Object.values(S.movies).filter((m) => !validId(m.id) && S.user[m.id] && (S.user[m.id].final != null || Object.keys(S.user[m.id].scores).length));
  function addMovie(S, d) {
    let id = d.id; if (!id) { do { S.counter = (S.counter || 0) + 1; id = "c" + S.counter; } while (S.movies[id]); }
    S.movies[id] = { id, title: decode(d.title).trim(), year: d.year || null, rank: d.rank || null, runtime: d.runtime || null, rating: d.rating || null };
    applyExtras(S.movies[id], d); return S.movies[id];
  }
  function applyExtras(m, d) {
    if (d.title_fa) m.title_fa = d.title_fa; if (d.director) m.director = list(d.director).join(", ");
    if (d.genres && list(d.genres).length) m.genres = list(d.genres);
    ["cast", "countries", "plot", "image", "language"].forEach((k) => { if (d[k]) m[k] = Array.isArray(d[k]) ? d[k].join(", ") : decode(d[k]); });
  }
  function mergeCatalogue(S, rows) {
    let added = 0, updated = 0; const seen = new Set();
    rows.forEach((r) => {
      const id = validId(r.id), year = r.year ? Number(r.year) : null; let m = findMovie(S, id, r.title, year);
      if (m) {
        if (id && m.id !== id) { rekey(S, m.id, id); m = S.movies[id]; }
        if (m.rank && r.rank && Number(r.rank) !== m.rank) m.prev_rank = m.rank;
        m.title = decode(r.title) || m.title; m.year = year || m.year; m.rank = r.rank ? Number(r.rank) : m.rank;
        if (r.runtime) m.runtime = Number(r.runtime); if (r.rating) m.rating = Number(r.rating); applyExtras(m, r); updated++;
      } else { m = addMovie(S, { ...r, id, year, rank: r.rank ? Number(r.rank) : null, runtime: r.runtime ? Number(r.runtime) : null, rating: r.rating ? Number(r.rating) : null }); added++; }
      seen.add(m.id);
    });
    if (rows.length >= 200) Object.values(S.movies).forEach((m) => { if (m.rank && !seen.has(m.id)) { m.prev_rank = m.rank; m.rank = null; } });
    return { added, updated };
  }
  function catalogueFromPayload(p) {
    const data = Array.isArray(p) ? p : p && p.data; if (!Array.isArray(data)) throw new Error("ساختار فهرست قابل شناسایی نیست.");
    return data.map((it, i) => ({
      id: it.id || it.imdb_id || it.imdbId || it.imdbID || (String(it.url || it.link || "").match(/tt\d{7,}/) || [])[0],
      rank: it.rank ?? it.Rank ?? it.imdb_rank ?? i + 1, title: it.title || it.title_en || it.name, year: it.year ?? it.release_year,
      rating: it["IMDb Rating"] ?? it.rating ?? it.imdb_rating, runtime: it.runtime_minutes ?? it.runtime, title_fa: it.title_fa,
      genres: it.genres, director: it.director || it.directors, cast: it.topCast || it.cast, countries: it.countriesOfOrigin, plot: it.plot, image: it.image, language: it.spokenLanguages,
    })).filter((r) => r.title);
  }
  // Add details (poster, plot, genres, director…) from a dataset to movies that already exist; never overrides titles.
  function enrich(S, rows) {
    let n = 0;
    rows.forEach((r) => { const id = validId(r.id); const m = id && S.movies[id]; if (!m) return; applyExtras(m, { ...r, title_fa: null });
      if (!m.runtime && r.runtime) m.runtime = Number(r.runtime); if (!m.rating && r.rating) m.rating = Number(r.rating); n++; });
    return n;
  }

  // ---- importing personal data -----------------------------------------------------------
  function importScores(S, records, scale) {
    const factor = 10 / scale, res = { updated: 0, created: 0, skipped: [] };
    records.forEach((rec, idx) => {
      const v = {}; Object.entries(rec).forEach(([h, val]) => { const k = headerKey(h); if (k && !(k in v)) v[k] = val; });
      let title = (v.title || "").trim(), year = v.year ? Number((latin(v.year).match(/(18|19|20)\d{2}/) || [])[0]) || null : null;
      if (title && !year) { const mm = title.match(/^(.*?)\s+((?:18|19|20)\d{2})$/); if (mm) { title = mm[1]; year = Number(mm[2]); } }
      const id = validId(v.imdb_id); if (!id && !title) { res.skipped.push(`ردیف ${idx + 2}: نام فیلم ندارد`); return; }
      let m = findMovie(S, id, title, year), created = false;
      if (!m) { m = addMovie(S, { id, title: title || id, year }); created = true; } else if (id && m.id !== id) { rekey(S, m.id, id); m = S.movies[id]; }
      const u = ensureUser(S, m.id); let any = false;
      [...KEYS, "final"].forEach((k) => {
        if (!(k in v) || String(v[k]).trim() === "") return; const x = Number(latin(v[k]));
        if (isNaN(x) || x < 0 || x > scale) { res.skipped.push(`ردیف ${idx + 2}: «${k}» نامعتبر`); return; }
        const val = round1(x * factor); if (k === "final") { logScore(u, "final", u.final, val, "legacy_import"); u.final = val; } else { logScore(u, k, u.scores[k], val, "legacy_import"); u.scores[k] = val; } any = true;
      });
      if (v.rank && !m.rank) m.rank = Number(latin(v.rank)) || null; if (v.runtime && !m.runtime) m.runtime = Number(latin(v.runtime)) || null;
      const d = v.watched_at && latin(v.watched_at).match(/^\d{4}-\d{2}-\d{2}/);
      if (d) { u.status = "watched"; u.watched_at = d[0]; } else if (any && !u.status) u.status = "watched";
      if (created) res.created++; else res.updated++;
    });
    return res;
  }
  const TONE_FROM_BOT = { pos: "pos", neu: "neu", neg: "neg" };
  function importBotBackup(S, data) {
    if (!data || data.format !== "imdb250-m9-backup") throw new Error("این فایل بکاپ بات IMDb 250 M9 نیست.");
    let cat = { added: 0, updated: 0 };
    if ((data.movies || []).length) cat = mergeCatalogue(S, data.movies.map((m) => ({ id: m.imdb_id, rank: m.rank, title: m.title_en, year: m.year, rating: m.imdb_rating, runtime: m.runtime_minutes, title_fa: m.title_fa, director: m.director, genres: m.genres })));
    const get = (imdb) => S.movies[imdb] || addMovie(S, { id: imdb, title: imdb });
    (data.watch || []).forEach((r) => { const m = get(r.imdb_id), u = ensureUser(S, m.id); u.status = r.status === "unwatched" ? "" : r.status; u.watched_at = r.watched_at ? String(r.watched_at).slice(0, 10) : null; if (r.final_rating != null) u.final = Number(r.final_rating); if (r.personal_notes) u.notes = r.personal_notes; });
    (data.scores || []).forEach((r) => { ensureUser(S, get(r.imdb_id).id).scores[r.category] = Number(r.score); });
    (data.score_history || []).forEach((r) => { ensureUser(S, get(r.imdb_id).id).shist.push({ t: r.changed_at, field: r.category, old: r.old_score == null ? null : Number(r.old_score), new: r.new_score == null ? null : Number(r.new_score), src: r.source || "manual" }); });
    (data.reviews || []).forEach((r) => { const u = ensureUser(S, get(r.imdb_id).id); u.review[r.section] = { body: r.body || "", tone: TONE_FROM_BOT[r.sentiment] || null, updated: r.updated_at || r.created_at }; });
    (data.review_history || []).forEach((r) => { if (r.imdb_id) ensureUser(S, get(r.imdb_id).id).rhist.push({ t: r.changed_at, sec: r.section, action: r.action, body: r.old_body || "", tone: TONE_FROM_BOT[r.old_sentiment] || null }); });
    const seasons = []; (data.seasons || []).slice().sort((a, b) => a.number - b.number).forEach((s) => {
      seasons[s.number - 1] = (s.movies || []).slice().sort((a, b) => a.position - b.position).map((x) => get(x.imdb_id).id); if (s.name) S.seasonNames[s.number] = s.name; });
    if (seasons.length) S.seasons = Array.from(seasons, (x) => x || []);
    (data.awards || []).forEach((r) => { ensureUser(S, get(r.imdb_id).id).aw[r.field] = r.medal || ""; });
    if (data.moein && data.moein.order) S.moein = { mode: data.moein.mode === "manual" ? "manual" : "auto", order: data.moein.order.slice().sort((a, b) => a.position - b.position).map((o) => ({ id: o.imdb_id, f: o.final_at_placement == null ? null : Number(o.final_at_placement) })) };
    (data.wheel_spins || []).forEach((w) => { S.wheel_spins.push({ t: w.spun_at, mode: w.mode, id: w.imdb_id, title: w.title_en, pool: w.pool_size, filters: w.filters || null }); });
    const st = data.settings || {}; if (st.score_input_scale) S.settings.scale = st.score_input_scale; if (st.award_nominees) S.settings.nominees = st.award_nominees;
    return { movies: (data.watch || []).length, catalogue: cat.added + cat.updated, seasons: seasons.length, reviews: (data.reviews || []).length };
  }

  // ---- export ----------------------------------------------------------------------------
  const exportJSON = (S) => JSON.stringify({ format: "m9-app", version: 2, exported_at: now(), state: S });
  function importAppJSON(text) { const d = JSON.parse(text); if (d.format !== "m9-app" || !d.state) throw new Error("این فایل بکاپ این اپ نیست."); return migrate(d.state); }
  function csvScores(S) {
    const head = ["title_en", "release_year", "imdb_id", ...KEYS, "final_rating", "watched_at"];
    const esc = (x) => { x = x == null ? "" : String(x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const lines = [head.join(",")];
    Object.values(S.movies).forEach((m) => { const u = getUser(S, m.id); if (!Object.keys(u.scores).length && u.final == null) return;
      lines.push([m.title, m.year, validId(m.id) || "", ...KEYS.map((k) => u.scores[k]), u.final, u.watched_at].map(esc).join(",")); });
    return "\uFEFF" + lines.join("\n");
  }
  function htmlReport(S) {
    const e = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const rows = ranking(S, "m9", "d").map((r) => { const u = getUser(S, r.m.id), t = technical(u.scores);
      return `<tr><td>${r.place}</td><td>${e(r.m.title)} (${r.m.year || ""})</td><td>${num(u.final)}</td><td>${num(t.value, 2)}</td><td>${KEYS.map((k) => num(u.scores[k])).join(" / ")}</td></tr>`; }).join("");
    const seasons = S.seasons.map((s, i) => `<h3>فصل ${i + 1}</h3><ol>${s.map((id) => `<li>${e((S.movies[id] || {}).title)}</li>`).join("")}</ol>`).join("");
    return `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>گزارش IMDb 250 M9</title><style>body{font-family:Tahoma,sans-serif;max-width:900px;margin:auto;padding:16px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:4px 6px;font-size:13px}</style>
<h1>گزارش IMDb 250 M9</h1><p>${now().slice(0, 10)}</p><h2>رتبه M9</h2><table><tr><th>#</th><th>فیلم</th><th>نهایی</th><th>فنی</th><th>${CATS.map((c) => c[1]).join(" / ")}</th></tr>${rows}</table><h2>فصل‌ها</h2>${seasons}</html>`;
  }

  const api = { CATS, KEYS, AW_FIELDS, LABEL, ICON, SECTIONS, TONES, SEASON_SIZE, latin, norm, num, round1, decode, list, emptyState, fromSeed, migrate, getUser, ensureUser,
    parseInput, toInput, technical, setScore, setFinal, setStatus, setAward, fieldValue, setReview, restoreReview, searchReviews, seasonOf, addToSeason, removeFromSeason,
    moveInSeason, seasonAvg, seasonInfo, newlyCompleted, seasonRanking, compareSeasons, awardPlan, applyAwardPlan, setSeasonAward, tokensMatch, matchMovies, hall, leaderboard, autoOrder, m9Order, moveM9, m9Auto,
    ranking, find, parseRange, linkMovie, unlinked, wheelPool, logSpin, monthly, stats, parseCSV, headerKey, findMovie, addMovie, mergeCatalogue, catalogueFromPayload, enrich, importScores,
    importBotBackup, exportJSON, importAppJSON, csvScores, htmlReport };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.M9Core = api;
})(typeof window !== "undefined" ? window : globalThis);
