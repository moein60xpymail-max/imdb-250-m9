/* IMDb 250 M9 app — pure logic (no DOM). Works in the browser (window.M9Core) and in Node (tests). */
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
  const MEDAL = { gold: "🥇", silver: "🥈", bronze: "🥉" };
  const SEASON_SIZE = 10;
  const DIGITS = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };

  const latin = (s) => String(s == null ? "" : s).replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d]).replace(/[٫,]/g, ".").trim();
  const round1 = (n) => Math.round(n * 10 + 1e-9) / 10;
  const norm = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
  const num = (n, d = 1) => (n == null || isNaN(n) ? "—" : String(Number(Number(n).toFixed(d))));

  function emptyState() { return { v: 1, movies: {}, user: {}, seasons: [], settings: { scale: 10 }, counter: 0 }; }
  function fromSeed(seed) {
    const s = emptyState();
    Object.values(seed.movies).forEach((m) => { s.movies[m.id] = { ...m }; });
    Object.entries(seed.user).forEach(([id, u]) => { s.user[id] = { status: u.status || "", watched_at: u.watched_at || null, final: u.final ?? null, scores: { ...u.scores }, review: {}, aw: { ...u.aw } }; });
    s.seasons = seed.seasons.map((x) => x.slice());
    s.counter = Object.keys(s.movies).length;
    return s;
  }
  function migrate(s) {
    const e = emptyState();
    const out = { ...e, ...s, settings: { ...e.settings, ...(s.settings || {}) } };
    out.movies = out.movies || {}; out.user = out.user || {}; out.seasons = out.seasons || [];
    return out;
  }
  function getUser(S, id) { return S.user[id] || { status: "", watched_at: null, final: null, scores: {}, review: {}, aw: {} }; }
  function ensureUser(S, id) {
    if (!S.user[id]) S.user[id] = { status: "", watched_at: null, final: null, scores: {}, review: {}, aw: {} };
    const u = S.user[id]; u.scores = u.scores || {}; u.review = u.review || {}; u.aw = u.aw || {};
    return u;
  }

  // ---- scores -------------------------------------------------------------------------
  function parseInput(text, scale) {
    const t = latin(text);
    if (t === "") return { clear: true };
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
    const v = Number(t);
    if (v > scale) return null;
    return { value: round1((v * 10) / scale) };
  }
  const toInput = (v, scale) => (v == null ? "" : num((v * scale) / 10, 2));
  function technical(scores) {
    const vals = KEYS.map((k) => scores && scores[k]).filter((v) => typeof v === "number");
    if (!vals.length) return { value: null, count: 0, complete: false };
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return { value: Math.round(avg * 100 + 1e-9) / 100, count: vals.length, complete: vals.length === KEYS.length };
  }
  function setScore(S, id, key, v) { const u = ensureUser(S, id); if (v == null) delete u.scores[key]; else u.scores[key] = v; return u; }
  function setFinal(S, id, v) { const u = ensureUser(S, id); u.final = v == null ? null : v; return u; }
  function setStatus(S, id, status) {
    const u = ensureUser(S, id); u.status = status;
    if (status !== "watched") u.watched_at = u.watched_at && status === "watchlist" ? null : u.watched_at;
    return u;
  }
  function setAward(S, id, field, medal) { const u = ensureUser(S, id); if (medal === null) delete u.aw[field]; else u.aw[field] = medal; }
  function fieldValue(S, id, field) {
    const u = getUser(S, id);
    if (field === "final") return u.final;
    if (field === "technical") return technical(u.scores).value;
    const v = u.scores[field]; return typeof v === "number" ? v : null;
  }

  // ---- seasons ------------------------------------------------------------------------
  function seasonOf(S, id) { const i = S.seasons.findIndex((s) => s.includes(id)); return i < 0 ? null : i + 1; }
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
    const i = s.indexOf(id), j = i + delta; if (j < 0 || j >= s.length) return;
    [s[i], s[j]] = [s[j], s[i]];
  }
  function seasonAvg(S, season) {
    const v = season.map((id) => getUser(S, id).final).filter((x) => typeof x === "number");
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }

  // ---- ranking and statistics ---------------------------------------------------------
  function ranking(S, field, dir) {
    const rows = Object.values(S.movies).map((m) => ({ m, v: fieldValue(S, m.id, field === "m9" ? "final" : field) })).filter((r) => r.v != null);
    const sign = dir === "a" ? 1 : -1;
    rows.sort((a, b) => {
      if (a.v !== b.v) return (a.v - b.v) * sign;
      if (field === "m9") {
        const ta = technical(getUser(S, a.m.id).scores).value ?? -1, tb = technical(getUser(S, b.m.id).scores).value ?? -1;
        if (ta !== tb) return (ta - tb) * sign;
      }
      return (a.m.rank ?? 1e6) - (b.m.rank ?? 1e6);
    });
    let place = 0, prev = null, prevT = null;
    rows.forEach((r, i) => {
      const t = field === "m9" ? technical(getUser(S, r.m.id).scores).value : null;
      if (i === 0 || r.v !== prev || t !== prevT) place = i + 1;
      r.place = place; prev = r.v; prevT = t;
    });
    return rows;
  }
  function stats(S) {
    const all = Object.values(S.movies), watched = all.filter((m) => getUser(S, m.id).status === "watched");
    const finals = all.map((m) => getUser(S, m.id).final).filter((x) => typeof x === "number");
    const techs = all.map((m) => technical(getUser(S, m.id).scores).value).filter((x) => x != null);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const catAvg = CATS.map(([k, label, icon]) => {
      const v = all.map((m) => getUser(S, m.id).scores[k]).filter((x) => typeof x === "number");
      return { key: k, label, icon, avg: avg(v), n: v.length };
    });
    const decades = {};
    watched.forEach((m) => { if (m.year) { const d = Math.floor(m.year / 10) * 10; decades[d] = (decades[d] || 0) + 1; } });
    const minutes = watched.reduce((a, m) => a + (m.runtime || 0), 0);
    const top = ranking(S, "m9", "d");
    return {
      total: all.length, watched: watched.length,
      watchlist: all.filter((m) => getUser(S, m.id).status === "watchlist").length,
      rated: finals.length, avgFinal: avg(finals), avgTech: avg(techs), catAvg, decades,
      hours: minutes / 60, top: top.slice(0, 5), bottom: top.slice(-5).reverse(),
      medals: all.reduce((a, m) => a + Object.values(getUser(S, m.id).aw).filter((x) => x === "gold").length, 0),
    };
  }
  function hall(S) {
    const out = AW_FIELDS.map(([key, label, icon]) => ({ key, label, icon, gold: [], silver: [], bronze: [], nominees: [] }));
    Object.values(S.movies).forEach((m) => {
      const u = getUser(S, m.id);
      Object.entries(u.aw).forEach(([f, medal]) => {
        const row = out.find((x) => x.key === f); if (!row) return;
        (medal ? row[medal] : row.nominees).push(m);
      });
    });
    return out;
  }

  // ---- CSV ------------------------------------------------------------------------------
  function parseCSV(text) {
    const rows = []; let row = [], cell = "", q = false;
    text = String(text).replace(/^\uFEFF/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    const head = (rows.shift() || []).map((h) => h.trim());
    return rows.filter((r) => r.some((x) => x.trim() !== "")).map((r) => { const o = {}; head.forEach((h, i) => (o[h] = (r[i] ?? "").trim())); return o; });
  }
  function headerKey(h) {
    const n = String(h).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    const has = (...xs) => xs.some((x) => n.includes(x));
    if (!n) return null;
    if (n === "imdbid" || n === "tconst") return "imdb_id";
    if (has("نمرهimdb", "imdbrank", "rankimdb") || n === "imdbrank") return "rank";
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
    if (n === "titleen" || n === "title" || n === "name" || n === "movie" || n === "film" || n === "فیلم" || n === "نامفیلم") return "title";
    if (n === "releaseyear" || n === "year" || n === "سال") return "year";
    if (has("watchedat", "تاریختماشا", "datewatched")) return "watched_at";
    if (n === "rank" || n === "imdbrank") return "rank";
    if (has("duration", "runtime")) return "runtime";
    return null;
  }
  const validId = (s) => (/^tt\d{7,}$/.test(String(s || "").trim()) ? String(s).trim() : null);

  function findMovie(S, id, title, year) {
    if (id && S.movies[id]) return S.movies[id];
    if (!title) return null;
    const n = norm(title);
    const hits = Object.values(S.movies).filter((m) => norm(m.title) === n && (!year || !m.year || m.year === year));
    return hits.length === 1 ? hits[0] : hits.find((m) => m.year === year) || null;
  }
  function rekey(S, oldId, newId) {
    if (oldId === newId || S.movies[newId]) return;
    S.movies[newId] = { ...S.movies[oldId], id: newId }; delete S.movies[oldId];
    if (S.user[oldId]) { S.user[newId] = S.user[oldId]; delete S.user[oldId]; }
    S.seasons = S.seasons.map((s) => s.map((x) => (x === oldId ? newId : x)));
  }
  function addMovie(S, { id, title, year, rank, runtime, rating }) {
    let mid = id;
    if (!mid) { do { S.counter = (S.counter || 0) + 1; mid = "c" + S.counter; } while (S.movies[mid]); }
    S.movies[mid] = { id: mid, title: String(title).trim(), year: year || null, rank: rank || null, runtime: runtime || null, rating: rating || null };
    return S.movies[mid];
  }
  // Catalogue rows: [{id?, rank, title, year, rating?, runtime?}]. Existing personal data is kept and re-linked.
  function mergeCatalogue(S, rows) {
    let added = 0, updated = 0; const seen = new Set();
    rows.forEach((r) => {
      const id = validId(r.id), year = r.year ? Number(r.year) : null;
      let m = findMovie(S, id, r.title, year);
      if (m) {
        if (id && m.id !== id) { rekey(S, m.id, id); m = S.movies[id]; }
        m.title = r.title || m.title; m.year = year || m.year; m.rank = r.rank ? Number(r.rank) : m.rank;
        if (r.runtime) m.runtime = Number(r.runtime); if (r.rating) m.rating = Number(r.rating); updated++;
      } else { m = addMovie(S, { id, title: r.title, year, rank: r.rank ? Number(r.rank) : null, runtime: r.runtime ? Number(r.runtime) : null, rating: r.rating ? Number(r.rating) : null }); added++; }
      seen.add(m.id);
    });
    if (rows.length >= 200) Object.values(S.movies).forEach((m) => { if (m.rank && !seen.has(m.id)) m.rank = null; });
    return { added, updated };
  }
  function catalogueFromPayload(p) {
    const data = Array.isArray(p) ? p : p && p.data;
    if (!Array.isArray(data)) throw new Error("ساختار فهرست قابل شناسایی نیست.");
    return data.map((it, i) => ({
      id: it.id || it.imdb_id || it.imdbId || it.imdbID || (String(it.url || it.link || "").match(/tt\d{7,}/) || [])[0],
      rank: it.rank ?? it.imdb_rank ?? i + 1, title: it.title || it.title_en, year: it.year ?? it.release_year,
      rating: it.rating ?? it.imdb_rating, runtime: it.runtime_minutes ?? it.runtime,
    })).filter((r) => r.title);
  }

  // Personal rows from a CSV/table. scale = scale of the scores in the file (5 or 10).
  function importScores(S, records, scale) {
    const factor = 10 / scale; const res = { updated: 0, created: 0, skipped: [] };
    records.forEach((rec, idx) => {
      const v = {};
      Object.entries(rec).forEach(([h, val]) => { const k = headerKey(h); if (k && !(k in v)) v[k] = val; });
      let title = (v.title || "").trim(), year = v.year ? Number(latin(v.year).match(/(18|19|20)\d{2}/)?.[0]) : null;
      if (title && !year) { const m = title.match(/^(.*?)\s+((?:18|19|20)\d{2})$/); if (m) { title = m[1]; year = Number(m[2]); } }
      const id = validId(v.imdb_id);
      if (!id && !title) { res.skipped.push(`ردیف ${idx + 2}: نام فیلم ندارد`); return; }
      let m = findMovie(S, id, title, year), created = false;
      if (!m) { m = addMovie(S, { id, title: title || id, year }); created = true; }
      else if (id && m.id !== id) { rekey(S, m.id, id); m = S.movies[id]; }
      const u = ensureUser(S, m.id); let any = false, bad = false;
      [...KEYS, "final"].forEach((k) => {
        if (!(k in v) || String(v[k]).trim() === "") return;
        const x = Number(latin(v[k]));
        if (isNaN(x) || x < 0 || x > scale) { bad = true; res.skipped.push(`ردیف ${idx + 2}: «${k}» نامعتبر`); return; }
        const val = round1(x * factor); if (k === "final") u.final = val; else u.scores[k] = val; any = true;
      });
      if (v.rank && !m.rank) m.rank = Number(latin(v.rank)) || null;
      if (v.runtime && !m.runtime) m.runtime = Number(latin(v.runtime)) || null;
      const d = v.watched_at && latin(v.watched_at).match(/^\d{4}-\d{2}-\d{2}/);
      if (d) { u.status = "watched"; u.watched_at = d[0]; } else if (any && !u.status) u.status = "watched";
      if (created) res.created++; else res.updated++;
    });
    return res;
  }

  // ---- bot backup (format "imdb250-m9-backup") ------------------------------------------
  function importBotBackup(S, data) {
    if (!data || data.format !== "imdb250-m9-backup") throw new Error("این فایل بکاپ بات IMDb 250 M9 نیست.");
    const get = (imdb) => {
      if (S.movies[imdb]) return S.movies[imdb];
      const info = (data.movies || []).find((x) => x.imdb_id === imdb);
      if (info) { const m = findMovie(S, null, info.title_en, info.release_year); if (m) { rekey(S, m.id, imdb); return S.movies[imdb]; } }
      return addMovie(S, { id: imdb, title: info ? info.title_en : imdb, year: info && info.release_year, rank: info && info.imdb_rank });
    };
    (data.watch || []).forEach((r) => { const m = get(r.imdb_id), u = ensureUser(S, m.id); u.status = r.status === "unwatched" ? "" : r.status; u.watched_at = r.watched_at ? String(r.watched_at).slice(0, 10) : null; if (r.final_rating != null) u.final = Number(r.final_rating); });
    (data.scores || []).forEach((r) => { const m = get(r.imdb_id); ensureUser(S, m.id).scores[r.category] = Number(r.score); });
    (data.reviews || []).forEach((r) => { const m = get(r.imdb_id); if (r.body) ensureUser(S, m.id).review[r.section] = r.body; });
    const seasons = []; (data.seasons || []).slice().sort((a, b) => a.number - b.number).forEach((s) => {
      seasons[s.number - 1] = (s.movies || []).slice().sort((a, b) => a.position - b.position).map((x) => get(x.imdb_id).id);
    });
    if (seasons.length) S.seasons = Array.from(seasons, (x) => x || []);
    (data.awards || []).forEach((r) => { const m = get(r.imdb_id); ensureUser(S, m.id).aw[r.field] = r.medal || ""; });
    if (data.settings && data.settings.score_input_scale) S.settings.scale = data.settings.score_input_scale;
    return { movies: new Set([...(data.watch || []), ...(data.scores || [])].map((r) => r.imdb_id)).size, seasons: seasons.length };
  }
  function exportJSON(S) { return JSON.stringify({ format: "m9-app", version: 1, exported_at: new Date().toISOString(), state: S }); }
  function importAppJSON(text) {
    const d = JSON.parse(text); if (d.format !== "m9-app" || !d.state) throw new Error("این فایل بکاپ این اپ نیست.");
    return migrate(d.state);
  }
  function csvScores(S) {
    const head = ["title_en", "release_year", ...KEYS, "final_rating", "watched_at"];
    const esc = (x) => { x = x == null ? "" : String(x); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const lines = [head.join(",")];
    Object.values(S.movies).forEach((m) => { const u = getUser(S, m.id); if (!Object.keys(u.scores).length && u.final == null) return;
      lines.push([m.title, m.year, ...KEYS.map((k) => u.scores[k]), u.final, u.watched_at].map(esc).join(",")); });
    return "\uFEFF" + lines.join("\n");
  }

  const api = { CATS, KEYS, AW_FIELDS, LABEL, ICON, MEDAL, SEASON_SIZE, latin, norm, num, round1, emptyState, fromSeed, migrate, getUser, ensureUser,
    parseInput, toInput, technical, setScore, setFinal, setStatus, setAward, fieldValue, seasonOf, addToSeason, removeFromSeason, moveInSeason,
    seasonAvg, ranking, stats, hall, parseCSV, headerKey, findMovie, addMovie, mergeCatalogue, catalogueFromPayload, importScores,
    importBotBackup, exportJSON, importAppJSON, csvScores };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.M9Core = api;
})(typeof window !== "undefined" ? window : globalThis);
