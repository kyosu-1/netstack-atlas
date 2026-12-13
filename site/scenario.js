// シナリオ：実際の通信を順に追う。時系列図とパケットの断面を描く。
(() => {
  "use strict";
  let packetOpen = false; // 「パケットを割って見る」を開いたままステップを移れるように覚えておく

  // 時系列図。登場人物ごとの縦線と、メッセージの矢印。ラベルは折り返せるよう HTML で組む
  function sequenceHtml(sc, step, U) {
    const actors = sc.actors;
    const col = (id) => actors.findIndex((a) => a.id === id);
    const msgs = step.messages || [];
    const involved = new Set(msgs.flatMap((m) => [m.from, m.to]));
    // そのステップに関わらない登場人物の列は細くして、矢印と文字に幅を回す
    const w = actors.map((a) => (involved.has(a.id) ? 1 : 0.55));
    const W = w.reduce((x, y) => x + y, 0);
    const pct = (k) => ((w.slice(0, k).reduce((x, y) => x + y, 0) + w[k] / 2) / W) * 100;
    const lifelines = actors.map((a, k) => `<span class="life${involved.has(a.id) ? " on" : ""}" style="left:${pct(k)}%"></span>`).join("");
    const head = actors.map((a) => `<span class="actor${involved.has(a.id) ? " on" : ""}">${U.esc(a.name)}</span>`).join("");
    const rows = msgs.map((m) => {
      const a = col(m.from), b = col(m.to);
      const left = pct(Math.min(a, b)), width = Math.abs(pct(b) - pct(a));
      const dir = b >= a ? "right" : "left";
      // 補足は矢印の幅に押し込めず、図の全幅で矢印のすぐ下に置く
      return `<li class="seq-row"><div class="seq-msg ${dir}" style="margin-left:${left}%;width:${width}%">
        <span class="seq-label">${U.esc(m.label)}</span><span class="seq-arrow"></span></div>
        ${m.note ? `<p class="seq-note">${U.esc(m.note)}</p>` : ""}</li>`;
    }).join("");
    const label = "時系列図：" + msgs.map((m) => `${name(sc, m.from)}から${name(sc, m.to)}へ ${m.label}`).join("、");
    return `<div class="seq" role="img" aria-label="${U.esc(label)}" style="--cols:${w.map((x) => x + "fr").join(" ")}">
      <div class="seq-head">${head}</div>
      <div class="seq-body">${lifelines}<ol class="seq-rows">${rows}</ol></div></div>`;
  }
  const name = (sc, id) => sc.actors.find((a) => a.id === id)?.name ?? id;

  function fieldHtml(f, nextName, U) {
    const tag = f.kind === "spec"
      ? `<span class="kind spec">仕様で決まる値</span>`
      : `<span class="kind example" title="この例での値。文書用に予約された値を使っている">例</span>`;
    const cite = f.kind === "spec" && f.cite ? U.citeHtml(f.cite, f.quote, f.status) : "";
    const next = f.next && nextName ? `<div class="next-arrow">↳ この値で、中身を <b>${U.esc(nextName)}</b> に渡す</div>` : "";
    return `<li class="field${f.next ? " is-next" : ""}">
      <div class="field-row"><span class="field-name">${U.esc(f.name)}</span><code class="field-value">${U.esc(f.value)}</code>${tag}</div>
      <p class="field-meaning">${U.esc(f.meaning)}</p>${cite}${next}</li>`;
  }

  function packetHtml(packet, U) {
    const layers = packet.layers;
    let inner = "";
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      const nextName = layers[i + 1] ? U.nodeName(layers[i + 1].node) : null;
      inner = `<div class="layer" style="--role:${U.roleColor(l.node)}">
        <div class="layer-head"><button type="button" class="node-link" data-go="${U.esc(l.node)}">${U.esc(U.nodeName(l.node))}</button><span class="layer-sub">${i === 0 ? "いちばん外側" : `${U.esc(U.nodeName(layers[i - 1].node))} の中身`}</span></div>
        <ul class="fields">${l.fields.map((f) => fieldHtml(f, nextName, U)).join("")}</ul>
        ${inner}
      </div>`;
    }
    return inner;
  }

  function render(panel, stepsEl, sc, i) {
    const U = window.ATLAS_UI;
    const all = window.ATLAS.scenarios;
    const st = sc.steps[i];
    const n = sc.steps.length;
    const hrefOf = (k) => `#/scenario/${sc.id}/${k + 1}`;

    stepsEl.innerHTML = `
      <ol class="step-list">${sc.steps.map((s, k) => `<li><a href="${hrefOf(k)}"${k === i ? ' aria-current="step"' : ""}><span class="num">${k + 1}</span>${U.esc(s.title)}</a></li>`).join("")}</ol>`;

    panel.innerHTML = `
      <div class="scenario-head">
        <label class="visually-hidden" for="scenario-pick">シナリオを選ぶ</label>
        <select id="scenario-pick">${all.map((s) => `<option value="${U.esc(s.id)}"${s.id === sc.id ? " selected" : ""}>${U.esc(s.title)}</option>`).join("")}</select>
        <p class="scenario-summary">${U.esc(sc.summary)}</p>
      </div>
      <div class="step-count">ステップ ${i + 1} / ${n}</div>
      <h2>${U.esc(st.title)}</h2>
      <div class="seq-wrap">${sequenceHtml(sc, st, U)}</div>
      <p class="step-body">${U.esc(st.body)}</p>
      ${st.facts?.length ? `<h3>事実</h3><ul class="facts">${st.facts.map((f) => `<li class="fact"><p>${U.esc(f.text)}</p>${U.citeHtml(f.cite, f.quote, f.status)}</li>`).join("")}</ul>` : ""}
      ${st.packet ? `<details class="packet"${packetOpen ? " open" : ""}><summary>パケットを割って見る<small>${U.esc(st.packet.caption)}</small></summary>
        <p class="packet-help">外側から順に、各層のヘッダの「次に中身を渡す相手」を決める欄を強調しています。</p>
        ${packetHtml(st.packet, U)}</details>` : ""}
      <div class="step-nav">
        ${i > 0 ? `<a class="step-btn" href="${hrefOf(i - 1)}">前へ：${U.esc(sc.steps[i - 1].title)}</a>` : "<span></span>"}
        ${i < n - 1 ? `<a class="step-btn primary" href="${hrefOf(i + 1)}">次へ：${U.esc(sc.steps[i + 1].title)}</a>` : `<a class="step-btn" href="#/">地図に戻る</a>`}
      </div>`;
    panel.querySelector("#scenario-pick").addEventListener("change", (ev) => U.go(`scenario/${ev.target.value}/1`));
    panel.querySelector("details.packet")?.addEventListener("toggle", (ev) => { packetOpen = ev.target.open; });
  }

  // ← → でステップを移る（入力欄にいるときは除く）
  document.addEventListener("keydown", (ev) => {
    if (!document.body.classList.contains("mode-scenario")) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
    const m = decodeURIComponent(location.hash).match(/^#\/scenario\/([^/]+)\/(\d+)/);
    if (!m) return;
    const sc = window.ATLAS.scenarios.find((s) => s.id === m[1]);
    const k = Number(m[2]);
    if (ev.key === "ArrowRight" && sc && k < sc.steps.length) location.hash = `#/scenario/${sc.id}/${k + 1}`;
    if (ev.key === "ArrowLeft" && k > 1) location.hash = `#/scenario/${m[1]}/${k - 1}`;
  });

  window.ATLAS_SCENARIO = { render };
})();
