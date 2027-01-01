(function () {
  "use strict";
  const C = window.M9Core;
  const PROFILES = (() => { try { const p = JSON.parse(localStorage.getItem("m9profiles") || "[]"); return p.length ? p : ["اصلی"]; } catch (e) { return ["اصلی"]; } })();
  const CUR = PROFILES.includes(localStorage.getItem("m9current")) ? localStorage.getItem("m9current") : PROFILES[0];
  const KEY = CUR === "اصلی" ? "m9app" : "m9app:" + CUR;
  const SRC_API = "https://imdb-top250.mmdju.workers.dev/top250";
  const SRC_GH = "https://raw.githubusercontent.com/crazyuploader/IMDb-Top-50/main/data/top250/movies.json";
  let S = load(), syncing = false, autoTried = false;
  const $app = document.getElementById("app"), $title = document.getElementById("title");
  const mv = { q: "", status: "all", genre: "", decade: "", sort: "rank", limit: 60 };
  const rk = { field: "m9", dir: "d" }, pk = { a: "", b: "", sadd: "", lk: "" }, scmp = { a: 1, b: 2 };
  const wheel = { mode: "smart", genre: "", decade: "", status: "unwatched", busy: false, picked: null };
  const rs = { q: "", sec: "", tone: "" }, sf = {};
  let importScale = 5;

  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return C.migrate(JSON.parse(raw)); } catch (e) { console.warn(e); }
    return C.fromSeed(window.M9_SEED);
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("ذخیره‌سازی پر است؛ بکاپ بگیر."); } }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = C.num, U = (id) => C.getUser(S, id), movies = () => Object.values(S.movies);
  const today = () => new Date().toISOString().slice(0, 10);
  function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 2600); }
  const STATUS = { watched: "✅ دیده‌شده", watchlist: "📌 لیست تماشا", "": "▫️ دیده‌نشده" };
  const amz = (u, w) => (u.includes("media-amazon.com") ? u.replace(/\._V1_.*$/, `._V1_UX${w}_.jpg`) : u);
  const posterOf = (m, w) => (m.poster ? m.poster.replace(/\/w\d+\//, w <= 200 ? "/w185/" : "/w500/") : m.image ? amz(m.image, w) : "");
  const img = (m, w, cls) => { const u = posterOf(m, w); return u ? `<img class="${cls}" loading="lazy" referrerpolicy="no-referrer" src="${esc(u)}" alt="" onerror="this.style.display='none'">` : `<span class="${cls} ph">🎬</span>`; };
  const link = (id) => "#/movie/" + encodeURIComponent(id);
  const arrow = (m) => (m.prev_rank && m.rank ? (m.rank < m.prev_rank ? `<small class="up">▲${m.prev_rank - m.rank}</small>` : m.rank > m.prev_rank ? `<small class="dn">▼${m.rank - m.prev_rank}</small>` : "") : "");

  // ---------- router ----------
  const VIEWS = { home: vHome, movies: vMovies, movie: vMovie, seasons: vSeasons, season: vSeason, ranking: vRanking, more: vMore, stats: vStats, time: vTime, compare: vCompare,
    scmp: vSeasonCmp, wheel: vWheel, hall: vHall, search: vSearch, reviews: vReviews, data: vData, settings: vSettings, help: vHelp };
  const TAB = { movie: "movies", season: "seasons" };
  function route() {
    const [page, arg] = location.hash.replace(/^#\/?/, "").split("/"), p = page || "home";
    const view = (VIEWS[p] || (() => ({ title: "پیدا نشد", html: "<p>صفحه‌ای پیدا نشد.</p>" })))(decodeURIComponent(arg || ""));
    document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.t === (["home", "movies", "seasons", "ranking"].includes(TAB[p] || p) ? TAB[p] || p : "more")));
    $title.textContent = view.title; $app.innerHTML = view.html; window.scrollTo(0, 0);
    document.getElementById("back").style.visibility = p === "home" ? "hidden" : "visible";
    if (view.after) view.after();
  }
  window.addEventListener("hashchange", route);
  document.getElementById("back").addEventListener("click", () => { if (window.history.length > 1) window.history.back(); else location.hash = "#/"; });
  const go = (h) => { location.hash = h; };

  // ---------- shared pieces ----------
  function movieRow(m, extra) {
    const u = U(m.id), s = C.seasonOf(S, m.id);
    return `<a class="row" href="${link(m.id)}">${img(m, 100, "th")}<span class="t"><b>${esc(m.title)}</b><small>${m.year || "—"} · ${m.rank ? "#" + m.rank : "خارج از فهرست"} ${arrow(m)} · ${STATUS[u.status] || ""}${s ? " · فصل " + s : ""}</small></span>
      ${extra || (u.final != null ? `<span class="badge gold">💠 ${num(u.final)}</span>` : "")}</a>`;
  }
  const genresAll = () => [...new Set(movies().flatMap((m) => m.genres || []))].sort();
  const decadesAll = () => [...new Set(movies().filter((m) => m.year).map((m) => Math.floor(m.year / 10) * 10))].sort();
  const opts = (arr, cur, first, fmt) => `<option value="">${first}</option>` + arr.map((x) => `<option value="${esc(x)}" ${String(cur) === String(x) ? "selected" : ""}>${esc(fmt ? fmt(x) : x)}</option>`).join("");
  const SCOPE = { all: () => true, free: (m) => U(m.id).status === "watched" && !C.seasonOf(S, m.id), cat: (m) => /^tt\d+$/.test(m.id) };
  function picker(key, ph, scope) {
    const m = pk[key] && S.movies[pk[key]];
    return `<div class="pick" data-scope="${scope}">${m ? `<div class="picked"><span><b>${esc(m.title)}</b> (${m.year || "—"})</span><button class="sm" data-act="unpick" data-k="${key}">✕</button></div>`
      : `<input type="search" data-pki="${key}" placeholder="${ph}" autocomplete="off" enterkeyhint="search"><div class="pick-res" id="pr-${key}"></div>`}</div>`;
  }
  function pickResults(key, q, scope) {
    const box = document.getElementById("pr-" + key); if (!box) return;
    const rows = C.matchMovies(S, q, SCOPE[scope] || SCOPE.all, 8);
    box.innerHTML = rows.map((m) => `<button class="pitem" data-act="pick" data-k="${key}" data-id="${esc(m.id)}">${esc(m.title)} <small>(${m.year || "—"})${m.rank ? " · #" + m.rank : ""}</small></button>`).join("") || '<p class="mut">چیزی پیدا نشد</p>';
  }
  const bar = (v, max) => `<div class="bar"><i style="width:${Math.min(100, ((v || 0) / max) * 100)}%"></i></div>`;

  // ---------- home ----------
  function vHome() {
    const st = C.stats(S), done = C.newlyCompleted(S), total = movies().filter((m) => m.rank).length;
    const last = S.seasons[S.seasons.length - 1] || [];
    return { title: "IMDb 250 M9", html: `
      ${CUR !== "اصلی" ? `<p class="mut">👤 پروفایل: ${esc(CUR)}</p>` : ""}
      ${!movies().length ? `<div class="card ok"><h2>👋 خوش آمدی!</h2><p>این اپ داده‌های خودت را فقط روی همین گوشی نگه می‌دارد و با هیچ‌کس به اشتراک نمی‌گذارد. برای شروع فهرست ۲۵۰ فیلم را بگیر؛ اگر قبلاً داده‌ای داری (بکاپ اپ یا بات) وارد کن.</p></div>` : ""}
      ${total < 200 ? `<div class="card warn"><b>فهرست ۲۵۰ فیلم کامل نیست (${total} فیلم).</b><p class="mut">با «همگام‌سازی» همه‌ی فیلم‌ها و پوسترها دریافت می‌شود، یا بکاپ بات را وارد کن.</p><div class="acts"><button class="pri" data-act="sync">🔄 همگام‌سازی</button><a href="#/data"><button>📥 وارد کردن بکاپ</button></a></div></div>` : ""}
      ${done.map((n) => `<div class="card ok"><b>🎉 فصل ${n} کامل شد!</b><p class="mut">هر ۱۰ فیلم دیده و امتیازدهی شدند؛ وقت ثبت جوایز است.</p><div class="acts"><a href="#/season/${n}"><button class="pri">ثبت جوایز</button></a><button data-act="ann" data-n="${n}">متوجه شدم</button></div></div>`).join("")}
      <div class="grid"><div class="stat"><b>${st.watched}</b>دیده‌شده از ${total || st.total}</div><div class="stat"><b>${st.avgFinal != null ? num(st.avgFinal, 2) : "—"}</b>میانگین نهایی</div>
        <div class="stat"><b>${S.seasons.length}</b>فصل</div><div class="stat"><b>${st.medals}</b>🥇 مدال طلا</div></div>
      <div class="card" style="margin-top:12px"><h2>📅 فصل جاری</h2>${S.seasons.length ? `<p class="mut">فصل ${S.seasons.length}: ${last.length} از ${C.SEASON_SIZE} فیلم</p><a href="#/season/${S.seasons.length}"><button>باز کردن</button></a>` : '<p class="mut">هنوز فصلی ندارید.</p>'}</div>
      <div class="card"><h2>🏆 بهترین‌ها</h2>${st.top.map((r) => movieRow(r.m)).join("") || '<p class="mut">هنوز امتیازی ثبت نشده.</p>'}</div>
      <div class="acts"><a href="#/wheel"><button class="pri">🎡 گردونه</button></a><a href="#/search"><button>🧪 جستجوی پیشرفته</button></a></div>` };
  }

  // ---------- movies ----------
  function filteredMovies() {
    const list = movies().filter((m) => {
      const u = U(m.id);
      if (mv.q && !C.tokensMatch(`${m.title} ${m.title_fa || ""} ${m.director || ""} ${m.year || ""}`, mv.q)) return false;
      if (mv.genre && !(m.genres || []).includes(mv.genre)) return false;
      if (mv.decade && (!m.year || Math.floor(m.year / 10) * 10 !== Number(mv.decade))) return false;
      return { all: true, watched: u.status === "watched", watchlist: u.status === "watchlist", unwatched: u.status !== "watched", rated: u.final != null }[mv.status];
    });
    const by = { rank: (a, b) => (a.rank ?? 1e6) - (b.rank ?? 1e6), rankd: (a, b) => (b.rank ?? -1) - (a.rank ?? -1), year: (a, b) => (b.year || 0) - (a.year || 0),
      mine: (a, b) => (U(b.id).final ?? -1) - (U(a.id).final ?? -1), name: (a, b) => a.title.localeCompare(b.title), imdb: (a, b) => (b.rating || 0) - (a.rating || 0) }[mv.sort];
    return list.sort(by);
  }
  function listHtml() {
    const all = filteredMovies(), part = all.slice(0, mv.limit);
    return `<p class="mut">${all.length} فیلم</p>` + (part.map((m) => movieRow(m)).join("") || '<p class="mut">چیزی پیدا نشد.</p>') + (all.length > part.length ? `<button data-act="more">نمایش بیشتر</button>` : "");
  }
  function vMovies() {
    const chip = (v, l) => `<span class="chip ${mv.status === v ? "on" : ""}" data-act="status" data-v="${v}">${l}</span>`;
    return { title: "فیلم‌ها", html: `<input type="search" id="q" placeholder="جستجوی نام، کارگردان یا سال…" value="${esc(mv.q)}">
      <div class="chips">${chip("all", "همه")}${chip("watched", "دیده‌شده")}${chip("rated", "امتیازدار")}${chip("unwatched", "دیده‌نشده")}${chip("watchlist", "لیست تماشا")}</div>
      <div class="two"><select id="fg">${opts(genresAll(), mv.genre, "همه ژانرها")}</select><select id="fd">${opts(decadesAll(), mv.decade, "همه دهه‌ها", (d) => "دهه " + d)}</select></div>
      <select id="sort" style="margin-top:8px"><option value="rank">رتبه IMDb (۱ تا ۲۵۰)</option><option value="rankd">رتبه IMDb (معکوس)</option><option value="imdb">امتیاز IMDb</option><option value="year">سال (جدیدترین)</option><option value="mine">امتیاز من</option><option value="name">نام</option></select>
      <div id="list" style="margin-top:10px">${listHtml()}</div>
      <div class="card" style="margin-top:14px"><h3>افزودن فیلم دستی</h3><input type="text" id="nt" placeholder="نام انگلیسی فیلم" style="margin-bottom:8px"><input type="text" id="ny" placeholder="سال" inputmode="numeric" style="margin-bottom:8px"><button data-act="addmovie">افزودن</button></div>`,
      after() { document.getElementById("sort").value = mv.sort; } };
  }

  // ---------- one movie ----------
  function revHtml(id, sec) {
    const u = U(id), r = u.review[sec[0]] || { body: "", tone: null };
    return `<details ${r.body || r.tone ? "open" : ""} data-sec="${sec[0]}"><summary>${sec[1]} ${sec[2]} ${r.tone ? C.TONES[r.tone][0] : ""}</summary>
      <textarea data-rev="${sec[0]}" placeholder="بنویس…">${esc(r.body)}</textarea>
      <div class="chips">${Object.entries(C.TONES).map(([k, [ic, l]]) => `<span class="chip ${r.tone === k ? "on" : ""}" data-act="tone" data-sec="${sec[0]}" data-v="${k}">${ic} ${l}</span>`).join("")}${r.tone ? `<span class="chip" data-act="tone" data-sec="${sec[0]}" data-v="">بدون لحن</span>` : ""}</div></details>`;
  }
  function summary(id) {
    const u = U(id), t = C.technical(u.scores), m = S.movies[id];
    return `<div class="grid"><div class="stat"><b>${t.value != null ? num(t.value, 2) : "—"}</b>امتیاز فنی${t.value != null && !t.complete ? ` (موقت ${t.count}/۱۰)` : ""}</div><div class="stat"><b>${u.final != null ? num(u.final) : "—"}</b>امتیاز نهایی</div>
      ${m.rating ? `<div class="stat"><b>${m.rating}</b>امتیاز IMDb</div>${u.final != null ? `<div class="stat"><b>${num(u.final - m.rating, 1)}</b>تفاوت با IMDb</div>` : ""}` : ""}</div>`;
  }
  function vMovie(id) {
    const m = S.movies[id]; if (!m) return { title: "پیدا نشد", html: "<p>فیلم پیدا نشد.</p>" };
    const u = U(id), scale = S.settings.scale, s = C.seasonOf(S, id), custom = !/^tt\d+$/.test(id);
    const stBtn = (v, l) => `<span class="chip ${(u.status || "") === v ? "on" : ""}" data-act="mstatus" data-v="${v}">${l}</span>`;
    const targets = custom ? movies().filter((x) => /^tt\d+$/.test(x.id)).sort((a, b) => (a.rank ?? 1e6) - (b.rank ?? 1e6)) : [];
    const hist = u.shist.slice(-12).reverse(), rh = u.rhist.map((h, i) => ({ h, i })).slice(-10).reverse();
    return { title: m.title, after() { ensureMeta(id); }, html: `
      <div class="card hero" id="hero">${heroHtml(m)}</div>
      <div class="card"><div class="chips">${stBtn("watched", "✅ دیده‌شده")}${stBtn("watchlist", "📌 لیست تماشا")}${stBtn("", "▫️ دیده‌نشده")}</div>
        <div class="field"><label>📆 تاریخ تماشا</label><input type="date" id="wd" value="${u.watched_at || ""}" style="width:auto"></div>
        <div class="acts">${s ? `<button data-act="unseason">خروج از فصل ${s}</button>` : `<button data-act="toseason">📅 افزودن به فصل جاری</button>`}<a href="#/compare" data-act="cmpwith"><button>⚖️ مقایسه</button></a></div></div>
      <div class="card" id="sum">${summary(id)}</div>
      <div class="card"><h2>⭐ کارنامه (۰ تا ${scale})</h2>
        ${C.CATS.map(([k, l, i]) => `<div class="field"><label>${i} ${l}</label><input data-score="${k}" inputmode="decimal" value="${C.toInput(u.scores[k], scale)}" placeholder="—"></div>`).join("")}
        <div class="field"><label><b>💠 امتیاز نهایی (دستی)</b></label><input data-score="final" inputmode="decimal" value="${C.toInput(u.final, scale)}" placeholder="—"></div>
        <p class="mut">امتیاز فنی میانگین معیارهاست؛ امتیاز نهایی جداست و در میانگین نیست.</p></div>
      <div class="card"><h2>📝 پرونده‌ی نقد</h2>${C.SECTIONS.map((sec) => `<div id="rv-${sec[0]}">${revHtml(id, sec)}</div>`).join("")}
        <details><summary>🕘 تاریخچه‌ی نقد (${u.rhist.length})</summary>${rh.map(({ h, i }) => `<div class="hist"><small>${esc((h.t || "").slice(0, 16).replace("T", " "))} · ${esc((C.SECTIONS.find((x) => x[0] === h.sec) || [0, "", h.sec])[2])} · ${esc(h.action)}</small><p>${esc((h.body || "").slice(0, 120))}</p><button class="sm" data-act="restore" data-i="${i}">بازگردانی</button></div>`).join("") || '<p class="mut">—</p>'}</details>
        <div class="field"><label>🗒 یادداشت شخصی</label></div><textarea data-notes="1">${esc(u.notes || "")}</textarea></div>
      <div class="card"><h2>🏅 جوایز</h2>${C.AW_FIELDS.map(([k, l, i]) => `<div class="field"><label>${i} ${l}</label><select data-aw="${k}"><option value="">—</option><option value="nom" ${k in u.aw && !u.aw[k] ? "selected" : ""}>✨ نامزد</option>
        ${["gold", "silver", "bronze"].map((md) => `<option value="${md}" ${u.aw[k] === md ? "selected" : ""}>${{ gold: "🥇 طلا", silver: "🥈 نقره", bronze: "🥉 برنز" }[md]}</option>`).join("")}</select></div>`).join("")}</div>
      <div class="card"><h2>📈 تاریخچه‌ی امتیازها</h2>${hist.map((h) => `<div class="hist"><small>${esc((h.t || "").slice(0, 16).replace("T", " "))}</small> ${esc(C.LABEL[h.field] || h.field)}: ${num(h.old)} ← <b>${num(h.new)}</b></div>`).join("") || '<p class="mut">—</p>'}</div>
      ${custom && targets.length ? `<div class="card"><h3>پیوند با فیلم فهرست IMDb</h3><p class="mut">اگر این فیلم در فهرست ۲۵۰ هست ولی با نام دیگری آمده، اینجا وصلش کن؛ امتیازها و فصل منتقل می‌شوند.</p>${picker("lk", "🔍 جستجوی فیلم فهرست…", "cat")}${pk.lk ? `<button data-act="link" style="margin-top:8px">پیوند بده</button>` : ""}</div>` : ""}
      <button class="bad" data-act="delmovie">🗑 حذف این فیلم از برنامه</button>` };
  }
  function heroHtml(m) {
    const bits = [m.year, m.runtime ? m.runtime + " دقیقه" : "", m.rating ? "⭐ " + m.rating : "", m.rank ? "IMDb #" + m.rank : "خارج از فهرست"].filter(Boolean).join(" · ");
    return `<div class="hero-in">${img(m, 500, "poster")}<div><h2>${esc(m.title)}</h2>${m.title_fa ? `<p>${esc(m.title_fa)}</p>` : ""}<p class="mut">${esc(bits)}</p>
      ${(m.genres || []).length ? `<div class="chips">${m.genres.map((g) => `<span class="badge">${esc(g)}</span>`).join("")}</div>` : ""}
      ${m.director ? `<p class="mut">🎬 ${esc(m.director)}</p>` : ""}${m.cast ? `<p class="mut">🎭 ${esc(m.cast)}</p>` : ""}${m.countries ? `<p class="mut">🌍 ${esc(m.countries)}</p>` : ""}</div></div>${m.plot_fa || m.plot ? `<p>${esc(m.plot_fa || m.plot)}</p>` : ""}`;
  }

  // ---------- seasons ----------
  function vSeasons() {
    const free = movies().filter((m) => U(m.id).status === "watched" && !C.seasonOf(S, m.id)).sort((a, b) => a.title.localeCompare(b.title));
    return { title: "فصل‌ها", html: (S.seasons.map((_, i) => { const f = C.seasonInfo(S, i);
      return `<a class="row" href="#/season/${f.n}"><span class="rank">${f.n}</span><span class="t"><b>فصل ${f.n}${f.name ? " — " + esc(f.name) : ""}</b><small>${f.size}/${C.SEASON_SIZE} فیلم · دیده ${f.watched} · امتیازدار ${f.rated}${f.avg != null ? " · میانگین " + num(f.avg, 2) : ""}</small>${bar(f.rated, C.SEASON_SIZE)}</span>${f.complete ? "🎉" : ""}</a>`; }).join("") || '<p class="mut">هنوز فصلی ندارید.</p>') +
      `<div class="acts" style="margin:10px 0"><a href="#/scmp"><button>⚖️ مقایسه‌ی دو فصل</button></a></div>
      <div class="card"><h3>افزودن فیلم دیده‌شده به فصل جاری</h3>${free.length ? `${picker("sadd", "🔍 جستجوی فیلم دیده‌شده…", "free")}${pk.sadd ? `<button class="pri" data-act="saddgo" style="margin-top:8px">افزودن به فصل جاری</button>` : ""}` : '<p class="mut">فیلم دیده‌شده‌ی بدون فصل وجود ندارد.</p>'}</div>` };
  }
  function vSeason(n) {
    const i = Number(n) - 1, ids = S.seasons[i]; if (!ids) return { title: "فصل", html: "<p>فصل پیدا نشد.</p>" };
    const f = C.seasonInfo(S, i), rows = C.seasonRanking(S, i, "final");
    const best = C.AW_FIELDS.map(([k, l, ic]) => { const r = C.seasonRanking(S, i, k)[0]; return r ? `<div class="line"><span>${ic} ${l}</span><a href="${link(r.m.id)}" style="color:var(--fg)">${esc(r.m.title)}</a><b>${num(r.v, 2)}</b></div>` : ""; }).join("");
    const plans = C.AW_FIELDS.map(([k]) => awBlock(i, k, false)).join("");
    return { title: "فصل " + n, html: `<div class="card"><h2>📅 فصل ${f.n}${f.name ? " — " + esc(f.name) : ""}</h2><p class="mut">${f.size}/${C.SEASON_SIZE} فیلم · دیده ${f.watched} · امتیازدار ${f.rated}${f.start ? " · شروع " + f.start : ""}${f.end ? " · پایان " + f.end : ""}${f.avg != null ? " · میانگین " + num(f.avg, 2) : ""}</p>${bar(f.rated, C.SEASON_SIZE)}
        <div class="field"><label>نام فصل</label><input type="text" id="sname" value="${esc(f.name)}" placeholder="اختیاری" style="width:60%;text-align:start"></div></div>
      <div class="card"><h2>🎞 فیلم‌ها (به ترتیب انتخاب)</h2>${ids.map((id, j) => { const m = S.movies[id]; return m ? `<div class="row"><span class="rank">${j + 1}</span><a class="t" href="${link(id)}" style="color:inherit;text-decoration:none"><b>${esc(m.title)}</b><small>${m.year || ""} · ${STATUS[U(id).status]} · 💠 ${num(U(id).final)}</small></a>
        <button class="sm" data-act="up" data-id="${esc(id)}">↑</button><button class="sm" data-act="down" data-id="${esc(id)}">↓</button><button class="sm bad" data-act="rmseason" data-id="${esc(id)}">✕</button></div>` : ""; }).join("")}</div>
      <div class="card"><h2>🏆 رتبه‌بندی فصل</h2>${rows.map((r, j) => `<a class="row" href="${link(r.m.id)}"><span class="rank">${j + 1}</span><span class="t"><b>${esc(r.m.title)}</b></span><span class="badge gold">${num(r.v)}</span></a>`).join("") || '<p class="mut">—</p>'}</div>
      <div class="card"><h2>⭐ بهترین‌ها در هر دسته</h2>${best || '<p class="mut">—</p>'}</div>
      <div class="card"><h2>🥇 نامزدها و مدال‌ها</h2><p class="mut">هر دسته را باز کن؛ «پیشنهاد خودکار» نامزدها و مدال‌ها را از روی امتیاز می‌گذارد، یا خودت برای هر فیلم انتخاب کن. هر مدال فقط به یک فیلم می‌رسد.</p>${plans}</div>` };
  }
  const MEDAL_ICON = { gold: "🥇", silver: "🥈", bronze: "🥉", "": "✨" };
  function awBlock(i, field, open) {
    const def = C.AW_FIELDS.find((f) => f[0] === field), ids = S.seasons[i] || [];
    const rows = ids.map((id) => ({ id, m: S.movies[id], v: C.fieldValue(S, id, field) })).filter((r) => r.m).sort((x, y) => (y.v ?? -1) - (x.v ?? -1));
    if (!rows.some((r) => r.v != null)) return "";
    const p = C.awardPlan(S, i, field), given = ids.filter((id) => field in U(id).aw);
    const gold = ids.find((id) => U(id).aw[field] === "gold"), sum = gold ? `🥇 ${esc(S.movies[gold].title)}` : given.length ? `${given.length} نامزد` : "ثبت نشده";
    return `<details id="aw-${field}" ${open ? "open" : ""}><summary>${def[2]} ${def[1]} <small class="mut">— ${sum}</small></summary>
      ${p.ambiguous ? `<p class="bad">⚠️ در امتیازها تساوی هست؛ مدال‌ها را خودت بده.</p>` : ""}
      <button class="sm" data-act="plan" data-n="${i + 1}" data-f="${field}">✨ پیشنهاد خودکار</button>
      ${rows.map((r) => `<div class="field"><label>${esc(r.m.title)} <small class="mut">${r.v != null ? num(r.v, 2) : "—"}</small></label>
        <select data-sa="${field}" data-id="${esc(r.id)}" style="width:auto"><option value="">—</option>${Object.entries(MEDAL_ICON).map(([k, ic]) => `<option value="${k || "nom"}" ${field in U(r.id).aw && U(r.id).aw[field] === k ? "selected" : ""}>${ic} ${{ gold: "طلا", silver: "نقره", bronze: "برنز", "": "نامزد" }[k]}</option>`).join("")}</select></div>`).join("")}</details>`;
  }
  function vSeasonCmp() {
    const sel = (id, v) => `<select id="${id}">${S.seasons.map((_, i) => `<option value="${i + 1}" ${Number(v) === i + 1 ? "selected" : ""}>فصل ${i + 1}</option>`).join("")}</select>`;
    const rows = S.seasons.length >= 2 ? C.compareSeasons(S, scmp.a - 1, scmp.b - 1).map((r) => { const w = r.a != null && r.b != null && r.a !== r.b ? (r.a > r.b ? "a" : "b") : "";
      return `<tr><td>${r.icon} ${r.label}</td><td class="${w === "a" ? "win" : ""}">${num(r.a, 2)}</td><td class="${w === "b" ? "win" : ""}">${num(r.b, 2)}</td></tr>`; }).join("") : "";
    return { title: "مقایسه‌ی فصل‌ها", html: `<div class="card">${sel("sa", scmp.a)}<div style="height:8px"></div>${sel("sb", scmp.b)}</div><div class="card">${rows ? `<table><tr><th></th><th>فصل ${scmp.a}</th><th>فصل ${scmp.b}</th></tr>${rows}</table>` : '<p class="mut">حداقل دو فصل لازم است.</p>'}</div>` };
  }

  // ---------- ranking ----------
  function vRanking() {
    const fields = [["m9", "🏆 رتبه M9 (نهایی، با جابه‌جایی دستی)"], ["technical", "📐 امتیاز فنی"], ["final", "💠 امتیاز نهایی"], ...C.CATS.map(([k, l, i]) => [k, i + " " + l])];
    const rows = C.ranking(S, rk.field, rk.dir), isM9 = rk.field === "m9";
    return { title: "رتبه‌ها", html: `<select id="rf">${fields.map(([k, l]) => `<option value="${k}" ${rk.field === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      <div class="chips"><span class="chip ${rk.dir === "d" ? "on" : ""}" data-act="rdir" data-v="d">بیشترین ↓</span><span class="chip ${rk.dir === "a" ? "on" : ""}" data-act="rdir" data-v="a">کمترین ↑</span>
      ${isM9 ? `<span class="chip" data-act="m9auto">${S.moein.mode === "manual" ? "↩︎ بازگشت به خودکار" : "حالت: خودکار"}</span>` : ""}</div>
      ${rows.map((r) => `<div class="row"><span class="rank">${r.place}</span><a class="t" href="${link(r.m.id)}" style="color:inherit;text-decoration:none"><b>${esc(r.m.title)}</b><small>${r.m.year || ""}${r.m.rank ? " · IMDb #" + r.m.rank : ""}</small></a><span class="badge gold">${num(r.v, 2)}</span>
        ${isM9 && rk.dir === "d" ? `<button class="sm" data-act="m9up" data-id="${esc(r.m.id)}">↑</button><button class="sm" data-act="m9dn" data-id="${esc(r.m.id)}">↓</button>` : ""}</div>`).join("") || '<p class="mut">هنوز امتیازی ثبت نشده.</p>'}` };
  }

  // ---------- more ----------
  function vMore() {
    const it = (h, i, t, d) => `<a class="row" href="${h}"><span class="rank">${i}</span><span class="t"><b>${t}</b><small>${d}</small></span></a>`;
    return { title: "بیشتر", html: it("#/wheel", "🎡", "گردونه", "آزاد، هوشمند یا با فیلتر") + it("#/search", "🧪", "جستجوی پیشرفته", "ترکیب نام، رتبه، سال، ژانر، کارگردان، امتیاز و فصل") + it("#/reviews", "📝", "جست‌وجو در نقدها", "بر اساس متن، بخش و لحن")
      + it("#/stats", "📊", "آمار و گزارش", "میانگین‌ها، دهه‌ها، کارگردان‌ها، ژانرها، تفاوت با IMDb") + it("#/time", "🕒", "تاریخچه تماشا", "زمان تماشا، نمودار ماهانه، فهرست تاریخ‌ها") + it("#/compare", "⚖️", "مقایسه‌ی فیلم‌ها", "دو فیلم کنار هم")
      + it("#/scmp", "🆚", "مقایسه‌ی فصل‌ها", "میانگین هر دسته") + it("#/hall", "🥇", "تالار افتخار", "بهترین‌ها، نامزدها، مدال‌ها و آرشیو") + it("#/data", "💾", "داده‌ها و بکاپ", "ورود، خروج، همگام‌سازی، گزارش") + it("#/settings", "⚙️", "تنظیمات", "مقیاس امتیاز، TMDB") + it("#/help", "📖", "راهنما", "معرفی بخش‌ها") };
  }

  // ---------- search ----------
  function vSearch() {
    const inp = (k, ph) => `<input type="text" data-sf="${k}" placeholder="${ph}" value="${esc(sf[k] || "")}">`;
    const crit = {}; let bad = "";
    if (sf.q) crit.q = sf.q; if (sf.genre) crit.genre = sf.genre; if (sf.director) crit.director = sf.director; if (sf.status) crit.status = sf.status;
    [["rank", 1, 250], ["year", 1870, 2100], ["rating", 0, 10], ["tech", 0, 10]].forEach(([k, lo, hi]) => { if (!sf[k]) return; if (sf[k] === "-") { crit[k] = "none"; return; } const r = C.parseRange(sf[k], lo, hi); if (r) crit[k] = r; else bad += ` «${k}»`; });
    if (sf.season) crit.season = sf.season === "-" ? "none" : sf.season;
    const res = Object.keys(crit).length ? C.find(S, crit) : [];
    return { title: "جستجوی پیشرفته", html: `<div class="card"><div class="two">${inp("q", "نام فیلم")}${inp("director", "کارگردان")}</div><div class="two" style="margin-top:8px">${inp("rank", "رتبه IMDb (مثلاً 1-50)")}${inp("year", "سال (مثلاً 1990-1999)")}</div>
      <div class="two" style="margin-top:8px">${inp("rating", "امتیاز من (9-10، یا - یعنی ندارد)")}${inp("tech", "امتیاز فنی (8-10)")}</div>
      <div class="two" style="margin-top:8px"><select data-sf="genre">${opts(genresAll(), sf.genre, "ژانر")}</select><select data-sf="status"><option value="">وضعیت</option><option value="watched" ${sf.status === "watched" ? "selected" : ""}>دیده‌شده</option><option value="unwatched" ${sf.status === "unwatched" ? "selected" : ""}>دیده‌نشده</option><option value="watchlist" ${sf.status === "watchlist" ? "selected" : ""}>لیست تماشا</option></select></div>
      <div style="margin-top:8px">${inp("season", "فصل (شماره، یا - یعنی بدون فصل)")}</div>${bad ? `<p class="bad">بازه‌ی نامعتبر:${bad}</p>` : ""}
      <div class="acts" style="margin-top:8px"><button class="pri" data-act="dosearch">جستجو</button><button data-act="clearsearch">پاک‌کردن</button></div></div>
      <p class="mut">${Object.keys(crit).length ? res.length + " فیلم" : "معیاری انتخاب کن."}</p>${res.slice(0, 100).map((m) => movieRow(m)).join("")}` };
  }
  function vReviews() {
    const res = C.searchReviews(S, rs);
    return { title: "نقدها", html: `<div class="card"><input type="search" data-rs="q" placeholder="جست‌وجو در متن نقدها" value="${esc(rs.q)}" style="margin-bottom:8px">
      <div class="two"><select data-rs="sec">${opts(C.SECTIONS.map((s) => s[0]), rs.sec, "همه‌ی بخش‌ها", (k) => C.SECTIONS.find((s) => s[0] === k)[2])}</select><select data-rs="tone">${opts(Object.keys(C.TONES), rs.tone, "همه‌ی لحن‌ها", (k) => C.TONES[k][0] + " " + C.TONES[k][1])}</select></div></div>
      <p class="mut">${res.length} مورد</p>${res.slice(0, 100).map((r) => `<a class="row" href="${link(r.m.id)}"><span class="t"><b>${esc(r.m.title)}</b><small>${esc(C.SECTIONS.find((s) => s[0] === r.sec)[2])} ${r.tone ? C.TONES[r.tone][0] : ""}</small><span>${esc(r.body.slice(0, 140))}</span></span></a>`).join("")}` };
  }

  // ---------- stats / time ----------
  function vStats() {
    const st = C.stats(S), mxd = Math.max(1, ...Object.values(st.decades)), mxs = Math.max(1, ...st.dist);
    const top = (arr) => arr.map(([k, n]) => `<div class="line"><span>${esc(k)}</span>${bar(n, arr[0][1])}<span style="width:30px;text-align:left">${n}</span></div>`).join("") || '<p class="mut">—</p>';
    return { title: "آمار و گزارش", html: `<div class="grid"><div class="stat"><b>${st.watched}</b>دیده‌شده</div><div class="stat"><b>${st.rated}</b>امتیازدار</div>
      <div class="stat"><b>${st.avgFinal != null ? num(st.avgFinal, 2) : "—"}</b>میانگین نهایی</div><div class="stat"><b>${st.avgTech != null ? num(st.avgTech, 2) : "—"}</b>میانگین فنی</div>
      <div class="stat"><b>${num(st.hours, 1)}</b>ساعت تماشا</div><div class="stat"><b>${st.diff != null ? num(st.diff, 2) : "—"}</b>میانگین تفاوت با IMDb${st.diffN ? ` (${st.diffN} فیلم)` : ""}</div></div>
      <div class="card" style="margin-top:12px"><h2>میانگین معیارها</h2>${st.catAvg.map((c) => `<div class="line"><span>${c.icon} ${c.label}</span>${bar(c.avg, 10)}<span style="width:40px;text-align:left">${num(c.avg, 1)}</span></div>`).join("")}</div>
      <div class="card"><h2>پراکندگی امتیاز نهایی</h2>${st.dist.map((n, i) => `<div class="line"><span>${i}${i < 10 ? "–" + (i + 1) : ""}</span>${bar(n, mxs)}<span style="width:30px;text-align:left">${n}</span></div>`).join("")}</div>
      <div class="card"><h2>دیده‌شده‌ها به تفکیک دهه</h2>${Object.keys(st.decades).sort().map((d) => `<div class="line"><span>دهه ${d}</span>${bar(st.decades[d], mxd)}<span style="width:30px;text-align:left">${st.decades[d]}</span></div>`).join("") || '<p class="mut">—</p>'}</div>
      <div class="card"><h2>🎬 کارگردان‌ها</h2>${top(st.directors)}<h2>🎭 ژانرها</h2>${top(st.genres)}</div>
      <div class="card"><h2>🏆 بهترین‌ها</h2>${st.top.map((r) => movieRow(r.m)).join("") || "—"}<h2>⬇️ ضعیف‌ترین‌ها</h2>${st.bottom.map((r) => movieRow(r.m)).join("") || "—"}</div>` };
  }
  function vTime() {
    const st = C.stats(S), mon = C.monthly(S, new Date(), 12), mx = Math.max(1, ...mon.map((m) => m.n));
    const watched = movies().filter((m) => U(m.id).status === "watched").sort((a, b) => (U(b.id).watched_at || "").localeCompare(U(a.id).watched_at || ""));
    const fmt = (min) => { const h = Math.floor(min / 60); return h ? `${h} ساعت و ${min % 60} دقیقه` : `${min} دقیقه`; };
    return { title: "تاریخچه تماشا", html: `<div class="grid"><div class="stat"><b>${num(st.hours, 1)}</b>ساعت تماشا</div><div class="stat"><b>${st.watched}</b>فیلم</div><div class="stat"><b>${st.reviews}</b>بخش نقد</div><div class="stat"><b>${st.spins}</b>چرخش گردونه</div></div>
      <div class="card" style="margin-top:12px"><h2>۱۲ ماه اخیر</h2>${mon.map((m) => `<div class="line"><span>${m.key}</span>${bar(m.n, mx)}<span style="width:70px;text-align:left">${m.n} · ${Math.round(m.minutes / 60)}h</span></div>`).join("")}</div>
      <div class="card"><h2>فهرست تماشا</h2>${watched.map((m) => movieRow(m, `<span class="badge">${U(m.id).watched_at || "بدون تاریخ"}</span>`)).join("")}</div>` };
  }
  function vCompare() {
    let table = "";
    if (pk.a && pk.b && S.movies[pk.a] && S.movies[pk.b]) {
      const rows = [["technical", "📐 امتیاز فنی"], ...C.CATS.map(([k, l, i]) => [k, i + " " + l]), ["final", "💠 امتیاز نهایی"]].map(([k, l]) => { const a = C.fieldValue(S, pk.a, k), b = C.fieldValue(S, pk.b, k), w = a != null && b != null && a !== b ? (a > b ? "a" : "b") : "";
        return `<tr><td>${l}</td><td class="${w === "a" ? "win" : ""}">${a != null ? num(a, 2) : "—"}</td><td class="${w === "b" ? "win" : ""}">${b != null ? num(b, 2) : "—"}</td></tr>`; }).join("");
      table = `<table><tr><th></th><th>${esc(S.movies[pk.a].title)}</th><th>${esc(S.movies[pk.b].title)}</th></tr>${rows}</table>`;
    }
    return { title: "مقایسه", html: `<div class="card"><p class="mut">نام فیلم را بنویس؛ هر کلمه‌ی بیشتر، نتیجه را محدودتر می‌کند.</p>${picker("a", "🔍 فیلم اول…", "all")}<div style="height:8px"></div>${picker("b", "🔍 فیلم دوم…", "all")}</div><div class="card">${table || '<p class="mut">دو فیلم را انتخاب کن. معیارهای ثبت‌نشده با «—» نشان داده می‌شوند.</p>'}</div>` };
  }

  // ---------- wheel ----------
  function vWheel() {
    const chip = (v, l) => `<span class="chip ${wheel.mode === v ? "on" : ""}" data-act="wmode" data-v="${v}">${l}</span>`;
    const pool = C.wheelPool(S, wheel.mode, wheel), p = wheel.picked && S.movies[wheel.picked], hist = S.wheel_spins.slice(-10).reverse();
    return { title: "گردونه", html: `<div class="card"><div class="chips">${chip("free", "آزاد")}${chip("smart", "هوشمند (ندیده‌ها)")}${chip("filter", "با فیلتر")}</div>
      ${wheel.mode === "filter" ? `<div class="two"><select data-wf="genre">${opts(genresAll(), wheel.genre, "ژانر")}</select><select data-wf="decade">${opts(decadesAll(), wheel.decade, "دهه", (d) => "دهه " + d)}</select></div>
        <select data-wf="status" style="margin-top:8px"><option value="">همه</option><option value="unwatched" ${wheel.status === "unwatched" ? "selected" : ""}>دیده‌نشده‌ها</option><option value="watchlist" ${wheel.status === "watchlist" ? "selected" : ""}>لیست تماشا</option></select>` : ""}
      <p class="mut">${pool.length} فیلم در گردونه</p><div class="big" id="wv">${p ? esc(p.title) : "🎡"}</div><button class="pri" data-act="spin" style="width:100%">بچرخون!</button>
      ${p ? `<div class="acts" style="margin-top:8px"><a href="${link(p.id)}"><button>باز کردن فیلم</button></a><button data-act="wseason" data-id="${esc(p.id)}">➕ افزودن به فصل جاری</button></div>` : ""}</div>
      <div class="card"><h3>تاریخچه‌ی چرخش‌ها</h3>${hist.map((w) => `<div class="hist"><small>${esc((w.t || "").slice(0, 16).replace("T", " "))} · ${esc(w.mode)}</small> ${esc(w.title || "")}</div>`).join("") || '<p class="mut">—</p>'}</div>` };
  }

  // ---------- hall ----------
  function vHall() {
    const h = C.hall(S), lb = C.leaderboard(S).slice(0, 10);
    const names = (a) => a.map((m) => `<a href="${link(m.id)}" style="color:var(--fg)">${esc(m.title)}</a>`).join("، ");
    return { title: "تالار افتخار", html: `<div class="card"><h2>⭐ بهترین فیلم هر دسته</h2>${h.map((x) => x.best ? `<div class="line"><span>${x.icon} ${x.label}</span><a href="${link(x.best.id)}" style="color:var(--fg)">${esc(x.best.title)}</a></div>` : "").join("") || '<p class="mut">—</p>'}</div>
      <div class="card"><h2>🏅 پرافتخارترین‌ها</h2>${lb.map((r) => `<a class="row" href="${link(r.m.id)}"><span class="t"><b>${esc(r.m.title)}</b></span><span class="badge gold">🥇${r.gold} 🥈${r.silver} 🥉${r.bronze} ✨${r.noms}</span></a>`).join("") || '<p class="mut">هنوز جایزه‌ای ثبت نشده.</p>'}</div>
      <div class="card"><h2>🗂 آرشیو برندگان</h2>${h.filter((x) => x.gold.length || x.silver.length || x.bronze.length || x.nominees.length).map((x) => `<h3>${x.icon} ${x.label}</h3>${x.gold.length ? `<p>🥇 ${names(x.gold)}</p>` : ""}${x.silver.length ? `<p>🥈 ${names(x.silver)}</p>` : ""}${x.bronze.length ? `<p>🥉 ${names(x.bronze)}</p>` : ""}${x.nominees.length ? `<p class="mut">✨ ${names(x.nominees)}</p>` : ""}`).join("") || '<p class="mut">—</p>'}</div>` };
  }

  // ---------- data, settings, help ----------
  function vData() {
    const un = C.unlinked(S).length, total = movies().filter((m) => m.rank).length;
    return { title: "داده‌ها و بکاپ", html: `
      <div class="card"><h2>🔄 فهرست ۲۵۰ فیلم</h2><p class="mut">اکنون ${total} فیلم با رتبه در برنامه است. همگام‌سازی فهرست، رتبه‌ها، پوستر، ژانر، کارگردان و خلاصه را می‌گیرد و داده‌های شخصی تو را نگه می‌دارد.</p><button class="pri" data-act="sync">همگام‌سازی فهرست و پوسترها</button>
        ${un ? `<p class="mut" style="margin-top:8px">${un} فیلم شخصی هنوز به فهرست IMDb وصل نشده‌اند (مثلاً نام متفاوت). در صفحه‌ی هر فیلم «پیوند با فیلم فهرست» هست.</p>` : ""}</div>
      <div class="card"><h2>📥 وارد کردن فایل</h2><p class="mut">بکاپ بات تلگرام (JSON؛ شامل کل فهرست و همه‌ی داده‌ها)، بکاپ همین اپ، امتیازها (CSV؛ حتی خروجی Notion) یا فهرست فیلم‌ها. نوع فایل خودکار شناسایی می‌شود.</p>
        <div class="field"><label>مقیاس امتیاز در CSV</label><select id="isc" style="width:auto"><option value="5" ${importScale === 5 ? "selected" : ""}>۰ تا ۵ (×۲)</option><option value="10" ${importScale === 10 ? "selected" : ""}>۰ تا ۱۰</option></select></div><input type="file" id="file" accept=".json,.csv,text/csv,application/json"></div>
      <div class="card"><h2>🔒 حریم خصوصی و انتقال</h2><p class="mut">داده‌ها فقط در مرورگر همین دستگاه ذخیره می‌شوند و جایی ارسال نمی‌شوند. هرکس لینک برنامه را باز کند، برنامه‌ی خالی خودش را می‌بیند. برای انتقال به گوشی دیگر: «بکاپ کامل» را بگیر، برای خودت بفرست و در گوشی دیگر «وارد کردن فایل» را بزن.</p></div>
      <div class="card"><h2>💾 خروجی</h2><div class="acts"><button class="pri" data-act="export">بکاپ کامل (JSON)</button><button data-act="exportcsv">امتیازها (CSV)</button><button data-act="report">گزارش HTML/PDF</button></div></div>` };
  }
  function vSettings() {
    return { title: "تنظیمات", html: `<div class="card"><div class="field"><label>مقیاس ورود امتیاز</label><select id="sc" style="width:auto"><option value="10" ${S.settings.scale === 10 ? "selected" : ""}>۰ تا ۱۰</option><option value="5" ${S.settings.scale === 5 ? "selected" : ""}>۰ تا ۵</option></select></div>
      <div class="field"><label>تعداد نامزدهای هر جایزه</label><select id="nm" style="width:auto">${[3, 4, 5].map((n) => `<option ${S.settings.nominees === n ? "selected" : ""}>${n}</option>`).join("")}</select></div>
      <div class="field"><label>همگام‌سازی خودکار هنگام باز کردن (اگر فهرست ناقص باشد)</label><input type="checkbox" id="as" ${S.settings.autoSync !== false ? "checked" : ""} style="width:auto"></div></div>
      <div class="card"><h2>🖼 TMDB (اختیاری)</h2><p class="mut">برای پوستر با کیفیت، عنوان و خلاصه‌ی فارسی. توکن «API Read Access Token» یا کلید API حساب TMDB خودت را بگذار؛ فقط روی همین دستگاه می‌ماند.</p><input type="text" id="tm" value="${esc(S.settings.tmdb || "")}" placeholder="توکن یا کلید" style="direction:ltr"></div>
      <div class="card"><h2>👤 پروفایل</h2><p class="mut">هر گوشی خودش داده‌ی جدا دارد. اگر چند نفر از یک مرورگر استفاده می‌کنند، برای هرکس یک پروفایل جدا بساز.</p>
        <select id="prof">${PROFILES.map((p) => `<option ${p === CUR ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>
        <div class="acts" style="margin-top:8px"><button data-act="newprof">➕ پروفایل جدید</button>${CUR !== "اصلی" ? `<button class="bad" data-act="delprof">حذف این پروفایل</button>` : ""}</div></div>
      <div class="card"><button class="bad" data-act="reset">🗑 پاک‌کردن همه‌ی داده‌های این پروفایل</button></div>` };
  }
  function vHelp() {
    const t = [["🎞 فیلم‌ها", "فهرست ۲۵۰ فیلم با فیلتر (وضعیت، ژانر، دهه) و مرتب‌سازی، تغییر رتبه IMDb و صفحه‌ی فیلم با پوستر. در صفحه‌ی فیلم: وضعیت و تاریخ، ۱۰ معیار، امتیاز نهایی جدا، پرونده‌ی نقد با لحن، تاریخچه‌ها، جوایز و فصل."],
      ["📝 نقد", "۱۰ بخش برای هر فیلم؛ هر بخش لحن مثبت، خنثی یا منفی دارد و نسخه‌های قبلی قابل بازگردانی‌اند. در «جست‌وجو در نقدها» با متن، بخش و لحن پیدا کن."],
      ["🏆 رتبه‌ها", "M9 Rank بر پایه‌ی امتیاز نهایی (بعد امتیاز فنی) با جابه‌جایی دستی؛ رتبه‌بندی بر اساس هر معیار."], ["📅 فصل‌ها", "هر فصل ۱۰ فیلم به ترتیب انتخابت. صفحه‌ی فصل: پیشرفت، تاریخ‌ها، رتبه‌بندی، بهترین‌ها و ثبت جوایز. با کامل‌شدن فصل یادآوری می‌آید."],
      ["🥇 تالار افتخار", "بهترین هر دسته، نامزد و مدال هر فصل (در تساوی تصمیم با توست)، پرافتخارترین‌ها و آرشیو."], ["🎡 گردونه", "آزاد، هوشمند یا با فیلتر؛ تاریخچه‌ی چرخش‌ها."],
      ["📊 آمار", "میانگین‌ها، دهه‌ها، کارگردان‌ها، ژانرها، تفاوت با IMDb، پراکندگی، زمان تماشا و نمودار ماهانه."], ["💾 بکاپ", "بکاپ کامل JSON، CSV و گزارش HTML. بکاپ بات تلگرام را هم می‌شود وارد کرد."]];
    return { title: "راهنما", html: t.map(([a, b]) => `<div class="card"><h3>${a}</h3><p>${b}</p></div>`).join("") + `<div class="card"><p class="mut">داده‌ها فقط روی همین دستگاه ذخیره می‌شوند؛ گاهی بکاپ بگیر. امتیازها همیشه از ۱۰ ذخیره می‌شوند.</p></div>` };
  }

  // ---------- network: sync, poster data ----------
  async function getJSON(url) { const r = await fetch(url, { headers: { Accept: "application/json" } }); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
  async function syncList(silent) {
    if (syncing) return; syncing = true; if (!silent) toast("در حال دریافت فهرست…");
    let api = null, gh = null;
    try { api = C.catalogueFromPayload(await getJSON(SRC_API)); if (api.length < 200) api = null; } catch (e) { console.warn("api", e); }
    try { gh = C.catalogueFromPayload(await getJSON(SRC_GH)); if (gh.length < 200) gh = null; } catch (e) { console.warn("gh", e); }
    syncing = false;
    if (!api && !gh) { if (!silent) toast("دریافت نشد؛ بکاپ بات یا فایل فهرست را وارد کن."); return false; }
    const r = C.mergeCatalogue(S, api || gh); if (api && gh) C.enrich(S, gh);
    save(); toast(`فهرست به‌روز شد: ${r.added} جدید، ${r.updated} به‌روزرسانی${api && gh ? "، با پوستر" : ""}`); route(); return true;
  }
  async function ensureMeta(id) {
    const m = S.movies[id], t = (S.settings.tmdb || "").trim(); if (!m || !t || m.tmdb || !/^tt\d+$/.test(id)) return;
    try {
      const url = `https://api.themoviedb.org/3/find/${id}?external_source=imdb_id&language=fa-IR` + (t.length > 40 ? "" : "&api_key=" + encodeURIComponent(t));
      const res = await fetch(url, { headers: t.length > 40 ? { Authorization: "Bearer " + t } : {} }); if (!res.ok) throw new Error("HTTP " + res.status);
      const x = ((await res.json()).movie_results || [])[0]; m.tmdb = true;
      if (x) { if (x.poster_path) m.poster = "https://image.tmdb.org/t/p/w500" + x.poster_path; if (x.overview) m.plot_fa = x.overview; if (x.title && x.title !== m.title) m.title_fa = x.title; }
      save(); const hero = document.getElementById("hero"); if (hero && location.hash.endsWith(encodeURIComponent(id))) hero.innerHTML = heroHtml(m);
    } catch (e) { console.warn("tmdb", e); }
  }

  // ---------- events ----------
  function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  const curId = () => decodeURIComponent(location.hash.split("/")[2] || "");
  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act]"); if (!el) return;
    const a = el.dataset.act, v = el.dataset.v, id = el.dataset.id || curId();
    switch (a) {
      case "pick": pk[el.dataset.k] = id; route(); break;
      case "unpick": pk[el.dataset.k] = ""; route(); setTimeout(() => { const i = document.querySelector(`[data-pki="${el.dataset.k}"]`); if (i) i.focus(); }, 60); break;
      case "status": mv.status = v; mv.limit = 60; route(); break;
      case "more": mv.limit += 60; document.getElementById("list").innerHTML = listHtml(); break;
      case "addmovie": { const t = document.getElementById("nt").value.trim(), y = Number(C.latin(document.getElementById("ny").value)) || null; if (!t) return toast("نام فیلم را بنویس."); const m = C.addMovie(S, { title: t, year: y }); save(); go(link(m.id)); break; }
      case "mstatus": C.setStatus(S, id, v, today()); save(); route(); break;
      case "toseason": { if (U(id).status !== "watched") C.setStatus(S, id, "watched", today()); const n = C.addToSeason(S, id); save(); toast("به فصل " + n + " اضافه شد"); route(); break; }
      case "wseason": { const n = C.addToSeason(S, id); save(); toast("به فصل " + n + " اضافه شد"); break; }
      case "unseason": case "rmseason": C.removeFromSeason(S, id); save(); route(); break;
      case "up": C.moveInSeason(S, id, -1); save(); route(); break;
      case "down": C.moveInSeason(S, id, 1); save(); route(); break;
      case "saddgo": if (pk.sadd) { C.addToSeason(S, pk.sadd); pk.sadd = ""; save(); route(); } break;
      case "plan": { const n = Number(el.dataset.n) - 1, f = el.dataset.f, ok = C.applyAwardPlan(S, n, f); save(); toast(ok ? "ثبت شد" : "تساوی دارد؛ دستی انتخاب کن"); document.getElementById("aw-" + f).outerHTML = awBlock(n, f, true); break; }
      case "ann": S.announced.push(Number(el.dataset.n)); save(); route(); break;
      case "rdir": rk.dir = v; route(); break;
      case "m9up": C.moveM9(S, id, -1); save(); route(); break;
      case "m9dn": C.moveM9(S, id, 1); save(); route(); break;
      case "m9auto": C.m9Auto(S); save(); toast("به حالت خودکار برگشت"); route(); break;
      case "wmode": wheel.mode = v; wheel.picked = null; route(); break;
      case "spin": spin(); break;
      case "tone": { const sec = el.dataset.sec; C.setReview(S, curId(), sec, { tone: v || null }); save(); document.getElementById("rv-" + sec).innerHTML = revHtml(curId(), C.SECTIONS.find((s) => s[0] === sec)); break; }
      case "restore": C.restoreReview(S, curId(), Number(el.dataset.i)); save(); toast("بازگردانی شد"); route(); break;
      case "link": { const to = pk.lk; if (to && C.linkMovie(S, curId(), to)) { pk.lk = ""; save(); toast("پیوند خورد"); go(link(to)); } break; }
      case "cmpwith": pk.a = curId(); pk.b = ""; break;
      case "dosearch": route(); break;
      case "clearsearch": Object.keys(sf).forEach((k) => delete sf[k]); route(); break;
      case "delmovie": if (confirm("این فیلم و همه‌ی امتیازها و نقدش حذف شود؟")) { C.removeFromSeason(S, id); delete S.movies[id]; delete S.user[id]; save(); go("#/movies"); } break;
      case "export": download("m9-backup-" + today() + ".json", C.exportJSON(S), "application/json"); break;
      case "exportcsv": download("m9-scores.csv", C.csvScores(S), "text/csv"); break;
      case "report": download("m9-report.html", C.htmlReport(S), "text/html"); toast("فایل را باز کن و Print ← Save as PDF"); break;
      case "sync": await syncList(false); break;
      case "reset": if (confirm("همه‌ی داده‌های این پروفایل پاک شود؟ (قبلش بکاپ بگیر)")) { S = C.fromSeed(window.M9_SEED); save(); toast("پاک شد"); route(); } break;
      case "newprof": { const name = (prompt("نام پروفایل جدید:") || "").trim(); if (name && !PROFILES.includes(name)) { PROFILES.push(name); localStorage.setItem("m9profiles", JSON.stringify(PROFILES)); localStorage.setItem("m9current", name); location.hash = "#/"; location.reload(); } break; }
      case "delprof": if (CUR !== "اصلی" && confirm(`پروفایل «${CUR}» و همه‌ی داده‌هایش حذف شود؟`)) { localStorage.removeItem(KEY); localStorage.setItem("m9profiles", JSON.stringify(PROFILES.filter((p) => p !== CUR))); localStorage.setItem("m9current", "اصلی"); location.hash = "#/"; location.reload(); } break;
    }
  });
  document.addEventListener("input", (e) => { if (e.target.dataset.pki) pickResults(e.target.dataset.pki, e.target.value, e.target.closest(".pick").dataset.scope); else if (e.target.id === "q") { mv.q = e.target.value; mv.limit = 60; document.getElementById("list").innerHTML = listHtml(); } else if (e.target.dataset.rs === "q") { rs.q = e.target.value; clearTimeout(input.h); input.h = setTimeout(route, 350); } });
  function input() {}
  document.addEventListener("focusin", (e) => { if (e.target.dataset && e.target.dataset.pki) pickResults(e.target.dataset.pki, e.target.value, e.target.closest(".pick").dataset.scope); });
  document.addEventListener("change", (e) => {
    const t = e.target, id = curId(), d = t.dataset;
    if (t.id === "sort") { mv.sort = t.value; document.getElementById("list").innerHTML = listHtml(); }
    else if (t.id === "fg") { mv.genre = t.value; document.getElementById("list").innerHTML = listHtml(); }
    else if (t.id === "fd") { mv.decade = t.value; document.getElementById("list").innerHTML = listHtml(); }
    else if (t.id === "rf") { rk.field = t.value; route(); }
    else if (t.id === "sa" || t.id === "sb") { scmp[t.id === "sa" ? "a" : "b"] = Number(t.value); route(); }
    else if (t.id === "sc") { S.settings.scale = Number(t.value); save(); toast("ذخیره شد"); }
    else if (t.id === "nm") { S.settings.nominees = Number(t.value); save(); toast("ذخیره شد"); }
    else if (t.id === "as") { S.settings.autoSync = t.checked; save(); }
    else if (t.id === "tm") { S.settings.tmdb = t.value.trim(); Object.values(S.movies).forEach((m) => delete m.tmdb); save(); toast("ذخیره شد"); }
    else if (t.id === "isc") importScale = Number(t.value);
    else if (t.id === "prof") { localStorage.setItem("m9current", t.value); location.hash = "#/"; location.reload(); }
    else if (t.id === "sname") { const n = Number(location.hash.split("/")[2]); if (t.value.trim()) S.seasonNames[n] = t.value.trim(); else delete S.seasonNames[n]; save(); toast("ذخیره شد"); }
    else if (t.id === "wd") { const u = C.ensureUser(S, id); u.watched_at = t.value || null; if (t.value) u.status = "watched"; save(); }
    else if (d.sf) { sf[d.sf] = t.value.trim(); route(); }
    else if (d.rs) { rs[d.rs] = t.value; route(); }
    else if (d.wf) { wheel[d.wf] = t.value; wheel.picked = null; route(); }
    else if (d.score) {
      const r = C.parseInput(t.value, S.settings.scale), cur = d.score === "final" ? U(id).final : U(id).scores[d.score];
      if (!r) { toast("عدد معتبر نیست (۰ تا " + S.settings.scale + ")"); t.value = C.toInput(cur, S.settings.scale); return; }
      const val = r.clear ? null : r.value; if (d.score === "final") C.setFinal(S, id, val); else C.setScore(S, id, d.score, val);
      const u = C.ensureUser(S, id); if (val != null && !u.status) C.setStatus(S, id, "watched", today());
      save(); document.getElementById("sum").innerHTML = summary(id); t.value = C.toInput(val, S.settings.scale);
    } else if (d.sa) { const n = Number(location.hash.split("/")[2]) - 1, v = t.value; C.setSeasonAward(S, n, d.sa, d.id, v === "" ? null : v === "nom" ? "" : v); save(); document.getElementById("aw-" + d.sa).outerHTML = awBlock(n, d.sa, true); }
    else if (d.aw) { const v = t.value; C.setAward(S, id, d.aw, v === "" ? null : v === "nom" ? "" : v); save(); }
    else if (d.rev) { C.setReview(S, id, d.rev, { body: t.value }); save(); toast("نقد ذخیره شد"); }
    else if (d.notes) { C.ensureUser(S, id).notes = t.value; save(); }
    else if (t.id === "file") importFile(t.files[0]);
  });

  function spin() {
    if (wheel.busy) return; const pool = C.wheelPool(S, wheel.mode, wheel); if (!pool.length) return toast("گردونه خالی است.");
    wheel.busy = true; const box = document.getElementById("wv"), total = 22 + Math.floor(Math.random() * 10); let n = 0;
    (function tick() { const m = pool[Math.floor(Math.random() * pool.length)]; box.textContent = m.title; n++;
      if (n < total) setTimeout(tick, 60 + n * 9); else { wheel.busy = false; wheel.picked = m.id; C.logSpin(S, wheel.mode, m, pool.length, wheel.mode === "filter" ? { genre: wheel.genre, decade: wheel.decade, status: wheel.status } : null); save(); route(); } })();
  }
  async function importFile(file) {
    if (!file) return;
    try {
      const text = await file.text(); let msg; const tt = text.trim();
      if (/\.json$/i.test(file.name) || tt.startsWith("{") || tt.startsWith("[")) {
        const d = JSON.parse(text);
        if (d && d.format === "m9-app") { if (Object.keys(S.user).length && !confirm("همه‌ی داده‌ی فعلی با این بکاپ جایگزین شود؟")) return; S = C.importAppJSON(text); msg = "بکاپ اپ بازیابی شد"; }
        else if (d && d.format === "imdb250-m9-backup") { const r = C.importBotBackup(S, d); msg = `بکاپ بات: ${r.catalogue} فیلم فهرست، ${r.movies} فیلم شخصی، ${r.seasons} فصل، ${r.reviews} نقد`; }
        else { const r = C.mergeCatalogue(S, C.catalogueFromPayload(d)); msg = `فهرست: ${r.added} جدید، ${r.updated} به‌روزرسانی`; }
      } else {
        const rows = C.parseCSV(text), keys = Object.keys(rows[0] || {}).map(C.headerKey);
        if (keys.includes("imdb_id") && keys.includes("rank") && !keys.includes("final") && !keys.includes("story")) {
          const r = C.mergeCatalogue(S, rows.map((x) => ({ id: x.imdb_id, rank: x.imdb_rank || x.rank, title: x.title_en || x.title, year: x.release_year || x.year, rating: x.imdb_rating, runtime: x.runtime_minutes, title_fa: x.title_fa, director: x.director, genres: x.genres })));
          msg = `فهرست: ${r.added} جدید، ${r.updated} به‌روزرسانی`;
        } else { const r = C.importScores(S, rows, importScale); msg = `امتیازها: ${r.updated} به‌روزرسانی، ${r.created} فیلم جدید` + (r.skipped.length ? `، ${r.skipped.length} ردیف نادیده` : ""); }
      }
      save(); toast(msg); route();
    } catch (err) { console.warn(err); toast("فایل خوانده نشد: " + err.message); }
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (!location.hash) location.hash = "#/"; route();
  if (S.settings.autoSync !== false && !autoTried && navigator.onLine !== false && movies().filter((m) => m.rank).length < 200) { autoTried = true; setTimeout(() => syncList(true), 800); }
  window.__m9 = { get state() { return S; } };
})();
