(() => {
  "use strict";
  const A = window.ATLAS;
  const byId = new Map(A.nodes.map((n) => [n.id, n]));
  const SVG = "http://www.w3.org/2000/svg";

  const ROLE = {
    web: { label: "Web", color: "var(--web)" },
    naming: { label: "名前解決", color: "var(--naming)" },
    routing: { label: "経路制御", color: "var(--routing)" },
    security: { label: "暗号・セキュア", color: "var(--security)" },
    base: { label: "基盤", color: "var(--base)" },
  };
  // 上から描く順。sub は慣習的な呼び名
  const BANDS = [
    { id: "app", name: "アプリ", sub: "L7 相当" },
    { id: "tls", name: "TLS", sub: "L4 と L7 の間" },
    { id: "transport", name: "トランスポート", sub: "L4 相当" },
    { id: "ip", name: "IP", sub: "L3 相当" },
    { id: "link", name: "リンク", sub: "L2 相当" },
  ];
  const EDGE_LABEL = { ridesOn: "上に乗る", uses: "内部で使う", extends: "拡張する", readFirst: "先に読むと良い" };

  // ---------- 関係 ----------
  const ridesOn = new Map(), carries = new Map();
  for (const n of A.nodes) { ridesOn.set(n.id, []); carries.set(n.id, []); }
  for (const n of A.nodes) for (const e of n.edges || []) {
    if (e.type === "ridesOn") { ridesOn.get(n.id).push(e.to); carries.get(e.to).push(n.id); }
  }
  const closure = (start, next) => {
    const seen = new Set(), stack = [...next.get(start)];
    while (stack.length) { const id = stack.pop(); if (seen.has(id)) continue; seen.add(id); stack.push(...next.get(id)); }
    return seen;
  };

  // ---------- 地図の幾何 ----------
  const COLW = 100, NODEW = 88, NODEH = 42, ROWH = 62, PAD = 16, LABELW = 150, TOP = 8;
  let usedCols = 0;
  for (const b of BANDS) for (const row of A.layout.bands[b.id] || []) row.forEach((id, i) => { if (id) usedCols = Math.max(usedCols, i + 1); });
  const width = LABELW + usedCols * COLW + 10;
  const pos = new Map();
  const bandBoxes = [];
  let y = TOP;
  for (const b of BANDS) {
    const rows = A.layout.bands[b.id] || [[]];
    const h = rows.length * ROWH + PAD * 2 - (ROWH - NODEH);
    bandBoxes.push({ ...b, y, h });
    rows.forEach((row, r) => {
      const rowY = y + PAD + (rows.length - 1 - r) * ROWH; // 行 0 が一番下
      row.forEach((id, c) => { if (id) pos.set(id, { x: LABELW + c * COLW + (COLW - NODEW) / 2, y: rowY }); });
    });
    y += h + 6;
  }
  const height = y + 4;

  const el = (name, attrs = {}, parent) => {
    const e = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  };

  const svg = el("svg", { viewBox: `0 0 ${width} ${height}`, role: "group", "aria-label": "プロトコルを層に積んだ地図" });
  bandBoxes.forEach((b, i) => {
    const g = el("g", { class: "band" }, svg);
    g.style.animationDelay = `${(BANDS.length - 1 - i) * 90}ms`; // 下の段から積む
    el("rect", { class: `band-bg ${i % 2 ? "b" : "a"}`, x: 0, y: b.y, width, height: b.h, rx: 6 }, g);
    const t = el("text", { class: "band-name", x: 16, y: b.y + b.h / 2 - 2 }, g); t.textContent = b.name;
    const s = el("text", { class: "band-sub", x: 16, y: b.y + b.h / 2 + 16 }, g); s.textContent = b.sub;
  });

  const edgeLayer = el("g", { class: "edges" }, svg);
  const nodeLayer = el("g", { class: "nodes" }, svg);
  const edgeEls = [];
  const curve = (x1, y1, x2, y2) => {
    const dy = Math.max(30, Math.abs(y2 - y1) * 0.45);
    return `M${x1},${y1} C${x1},${y1 + (y2 > y1 ? dy : -dy)} ${x2},${y2 + (y2 > y1 ? -dy : dy)} ${x2},${y2}`;
  };
  for (const n of A.nodes) for (const e of n.edges || []) {
    const a = pos.get(n.id), b = pos.get(e.to);
    if (!a || !b) continue;
    let d;
    if (e.type === "ridesOn") d = curve(a.x + NODEW / 2, a.y + NODEH, b.x + NODEW / 2, b.y);
    else if (Math.abs(a.y - b.y) < 1) { // 同じ行：上に弧を描く
      const x1 = a.x + NODEW / 2, x2 = b.x + NODEW / 2, yy = a.y;
      d = `M${x1},${yy} C${x1},${yy - 26} ${x2},${yy - 26} ${x2},${yy}`;
    } else {
      const down = b.y > a.y;
      d = curve(a.x + NODEW / 2, down ? a.y + NODEH : a.y, b.x + NODEW / 2, down ? b.y : b.y + NODEH);
    }
    const cls = { ridesOn: "rides", uses: "uses", extends: "extends", readFirst: "readfirst" }[e.type];
    const p = el("path", { class: `edge ${cls}`, d }, edgeLayer);
    edgeEls.push({ el: p, from: n.id, to: e.to, type: e.type });
  }

  const nodeEls = new Map();
  for (const n of A.nodes) {
    const p = pos.get(n.id);
    if (!p) continue;
    const firstSpec = n.specs[0];
    const label = `${n.name}（${ROLE[n.role].label}）`;
    const g = el("g", { class: `node ${n.kind}`, transform: `translate(${p.x},${p.y})`, tabindex: 0, role: "button", "aria-label": label }, nodeLayer);
    el("rect", { class: "box", width: NODEW, height: NODEH, rx: 5, style: `stroke:${ROLE[n.role].color}` }, g);
    el("rect", { class: "tab", x: 0, y: 0, width: 5, height: NODEH, rx: 2, style: `fill:${ROLE[n.role].color}` }, g);
    const name = el("text", { class: "name", x: NODEW / 2 + 2, y: 18, "text-anchor": "middle" }, g); name.textContent = n.name;
    const spec = el("text", { class: "spec", x: NODEW / 2 + 2, y: 33, "text-anchor": "middle" }, g);
    spec.textContent = firstSpec.rfc ? `RFC ${firstSpec.rfc}` : `IEEE ${firstSpec.ieee}`;
    g.addEventListener("click", () => go(n.id));
    g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(n.id); } });
    nodeEls.set(n.id, g);
  }
  const mapEl = document.getElementById("map");
  mapEl.appendChild(svg);
  // 長い名前は枠に収まるよう字間を詰める
  const fit = () => {
    for (const g of nodeEls.values()) {
      const t = g.querySelector(".name");
      t.removeAttribute("textLength"); t.removeAttribute("lengthAdjust");
      if (t.getComputedTextLength() > NODEW - 14) { t.setAttribute("textLength", NODEW - 14); t.setAttribute("lengthAdjust", "spacingAndGlyphs"); }
    }
  };
  fit();
  document.fonts?.ready.then(fit);

  // ---------- 凡例 ----------
  const roleLegend = document.getElementById("role-legend");
  let roleFilter = null;
  for (const [key, r] of Object.entries(ROLE)) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "role-chip"; b.setAttribute("aria-pressed", "false");
    b.innerHTML = `<span class="swatch" style="background:${r.color}"></span>${r.label}`;
    b.addEventListener("click", () => {
      roleFilter = roleFilter === key ? null : key;
      roleLegend.querySelectorAll(".role-chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
      if (roleFilter) b.setAttribute("aria-pressed", "true");
      applyFilter();
    });
    roleLegend.appendChild(b);
  }

  // ---------- 選択 ----------
  const panel = document.getElementById("panel");
  let current = null;
  function go(id) { location.hash = id ? `#/${id}` : "#/"; }
  const stepsEl = document.getElementById("steps");
  const scenarios = A.scenarios || [];
  function fromHash() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    const m = h.match(/^scenario\/([^/]+)(?:\/(\d+))?$/);
    if (m && scenarios.length && window.ATLAS_SCENARIO) { showScenario(m[1], Number(m[2] || 1)); return; }
    leaveScenario();
    select(byId.has(h) ? h : null);
  }

  // ---------- シナリオ表示 ----------
  function showScenario(id, n) {
    const sc = scenarios.find((x) => x.id === id) || scenarios[0];
    const step = Math.min(Math.max(1, n || 1), sc.steps.length);
    if (sc.id !== id || step !== n) { history.replaceState(null, "", `#/scenario/${sc.id}/${step}`); }
    document.body.classList.add("mode-scenario");
    setModeTabs("scenario", sc.id);
    current = null;
    stepsEl.hidden = false;
    window.ATLAS_SCENARIO.render(panel, stepsEl, sc, step - 1);
    highlightNodes(sc.steps[step - 1].nodes || []);
    panel.scrollTop = 0;
  }
  function leaveScenario() {
    if (!document.body.classList.contains("mode-scenario")) { setModeTabs("map"); return; }
    document.body.classList.remove("mode-scenario");
    stepsEl.hidden = true;
    stepsEl.innerHTML = "";
    setModeTabs("map");
  }
  function setModeTabs(mode, scenarioId) {
    const mapTab = document.getElementById("mode-map"), scTab = document.getElementById("mode-scenario");
    if (!mapTab || !scTab) return;
    mapTab.toggleAttribute("aria-current", mode === "map");
    scTab.toggleAttribute("aria-current", mode === "scenario");
    if (scenarios.length) scTab.href = `#/scenario/${scenarioId || scenarios[0].id}/1`;
    else scTab.hidden = true;
  }
  function clearMarks() {
    for (const g of nodeEls.values()) g.classList.remove("is-selected", "is-below", "is-above", "is-related");
    for (const e of edgeEls) e.el.classList.remove("is-chain", "is-up", "is-related", "flow");
  }
  function highlightNodes(ids) {
    const set = new Set(ids);
    clearMarks();
    svg.classList.toggle("has-selection", set.size > 0);
    for (const id of set) nodeEls.get(id)?.classList.add("is-below");
    for (const e of edgeEls) if (e.type === "ridesOn" && set.has(e.from) && set.has(e.to)) e.el.classList.add("is-chain", "flow");
    // 狭い画面では、光らせたノードの範囲が見えるように地図を横に寄せる
    const els = [...set].map((id) => nodeEls.get(id)).filter(Boolean);
    if (els.length && mapEl.scrollWidth > mapEl.clientWidth) {
      const rs = els.map((g) => g.getBoundingClientRect()), m = mapEl.getBoundingClientRect();
      const mid = (Math.min(...rs.map((r) => r.left)) + Math.max(...rs.map((r) => r.right))) / 2;
      // 読み込み直後は滑らかなスクロールが効かないことがあるので、初回は即座に寄せる
      mapEl.scrollBy({ left: mid - (m.left + m.width / 2), behavior: booted ? "smooth" : "auto" });
    }
  }
  window.addEventListener("hashchange", fromHash);

  function select(id) {
    current = id;
    svg.classList.toggle("has-selection", !!id);
    clearMarks();
    if (!id) { renderIntro(); return; }
    const below = closure(id, ridesOn), above = closure(id, carries);
    nodeEls.get(id)?.classList.add("is-selected");
    below.forEach((x) => nodeEls.get(x)?.classList.add("is-below"));
    above.forEach((x) => nodeEls.get(x)?.classList.add("is-above"));
    const chain = new Set([id, ...below]), up = new Set([id, ...above]);
    for (const e of edgeEls) {
      if (e.type === "ridesOn" && chain.has(e.from) && chain.has(e.to)) e.el.classList.add("is-chain", "flow");
      else if (e.type === "ridesOn" && up.has(e.from) && up.has(e.to)) e.el.classList.add("is-up");
      else if ((e.from === id || e.to === id) && e.type !== "ridesOn") {
        e.el.classList.add("is-related");
        nodeEls.get(e.from === id ? e.to : e.from)?.classList.add("is-related");
      }
    }
    renderNode(byId.get(id));
    panel.scrollTop = 0;
    // 狭い画面で地図が横に流れているときは、選んだノードを中央に寄せる
    if (mapEl.scrollWidth > mapEl.clientWidth) {
      const r = nodeEls.get(id).getBoundingClientRect(), m = mapEl.getBoundingClientRect();
      mapEl.scrollBy({ left: r.left + r.width / 2 - (m.left + m.width / 2), behavior: booted ? "smooth" : "auto" });
    }
  }

  // ---------- 検索・役割の絞り込み ----------
  const search = document.getElementById("search");
  const matches = (n, q) => {
    const hay = [n.id, n.name, n.fullName, n.summary, ...n.specs.map((s) => (s.rfc ? `rfc ${s.rfc} rfc${s.rfc} ${s.rfc}` : `ieee ${s.ieee}`)), ROLE[n.role].label].join(" ").toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  };
  function applyFilter() {
    const q = search.value.trim().toLowerCase();
    for (const n of A.nodes) {
      const ok = (!q || matches(n, q)) && (!roleFilter || n.role === roleFilter);
      nodeEls.get(n.id)?.classList.toggle("is-filtered-out", !ok);
    }
  }
  search.addEventListener("input", applyFilter);
  search.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      const q = search.value.trim().toLowerCase();
      const hit = A.nodes.find((n) => q && matches(n, q));
      if (hit) go(hit.id);
    }
    if (ev.key === "Escape") { search.value = ""; applyFilter(); }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && document.activeElement !== search && !document.getElementById("about").open) go(null);
    if (ev.key === "/" && document.activeElement !== search) { ev.preventDefault(); search.focus(); }
  });

  const readToggle = document.getElementById("toggle-readfirst");
  readToggle.addEventListener("change", () => svg.classList.toggle("show-readfirst", readToggle.checked));

  const about = document.getElementById("about");
  document.getElementById("open-about").addEventListener("click", () => about.showModal());

  // ---------- 詳細欄 ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rfcUrl = (num, section) => {
    const base = `https://www.rfc-editor.org/rfc/rfc${num}.html`;
    if (!section || section === "whole") return base;
    const s = String(section);
    return `${base}#${/^[A-Z]/.test(s) ? "appendix" : "section"}-${s}`;
  };
  const specLabel = (s) => (s.rfc ? `RFC ${s.rfc}` : `IEEE ${s.ieee}`);
  const specUrl = (s) => (s.rfc ? rfcUrl(s.rfc) : s.url || "https://standards.ieee.org/");
  const nodeLink = (id) => `<button type="button" class="node-link" data-go="${esc(id)}">${esc(byId.get(id)?.name ?? id)}</button>`;
  const rfcTitle = (num) => A.rfc.titles[num] || A.rfc.rfcs[num];

  function citeHtml(cite, quote, status) {
    let src;
    if (cite.rfc != null) {
      const sec = String(cite.section);
      const where = sec === "whole" ? "本文" : /^[A-Z]/.test(sec) ? `付録 ${sec}` : `§${sec}`;
      src = `<a href="${rfcUrl(cite.rfc, cite.section)}" target="_blank" rel="noopener">RFC ${cite.rfc} ${esc(where)}</a>`;
    } else {
      src = `<span>IEEE ${esc(cite.ieee)}${cite.clause ? ` ${esc(cite.clause)}` : ""}</span>`;
    }
    const badge = status === "verified"
      ? `<span class="badge ok" title="引用がこの節の本文に含まれることをスクリプトで確認済み">✓ 原文と照合済み</span>`
      : status === "ieee"
        ? `<span class="badge ieee" title="IEEE 規格は本文を照合できないため未照合">未照合（IEEE 規格）</span>`
        : `<span class="badge">未照合</span>`;
    const q = quote ? `<details class="quote"><summary>原文</summary><blockquote lang="en">"${esc(quote)}"</blockquote></details>` : "";
    return `<div class="cite">${src}${badge}</div>${q}`;
  }

  function relationsHtml(n) {
    const items = [];
    for (const e of n.edges || []) {
      if (e.type === "readFirst") continue;
      items.push(`<li class="rel"><div class="rel-head"><span class="rel-kind">${EDGE_LABEL[e.type]}</span>${nodeLink(e.to)}</div>${e.text ? `<p>${esc(e.text)}</p>` : ""}${citeHtml(e.cite, e.quote, e.status)}</li>`);
    }
    // 逆向き：このノードの上に乗るもの・これを使うもの
    const back = [];
    for (const m of A.nodes) for (const e of m.edges || []) {
      if (e.to !== n.id || e.type === "readFirst") continue;
      const kind = { ridesOn: "これに乗る", uses: "これを使う", extends: "これを拡張" }[e.type];
      back.push(`<li class="rel"><div class="rel-head"><span class="rel-kind">${kind}</span>${nodeLink(m.id)}</div></li>`);
    }
    // 索引から生成した「置き換えた」関係
    for (const r of A.replaces) {
      if (r.from === n.id) items.push(`<li class="rel"><div class="rel-head"><span class="rel-kind">置き換えた</span>${nodeLink(r.to)}</div><p>RFC ${r.rfc} は RFC ${r.old} を廃止して置き換えた（RFC 索引より）。</p></li>`);
      if (r.to === n.id) back.push(`<li class="rel"><div class="rel-head"><span class="rel-kind">置き換えられた</span>${nodeLink(r.from)}</div><p>RFC ${r.old} は RFC ${r.rfc} によって置き換えられた（RFC 索引より）。</p></li>`);
    }
    let html = "";
    if (items.length) html += `<h3>何とつながっているか</h3><ul class="rels">${items.join("")}</ul>`;
    if (back.length) html += `<h3>これを土台にしているもの</h3><ul class="rels">${back.join("")}</ul>`;
    return html;
  }

  function listRfcs(nums, limit = 6) {
    const one = (x) => { const t = rfcTitle(x); return `<a href="${rfcUrl(x)}" target="_blank" rel="noopener">RFC ${x}</a>${t ? ` ${esc(t.title)}（${t.year}）` : ""}`; };
    if (nums.length <= limit) return nums.map(one).join("<br>");
    return nums.slice(0, limit).map(one).join("<br>") + `<details><summary>ほか ${nums.length - limit} 本</summary>${nums.slice(limit).map(one).join("<br>")}</details>`;
  }

  function historyHtml(n) {
    const parts = [];
    for (const s of n.specs) {
      const info = s.rfc && A.rfc.rfcs[s.rfc];
      if (!info) continue;
      const rows = [];
      if (info.obsoletes.length) rows.push(`<dt>この RFC が廃止して置き換えたもの</dt><dd>${listRfcs(info.obsoletes)}</dd>`);
      if (info.updates.length) rows.push(`<dt>この RFC が更新したもの</dt><dd>${listRfcs(info.updates)}</dd>`);
      if (info.updatedBy.length) rows.push(`<dt>この RFC を更新しているもの</dt><dd>${listRfcs(info.updatedBy)}</dd>`);
      if (info.obsoletedBy.length) rows.push(`<dt>この RFC を廃止したもの</dt><dd>${listRfcs(info.obsoletedBy)}</dd>`);
      if (rows.length) parts.push(`<p><b>RFC ${s.rfc}</b></p><dl>${rows.join("")}</dl>`);
    }
    if (!parts.length) return "";
    return `<h3>改訂の履歴</h3><div class="history">${parts.join("")}<p style="color:var(--muted);font-size:12px">RFC Editor の公式索引から自動で生成。</p></div>`;
  }

  function renderNode(n) {
    const role = ROLE[n.role];
    const specs = n.specs.map((s) => {
      const info = s.rfc && A.rfc.rfcs[s.rfc];
      const st = info ? `<span class="spec-status">${esc(info.status?.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) ?? "")}、${info.year} 年</span>` : "";
      return `<span><a href="${specUrl(s)}" target="_blank" rel="noopener">${esc(s.title && !s.rfc ? s.title : specLabel(s))}</a> ${st}</span>`;
    }).join("");
    const obsolete = n.specs.filter((s) => s.rfc && A.rfc.rfcs[s.rfc]?.obsoletedBy.length)
      .map((s) => `<div class="warn">RFC ${s.rfc} はすでに RFC ${A.rfc.rfcs[s.rfc].obsoletedBy.join("・")} によって廃止されています。</div>`).join("");
    const facts = n.facts.map((f) => `<li class="fact" style="--role:${role.color}"><p>${esc(f.text)}</p>${citeHtml(f.cite, f.quote, f.status)}</li>`).join("");
    const readFirst = (n.edges || []).filter((e) => e.type === "readFirst");
    const memo = (n.memo?.length || readFirst.length)
      ? `<section class="memo"><h3>メモ（解釈）</h3>${n.memo?.length ? `<ul>${n.memo.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : ""}${readFirst.length ? `<p style="margin:10px 0 0;font-size:13px">先に読むと良いもの</p><div class="readfirst-list">${readFirst.map((e) => `<span>${nodeLink(e.to)}${e.text ? `：${esc(e.text)}` : ""}</span>`).join("")}</div>` : ""}</section>`
      : "";

    panel.innerHTML = `
      <div class="role-line"><span class="swatch" style="background:${role.color}"></span>${role.label}${n.kind === "mechanism" ? "（仕組み）" : ""}</div>
      <h2>${esc(n.name)}</h2>
      ${n.fullName ? `<div class="full-name" lang="en">${esc(n.fullName)}</div>` : ""}
      <div class="specs">${specs}</div>
      ${obsolete}
      <p class="summary">${esc(n.summary)}</p>
      ${n.placementNote ? `<div class="why"><b>なぜこの段にあるか</b>${esc(n.placementNote)}</div>` : ""}
      <h3>事実</h3>
      <ul class="facts">${facts}</ul>
      ${relationsHtml(n)}
      ${historyHtml(n)}
      ${memo}
      <p class="clear"><button type="button" class="link-button" data-go="">地図の読み方に戻る</button></p>`;
  }

  function renderIntro() {
    const s = A.stats;
    panel.innerHTML = `
      <div class="intro">
        <h2>地図の読み方</h2>
        <ol>
          <li><b>縦の位置</b>は「何の上に乗って運ばれるか」。どのプロトコルも、自分を運ぶものより上にあります。</li>
          <li><b>色</b>は役割。Web、名前解決、経路制御、暗号・セキュア、基盤の 5 つです。点線の枠は、それ自体は運ばれない「仕組み」です。</li>
          <li><b>クリック</b>すると、その下で運んでいるものが濃い線でつながり、詳しい事実がここに出ます。</li>
          <li>事実にはすべて RFC の節番号があり、原文と照合済みのものに ✓ が付きます。点線で囲んだメモは解釈です。</li>
        </ol>
        <div class="stats">
          <div class="stat"><b>${s.nodes}</b><span>プロトコルと仕組み</span></div>
          <div class="stat"><b>${s.facts}</b><span>出典つきの事実</span></div>
          <div class="stat"><b>${s.verified}</b><span>原文と照合済み</span></div>
        </div>
        ${scenarios.length ? `<h3>実際の通信を順に追う</h3>
        <div class="starts">${scenarios.map((sc) => `<button class="start" data-go="scenario/${esc(sc.id)}/1">${esc(sc.title)}<small>${esc(sc.summary)}</small></button>`).join("")}</div>` : ""}
        <h3>地図をたどる</h3>
        <div class="starts">
          ${byId.has("http3") ? `<button class="start" data-go="http3">HTTP/3 から下をたどる<small>HTTP/3 → QUIC → UDP → IP → リンク。TCP を使わない Web</small></button>` : ""}
          ${byId.has("bgp") ? `<button class="start" data-go="bgp">BGP と OSPF を見比べる<small>同じ経路制御でも、運ばれ方がまったく違う</small></button>` : ""}
          ${byId.has("ndp") ? `<button class="start" data-go="ndp">NDP はなぜアプリの段に？<small>ARP の後継だが、ICMPv6 のメッセージとして運ばれる</small></button>` : ""}
        </div>
        <p style="margin-top:22px;color:var(--muted);font-size:12.5px">データ更新日 ${A.builtAt}。キー操作：/ で検索、Esc で選択解除。</p>
      </div>`;
  }

  const clickGo = (ev) => {
    const t = ev.target.closest("[data-go]");
    if (t) { ev.preventDefault(); go(t.dataset.go || null); }
  };
  panel.addEventListener("click", clickGo);
  stepsEl.addEventListener("click", clickGo);

  window.ATLAS_UI = {
    go, esc, citeHtml, nodeLink,
    nodeName: (id) => byId.get(id)?.name ?? id,
    roleColor: (id) => ROLE[byId.get(id)?.role]?.color ?? "var(--base)",
  };
  let booted = false;
  fromHash();
  booted = true;
})();
