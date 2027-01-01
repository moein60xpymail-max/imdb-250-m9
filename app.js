(function () {
  "use strict";
  const C = window.M9Core;
  const KEY = "m9app";
  const API_URL = "https://imdb-top250.mmdju.workers.dev/top250";
  let S = load();
  const $app = document.getElementById("app"), $title = document.getElementById("title");
  const mv = { q: "", status: "all", sort: "rank", limit: 60 };
  const rk = { field: "m9", dir: "d" };
  const cmp = { a: "", b: "" };
  const wheel = { pool: "unwatched", busy: false, picked: null };
  let importScale = 5;

  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) return C.migrate(JSON.parse(raw)); } catch (e) { console.warn(e); }
    return C.fromSeed(window.M9_SEED);
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("ذخیره‌سازی پر است؛ بکاپ بگیر."); } }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = C.num;
  function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 2200); }
  const movies = () => Object.values(S.movies);
  const U = (id) => C.getUser(S, id);
  const STATUS = { watched: "✅ دیده‌شده", watchlist: "🔖 لیست تماشا", "": "⬜ ندیده" };

  // ---------- router ----------
  function route() {
    const h = location.hash.replace(/^#\/?/, "");
    const [page, arg] = h.split("/");
    const p = page || "home";
    document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("on", a.dataset.t === tabOf(p)));
    let view;
    switch (p) {
      case "home": view = vHome(); break;
      case "movies": view = vMovies(); break;
      case "movie": view = vMovie(decodeURIComponent(arg || "")); break;
      case "seasons": view = vSeasons(); break;
      case "ranking": view = vRanking(); break;
      case "more": view = vMore(); break;
      case "stats": view = vStats(); break;
      case "compare": view = vCompare(); break;
      case "wheel": view = vWheel(); break;
      case "hall": view = vHall(); break;
      case "data": view = vData(); break;
      default: view = { title: "پیدا نشد", html: "<p>صفحه‌ای پیدا نشد.</p>" };
    }
    $title.textContent = view.title; $app.innerHTML = view.html; window.scrollTo(0, 0);
    document.getElementById("back").style.visibility = p === "home" ? "hidden" : "visible";
    if (view.after) view.after();
  }
  const tabOf = (p) => ({ movie: "movies", stats: "more", compare: "more", wheel: "more", hall: "more", data: "more" }[p] || p);
  window.addEventListener("hashchange", route);
  document.getElementById("back").addEventListener("click", () => { if (window.history.length > 1) window.history.back(); else location.hash = "#/"; });
  function go(h) { location.hash = h; }

  // ---------- views ----------
  function movieRow(m) {
    const u = U(m.id), f = u.final, s = C.seasonOf(S, m.id);
    return `<a class="row" href="#/movie/${encodeURIComponent(m.id)}"><span class="rank">${m.rank ? "#" + m.rank : "—"}</span>
      <span class="t"><b>${esc(m.title)}</b><small>${m.year || "—"} · ${STATUS[u.status] || ""}${s ? " · فصل " + s : ""}</small></span>
      ${f != null ? `<span class="badge gold">💠 ${num(f)}</span>` : ""}</a>`;
  }
  function vHome() {
    const st = C.stats(S);
    const last = S.seasons.length ? S.seasons[S.seasons.length - 1] : [];
    return { title: "IMDb 250 M9", html: `
      <div class="grid">
        <div class="stat"><b>${st.watched}</b>فیلم دیده‌شده</div>
        <div class="stat"><b>${st.avgFinal != null ? num(st.avgFinal, 2) : "—"}</b>میانگین امتیاز نهایی</div>
        <div class="stat"><b>${S.seasons.length}</b>فصل</div>
        <div class="stat"><b>${st.medals}</b>🥇 مدال طلا</div>
      </div>
      <div class="card" style="margin-top:12px"><h2>📅 فصل جاری</h2>
        ${S.seasons.length ? `<p class="mut">فصل ${S.seasons.length}: ${last.length} از ${C.SEASON_SIZE} فیلم${last.length >= C.SEASON_SIZE ? " — کامل شد 🎉" : ""}</p>` : `<p class="mut">هنوز فصلی ندارید.</p>`}
        <a href="#/seasons"><button>باز کردن فصل‌ها</button></a></div>
      <div class="card"><h2>🏆 بهترین‌ها</h2>${st.top.length ? st.top.map((r) => movieRow(r.m)).join("") : '<p class="mut">هنوز امتیازی ثبت نشده.</p>'}</div>
      <div class="card"><h2>🎡 امشب چی ببینم؟</h2><a href="#/wheel"><button class="pri">گردونه</button></a></div>` };
  }
  function filteredMovies() {
    const q = C.norm(mv.q);
    let list = movies().filter((m) => {
      const u = U(m.id);
      if (q && !C.norm(m.title).includes(q) && !String(m.year).includes(q)) return false;
      if (mv.status === "watched") return u.status === "watched";
      if (mv.status === "watchlist") return u.status === "watchlist";
      if (mv.status === "unwatched") return u.status !== "watched";
      if (mv.status === "rated") return u.final != null;
      return true;
    });
    const by = {
      rank: (a, b) => (a.rank ?? 1e6) - (b.rank ?? 1e6), year: (a, b) => (b.year || 0) - (a.year || 0),
      mine: (a, b) => (U(b.id).final ?? -1) - (U(a.id).final ?? -1), name: (a, b) => a.title.localeCompare(b.title),
    }[mv.sort];
    return list.sort(by);
  }
  function listHtml() {
    const all = filteredMovies(), part = all.slice(0, mv.limit);
    return `<p class="mut">${all.length} فیلم</p>` + (part.map(movieRow).join("") || '<p class="mut">چیزی پیدا نشد.</p>') +
      (all.length > part.length ? `<button data-act="more">نمایش بیشتر</button>` : "");
  }
  function vMovies() {
    const chip = (v, l) => `<span class="chip ${mv.status === v ? "on" : ""}" data-act="status" data-v="${v}">${l}</span>`;
    return { title: "فیلم‌ها", html: `
      <input type="search" id="q" placeholder="جستجوی نام یا سال…" value="${esc(mv.q)}">
      <div class="chips">${chip("all", "همه")}${chip("watched", "دیده‌شده")}${chip("rated", "امتیازدار")}${chip("unwatched", "ندیده")}${chip("watchlist", "لیست تماشا")}</div>
      <select id="sort"><option value="rank">مرتب‌سازی: رتبه IMDb</option><option value="year">سال (جدیدترین)</option><option value="mine">امتیاز من</option><option value="name">نام</option></select>
      <div id="list" style="margin-top:10px">${listHtml()}</div>
      <div class="card" style="margin-top:14px"><h3>افزودن فیلم دستی</h3>
        <input type="text" id="nt" placeholder="نام انگلیسی فیلم" style="margin-bottom:8px">
        <input type="text" id="ny" placeholder="سال (مثلاً 1999)" inputmode="numeric" style="margin-bottom:8px">
        <button data-act="addmovie">افزودن</button></div>`,
      after() { document.getElementById("sort").value = mv.sort; } };
  }

  function vMovie(id) {
    const m = S.movies[id]; if (!m) return { title: "پیدا نشد", html: "<p>فیلم پیدا نشد.</p>" };
    const u = U(id), scale = S.settings.scale, s = C.seasonOf(S, id);
    const sections = [["verdict", "💬 جمع‌بندی یک‌خطی"], ["full", "📝 نقد کامل"], ["strengths", "💪 نقاط قوت"], ["weaknesses", "⚠️ نقاط ضعف"], ["plot_holes", "🧩 ایرادات داستانی"], ["characters", "👤 شخصیت‌پردازی"], ["ending", "🏁 پایان‌بندی"], ["moments", "✨ لحظات به‌یادماندنی"], ["rewatch", "🔁 ارزش تماشای دوباره"], ["notes", "🗒 یادداشت‌های اضافی"]];
    const stBtn = (v, l) => `<span class="chip ${(u.status || "") === v ? "on" : ""}" data-act="mstatus" data-v="${v}">${l}</span>`;
    return { title: m.title, html: `
      <div class="card"><h2>${esc(m.title)} <small class="mut">(${m.year || "—"})</small></h2>
        <p class="mut">${m.rank ? "رتبه IMDb: #" + m.rank : "خارج از فهرست"}${m.rating ? " · ⭐ " + m.rating : ""}${m.runtime ? " · " + m.runtime + " دقیقه" : ""}</p>
        <div class="chips">${stBtn("watched", "✅ دیده‌شده")}${stBtn("watchlist", "🔖 لیست تماشا")}${stBtn("", "⬜ ندیده")}</div>
        <div class="field"><label>📆 تاریخ تماشا</label><input type="date" id="wd" value="${u.watched_at || ""}" style="width:auto"></div>
        <div class="acts">${s ? `<button data-act="unseason">خروج از فصل ${s}</button>` : `<button data-act="toseason">📅 افزودن به فصل جاری</button>`}</div></div>
      <div class="card" id="sum">${summary(id)}</div>
      <div class="card"><h2>⭐ امتیازها (مقیاس ۰ تا ${scale})</h2>
        ${C.CATS.map(([k, l, i]) => `<div class="field"><label>${i} ${l}</label><input data-score="${k}" inputmode="decimal" value="${C.toInput(u.scores[k], scale)}" placeholder="—"></div>`).join("")}
        <div class="field"><label><b>💠 امتیاز نهایی (دستی)</b></label><input data-score="final" inputmode="decimal" value="${C.toInput(u.final, scale)}" placeholder="—"></div>
        <p class="mut">امتیاز فنی میانگین معیارهاست و جدا از امتیاز نهایی است.</p></div>
      <div class="card"><h2>🏅 جوایز</h2>
        ${C.AW_FIELDS.map(([k, l, i]) => `<div class="field"><label>${i} ${l}</label><select data-aw="${k}">
          <option value="">—</option><option value="nom" ${k in u.aw && !u.aw[k] ? "selected" : ""}>✨ نامزد</option>
          <option value="gold" ${u.aw[k] === "gold" ? "selected" : ""}>🥇 طلا</option><option value="silver" ${u.aw[k] === "silver" ? "selected" : ""}>🥈 نقره</option><option value="bronze" ${u.aw[k] === "bronze" ? "selected" : ""}>🥉 برنز</option></select></div>`).join("")}</div>
      <div class="card"><h2>📝 نقد</h2>${sections.map(([k, l]) => `<details ${u.review && u.review[k] ? "open" : ""}><summary>${l}</summary><textarea data-rev="${k}">${esc((u.review || {})[k] || "")}</textarea></details>`).join("")}</div>
      <button class="bad" data-act="delmovie">🗑 حذف این فیلم از برنامه</button>` };
  }
  function summary(id) {
    const u = U(id), t = C.technical(u.scores);
    return `<div class="grid"><div class="stat"><b>${t.value != null ? num(t.value, 2) : "—"}</b>امتیاز فنی${t.value != null && !t.complete ? ` (موقت، ${t.count} از ۱۰)` : ""}</div>
      <div class="stat"><b>${u.final != null ? num(u.final) : "—"}</b>امتیاز نهایی</div></div>`;
  }

  function vSeasons() {
    const watchedFree = movies().filter((m) => U(m.id).status === "watched" && !C.seasonOf(S, m.id)).sort((a, b) => a.title.localeCompare(b.title));
    const html = S.seasons.map((s, i) => {
      const avg = C.seasonAvg(S, s);
      return `<div class="card"><h2>📅 فصل ${i + 1} <small class="mut">${s.length}/${C.SEASON_SIZE}${avg != null ? " · میانگین " + num(avg, 2) : ""}</small></h2>` +
        (s.map((id, j) => { const m = S.movies[id]; return m ? `<div class="row"><span class="rank">${j + 1}</span><a class="t" href="#/movie/${encodeURIComponent(id)}" style="color:inherit;text-decoration:none"><b>${esc(m.title)}</b><small>${m.year || ""} · 💠 ${num(U(id).final)}</small></a>
          <button class="sm" data-act="up" data-id="${esc(id)}">↑</button><button class="sm" data-act="down" data-id="${esc(id)}">↓</button><button class="sm bad" data-act="rmseason" data-id="${esc(id)}">✕</button></div>` : ""; }).join("") || '<p class="mut">خالی</p>') + `</div>`;
    }).join("") || '<p class="mut">هنوز فصلی ندارید.</p>';
    return { title: "فصل‌ها", html: html + `<div class="card"><h3>افزودن فیلم دیده‌شده به فصل جاری</h3>
      ${watchedFree.length ? `<select id="sadd">${watchedFree.map((m) => `<option value="${esc(m.id)}">${esc(m.title)} (${m.year || ""})</option>`).join("")}</select><button class="pri" data-act="saddgo" style="margin-top:8px">افزودن</button>` : '<p class="mut">فیلم دیده‌شده‌ی بدون فصل وجود ندارد.</p>'}</div>` };
  }

  function vRanking() {
    const fields = [["m9", "🏆 رتبه M9 (نهایی، بعد فنی)"], ["technical", "📐 امتیاز فنی"], ["final", "💠 امتیاز نهایی"], ...C.CATS.map(([k, l, i]) => [k, i + " " + l])];
    const rows = C.ranking(S, rk.field, rk.dir);
    return { title: "رتبه‌ها", html: `<select id="rf">${fields.map(([k, l]) => `<option value="${k}" ${rk.field === k ? "selected" : ""}>${l}</option>`).join("")}</select>
      <div class="chips"><span class="chip ${rk.dir === "d" ? "on" : ""}" data-act="rdir" data-v="d">بیشترین ↓</span><span class="chip ${rk.dir === "a" ? "on" : ""}" data-act="rdir" data-v="a">کمترین ↑</span></div>
      ${rows.map((r) => `<a class="row" href="#/movie/${encodeURIComponent(r.m.id)}"><span class="rank">${r.place}</span><span class="t"><b>${esc(r.m.title)}</b><small>${r.m.year || ""}${r.m.rank ? " · IMDb #" + r.m.rank : ""}</small></span><span class="badge gold">${num(r.v, 2)}</span></a>`).join("") || '<p class="mut">هنوز امتیازی ثبت نشده.</p>'}` };
  }

  function vMore() {
    const item = (h, i, t, d) => `<a class="row" href="${h}"><span class="rank">${i}</span><span class="t"><b>${t}</b><small>${d}</small></span></a>`;
    return { title: "بیشتر", html: item("#/stats", "📊", "آمار و تحلیل", "میانگین‌ها، دهه‌ها، بهترین و ضعیف‌ترین‌ها") + item("#/compare", "⚖️", "مقایسه فیلم‌ها", "دو فیلم کنار هم")
      + item("#/wheel", "🎡", "گردونه", "انتخاب تصادفی فیلم") + item("#/hall", "🥇", "تالار افتخار", "نامزدها و مدال‌ها") + item("#/data", "💾", "داده‌ها و بکاپ", "ورود، خروج، همگام‌سازی فهرست ۲۵۰") };
  }

  function vStats() {
    const st = C.stats(S), mx = Math.max(1, ...Object.values(st.decades));
    return { title: "آمار و تحلیل", html: `
      <div class="grid"><div class="stat"><b>${st.watched}</b>دیده‌شده</div><div class="stat"><b>${st.rated}</b>امتیازدار</div>
        <div class="stat"><b>${st.avgFinal != null ? num(st.avgFinal, 2) : "—"}</b>میانگین نهایی</div><div class="stat"><b>${st.avgTech != null ? num(st.avgTech, 2) : "—"}</b>میانگین فنی</div>
        <div class="stat"><b>${num(st.hours, 1)}</b>ساعت تماشا</div><div class="stat"><b>${st.watchlist}</b>لیست تماشا</div></div>
      <div class="card" style="margin-top:12px"><h2>میانگین معیارها</h2>${st.catAvg.map((c) => `<div class="line"><span>${c.icon} ${c.label}</span><div class="bar"><i style="width:${(c.avg || 0) * 10}%"></i></div><span style="width:40px;text-align:left">${c.avg != null ? num(c.avg, 1) : "—"}</span></div>`).join("")}</div>
      <div class="card"><h2>دیده‌شده‌ها به تفکیک دهه</h2>${Object.keys(st.decades).sort().map((d) => `<div class="line"><span>دهه ${d}</span><div class="bar"><i style="width:${(st.decades[d] / mx) * 100}%"></i></div><span style="width:30px;text-align:left">${st.decades[d]}</span></div>`).join("") || '<p class="mut">—</p>'}</div>
      <div class="card"><h2>🏆 بهترین‌ها</h2>${st.top.map((r) => movieRow(r.m)).join("") || "—"}<h2>⬇️ ضعیف‌ترین‌ها</h2>${st.bottom.map((r) => movieRow(r.m)).join("") || "—"}</div>` };
  }

  function vCompare() {
    const opts = movies().filter((m) => { const u = U(m.id); return u.final != null || Object.keys(u.scores).length; }).sort((a, b) => a.title.localeCompare(b.title));
    const sel = (id, v) => `<select id="${id}"><option value="">انتخاب فیلم…</option>${opts.map((m) => `<option value="${esc(m.id)}" ${v === m.id ? "selected" : ""}>${esc(m.title)} (${m.year || ""})</option>`).join("")}</select>`;
    let table = "";
    if (cmp.a && cmp.b && S.movies[cmp.a] && S.movies[cmp.b]) {
      const rows = [["technical", "📐 امتیاز فنی"], ...C.CATS.map(([k, l, i]) => [k, i + " " + l]), ["final", "💠 امتیاز نهایی"]].map(([k, l]) => {
        const a = C.fieldValue(S, cmp.a, k), b = C.fieldValue(S, cmp.b, k);
        const w = a != null && b != null && a !== b ? (a > b ? "a" : "b") : "";
        return `<tr><td>${l}</td><td class="${w === "a" ? "win" : ""}">${a != null ? num(a, 2) : "—"}</td><td class="${w === "b" ? "win" : ""}">${b != null ? num(b, 2) : "—"}</td></tr>`;
      }).join("");
      table = `<table><tr><th></th><th>${esc(S.movies[cmp.a].title)}</th><th>${esc(S.movies[cmp.b].title)}</th></tr>${rows}</table>`;
    }
    return { title: "مقایسه", html: `<div class="card">${sel("ca", cmp.a)}<div style="height:8px"></div>${sel("cb", cmp.b)}</div><div class="card">${table || '<p class="mut">دو فیلم را انتخاب کن. معیارهای ثبت‌نشده با «—» نشان داده می‌شوند.</p>'}</div>` };
  }

  function wheelPool() {
    return movies().filter((m) => { const s = U(m.id).status; return wheel.pool === "watchlist" ? s === "watchlist" : wheel.pool === "all" ? true : s !== "watched"; });
  }
  function vWheel() {
    const chip = (v, l) => `<span class="chip ${wheel.pool === v ? "on" : ""}" data-act="wpool" data-v="${v}">${l}</span>`;
    const p = wheel.picked && S.movies[wheel.picked];
    return { title: "گردونه", html: `<div class="card"><div class="chips">${chip("unwatched", "ندیده‌ها")}${chip("watchlist", "لیست تماشا")}${chip("all", "همه")}</div>
      <p class="mut">${wheelPool().length} فیلم در گردونه</p><div class="big" id="wv">${p ? esc(p.title) : "🎡"}</div>
      <button class="pri" data-act="spin" style="width:100%">بچرخون!</button>
      ${p ? `<a href="#/movie/${encodeURIComponent(p.id)}"><button style="width:100%;margin-top:8px">باز کردن فیلم</button></a>` : ""}</div>` };
  }
  function vHall() {
    const h = C.hall(S).filter((x) => x.gold.length || x.silver.length || x.bronze.length || x.nominees.length);
    const names = (a) => a.map((m) => `<a href="#/movie/${encodeURIComponent(m.id)}" style="color:var(--fg)">${esc(m.title)}</a>`).join("، ");
    return { title: "تالار افتخار", html: h.map((x) => `<div class="card"><h2>${x.icon} ${x.label}</h2>
      ${x.gold.length ? `<p>🥇 ${names(x.gold)}</p>` : ""}${x.silver.length ? `<p>🥈 ${names(x.silver)}</p>` : ""}${x.bronze.length ? `<p>🥉 ${names(x.bronze)}</p>` : ""}
      ${x.nominees.length ? `<p class="mut">✨ نامزدها: ${names(x.nominees)}</p>` : ""}</div>`).join("") || '<p class="mut">هنوز جایزه‌ای ثبت نشده. در صفحه‌ی هر فیلم می‌توانی نامزد یا مدال بدهی.</p>' };
  }
  function vData() {
    return { title: "داده‌ها و بکاپ", html: `
      <div class="card"><h2>💾 بکاپ</h2><p class="mut">داده‌ها فقط روی همین دستگاه ذخیره می‌شوند. مرتب بکاپ بگیر.</p>
        <div class="acts"><button class="pri" data-act="export">خروجی JSON (بکاپ کامل)</button><button data-act="exportcsv">خروجی CSV امتیازها</button></div></div>
      <div class="card"><h2>📥 وارد کردن فایل</h2>
        <p class="mut">بکاپ همین اپ (JSON)، بکاپ بات تلگرام (JSON)، امتیازها (CSV، حتی خروجی Notion) یا فهرست فیلم‌ها (JSON/CSV) را انتخاب کن؛ نوع فایل خودکار شناسایی می‌شود.</p>
        <div class="field"><label>مقیاس امتیاز فایل CSV</label><select id="isc" style="width:auto"><option value="5" ${importScale === 5 ? "selected" : ""}>۰ تا ۵ (×۲)</option><option value="10" ${importScale === 10 ? "selected" : ""}>۰ تا ۱۰</option></select></div>
        <input type="file" id="file" accept=".json,.csv,text/csv,application/json"></div>
      <div class="card"><h2>🔄 فهرست ۲۵۰ فیلم IMDb</h2><p class="mut">فهرست از همان منبعی که بات استفاده می‌کند خوانده می‌شود. اگر مرورگر اجازه نداد، فایل فهرست را دستی وارد کن. داده‌های شخصی شما حفظ می‌شود.</p>
        <button data-act="sync">همگام‌سازی فهرست</button></div>
      <div class="card"><h2>⚙️ تنظیمات</h2><div class="field"><label>مقیاس ورود امتیاز</label><select id="sc" style="width:auto"><option value="10" ${S.settings.scale === 10 ? "selected" : ""}>۰ تا ۱۰</option><option value="5" ${S.settings.scale === 5 ? "selected" : ""}>۰ تا ۵</option></select></div>
        <button class="bad" data-act="reset">بازگشت به داده‌های اولیه</button></div>` };
  }

  // ---------- events ----------
  function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  const curId = () => decodeURIComponent((location.hash.split("/")[2] || ""));

  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act]"); if (!el) return;
    const act = el.dataset.act, id = el.dataset.id || curId(), v = el.dataset.v;
    switch (act) {
      case "status": mv.status = v; mv.limit = 60; route(); break;
      case "more": mv.limit += 60; document.getElementById("list").innerHTML = listHtml(); break;
      case "addmovie": { const t = document.getElementById("nt").value.trim(), y = Number(C.latin(document.getElementById("ny").value)) || null;
        if (!t) return toast("نام فیلم را بنویس."); const m = C.addMovie(S, { title: t, year: y }); save(); go("#/movie/" + encodeURIComponent(m.id)); break; }
      case "mstatus": { const u = C.setStatus(S, id, v); if (v === "watched" && !u.watched_at) u.watched_at = new Date().toISOString().slice(0, 10); save(); route(); break; }
      case "toseason": { if (U(id).status !== "watched") C.setStatus(S, id, "watched"); const n = C.addToSeason(S, id); save(); toast("به فصل " + n + " اضافه شد"); route(); break; }
      case "unseason": case "rmseason": C.removeFromSeason(S, id); save(); route(); break;
      case "up": C.moveInSeason(S, id, -1); save(); route(); break;
      case "down": C.moveInSeason(S, id, 1); save(); route(); break;
      case "saddgo": { const sid = document.getElementById("sadd").value; C.addToSeason(S, sid); save(); route(); break; }
      case "rdir": rk.dir = v; route(); break;
      case "wpool": wheel.pool = v; wheel.picked = null; route(); break;
      case "spin": spin(); break;
      case "delmovie": if (confirm("این فیلم و همه‌ی امتیازها و نقدش حذف شود؟")) { C.removeFromSeason(S, id); delete S.movies[id]; delete S.user[id]; save(); go("#/movies"); } break;
      case "export": download("m9-backup-" + new Date().toISOString().slice(0, 10) + ".json", C.exportJSON(S), "application/json"); break;
      case "exportcsv": download("m9-scores.csv", C.csvScores(S), "text/csv"); break;
      case "sync": await syncList(); break;
      case "reset": if (confirm("همه‌ی تغییرات پاک و داده‌های اولیه برگردانده شود؟ (قبلش بکاپ بگیر)")) { S = C.fromSeed(window.M9_SEED); save(); toast("برگردانده شد"); route(); } break;
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "q") { mv.q = e.target.value; mv.limit = 60; document.getElementById("list").innerHTML = listHtml(); }
  });
  document.addEventListener("change", (e) => {
    const t = e.target, id = curId();
    if (t.id === "sort") { mv.sort = t.value; document.getElementById("list").innerHTML = listHtml(); }
    else if (t.id === "rf") { rk.field = t.value; route(); }
    else if (t.id === "ca" || t.id === "cb") { cmp[t.id === "ca" ? "a" : "b"] = t.value; route(); }
    else if (t.id === "sc") { S.settings.scale = Number(t.value); save(); toast("ذخیره شد"); }
    else if (t.id === "isc") importScale = Number(t.value);
    else if (t.id === "wd") { C.ensureUser(S, id).watched_at = t.value || null; if (t.value) C.ensureUser(S, id).status = "watched"; save(); }
    else if (t.dataset.score) {
      const r = C.parseInput(t.value, S.settings.scale);
      if (!r) { toast("عدد معتبر نیست (۰ تا " + S.settings.scale + ")"); t.value = C.toInput(t.dataset.score === "final" ? U(id).final : U(id).scores[t.dataset.score], S.settings.scale); return; }
      const v = r.clear ? null : r.value;
      if (t.dataset.score === "final") C.setFinal(S, id, v); else C.setScore(S, id, t.dataset.score, v);
      const u = C.ensureUser(S, id); if (v != null && !u.status) u.status = "watched";
      save(); document.getElementById("sum").innerHTML = summary(id); t.value = C.toInput(v, S.settings.scale);
    } else if (t.dataset.aw) {
      const v = t.value; C.setAward(S, id, t.dataset.aw, v === "" ? null : v === "nom" ? "" : v); save();
    } else if (t.dataset.rev) {
      const u = C.ensureUser(S, id); if (t.value.trim()) u.review[t.dataset.rev] = t.value; else delete u.review[t.dataset.rev]; save(); toast("نقد ذخیره شد");
    } else if (t.id === "file") importFile(t.files[0]);
  });

  function spin() {
    if (wheel.busy) return; const pool = wheelPool(); if (!pool.length) return toast("گردونه خالی است.");
    wheel.busy = true; const box = document.getElementById("wv"); let n = 0; const total = 22 + Math.floor(Math.random() * 10);
    (function tick() {
      const m = pool[Math.floor(Math.random() * pool.length)]; box.textContent = m.title; n++;
      if (n < total) setTimeout(tick, 60 + n * 9); else { wheel.busy = false; wheel.picked = m.id; route(); }
    })();
  }
  async function syncList() {
    toast("در حال دریافت فهرست…");
    try {
      const res = await fetch(API_URL, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const rows = C.catalogueFromPayload(await res.json());
      if (rows.length < 200) throw new Error("فهرست ناقص است (" + rows.length + ")");
      const r = C.mergeCatalogue(S, rows); save(); toast(`فهرست به‌روز شد: ${r.added} جدید، ${r.updated} به‌روزرسانی`);
    } catch (err) { toast("دریافت نشد؛ فایل فهرست را دستی وارد کن."); console.warn(err); }
  }
  async function importFile(file) {
    if (!file) return;
    try {
      const text = await file.text(); let msg;
      if (/\.json$/i.test(file.name) || text.trim().startsWith("{") || text.trim().startsWith("[")) {
        const d = JSON.parse(text);
        if (d && d.format === "m9-app") { if (!confirm("همه‌ی داده‌ی فعلی با این بکاپ جایگزین شود؟")) return; S = C.importAppJSON(text); msg = "بکاپ اپ بازیابی شد"; }
        else if (d && d.format === "imdb250-m9-backup") { const r = C.importBotBackup(S, d); msg = `بکاپ بات وارد شد: ${r.movies} فیلم، ${r.seasons} فصل`; }
        else { const r = C.mergeCatalogue(S, C.catalogueFromPayload(d)); msg = `فهرست: ${r.added} جدید، ${r.updated} به‌روزرسانی`; }
      } else {
        const rows = C.parseCSV(text); const keys = Object.keys(rows[0] || {}).map(C.headerKey);
        if (keys.includes("imdb_id") && keys.includes("rank") && !keys.includes("final") && !keys.includes("story")) {
          const r = C.mergeCatalogue(S, rows.map((x) => ({ id: x.imdb_id, rank: x.imdb_rank || x.rank, title: x.title_en || x.title, year: x.release_year || x.year, rating: x.imdb_rating, runtime: x.runtime_minutes })));
          msg = `فهرست: ${r.added} جدید، ${r.updated} به‌روزرسانی`;
        } else {
          const r = C.importScores(S, rows, importScale); msg = `امتیازها: ${r.updated} به‌روزرسانی، ${r.created} فیلم جدید` + (r.skipped.length ? `، ${r.skipped.length} ردیف نادیده` : "");
          if (r.skipped.length) console.warn(r.skipped);
        }
      }
      save(); toast(msg); route();
    } catch (err) { console.warn(err); toast("فایل خوانده نشد: " + err.message); }
  }

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (!location.hash) location.hash = "#/"; route();
  window.__m9 = { get state() { return S; } };
})();
