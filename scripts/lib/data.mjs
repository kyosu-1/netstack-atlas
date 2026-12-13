// ノードデータの読み込みと検査（形式・参照・置き場所のルール）。
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
export const NODES_DIR = path.join(ROOT, "data", "nodes");

export const BANDS = ["link", "ip", "transport", "tls", "app"];
export const ROLES = ["web", "naming", "routing", "security", "base"];
export const KINDS = ["protocol", "mechanism"];
// 事実として扱う線（出典必須）と、解釈として扱う線
export const FACT_EDGES = ["ridesOn", "uses", "extends"];
export const INTERP_EDGES = ["readFirst"];

export async function loadNodes() {
  const files = (await readdir(NODES_DIR)).filter((f) => f.endsWith(".json")).sort();
  const nodes = [];
  for (const f of files) {
    const raw = await readFile(path.join(NODES_DIR, f), "utf8");
    let node;
    try { node = JSON.parse(raw); } catch (e) { throw new Error(`${f}: JSON の形式エラー: ${e.message}`); }
    if (node.id + ".json" !== f) throw new Error(`${f}: id (${node.id}) とファイル名が一致しない`);
    nodes.push(node);
  }
  return nodes;
}

export async function loadLayout() {
  return JSON.parse(await readFile(path.join(ROOT, "data", "layout.json"), "utf8"));
}

// 段と行から「高さ」を求める。layout.bands[band] は下の行から順に並んだ行の配列。
export function levels(layout) {
  const lv = new Map();
  BANDS.forEach((band, b) => {
    (layout.bands[band] || []).forEach((row, r) => {
      row.forEach((id) => { if (id) lv.set(id, { band, row: r, level: b * 10 + r }); });
    });
  });
  return lv;
}

export function checkCite(where, cite, quote, errors) {
  if (!cite || typeof cite !== "object") { errors.push(`${where}: cite がない`); return; }
  if (cite.rfc != null) {
    if (!Number.isInteger(cite.rfc)) errors.push(`${where}: cite.rfc は整数`);
    if (!cite.section) errors.push(`${where}: cite.section がない（節番号まで必須）`);
    if (!quote || typeof quote !== "string") errors.push(`${where}: RFC を出典にする事実には原文の引用 quote が必須`);
    else if (quote.split(/\s+/).length > 25) errors.push(`${where}: quote が長すぎる（25 語以内）`);
  } else if (cite.ieee != null) {
    if (typeof cite.ieee !== "string") errors.push(`${where}: cite.ieee は文字列`);
  } else {
    errors.push(`${where}: cite は rfc か ieee のどちらか`);
  }
}

export function validate(nodes, layout) {
  const errors = [];
  const ids = new Set(nodes.map((n) => n.id));
  const lv = levels(layout);
  for (const id of lv.keys()) if (!ids.has(id)) errors.push(`layout.json: 存在しないノード ${id}`);

  for (const n of nodes) {
    const at = `nodes/${n.id}.json`;
    for (const k of ["id", "name", "kind", "role", "band", "summary"]) if (!n[k]) errors.push(`${at}: ${k} がない`);
    if (!KINDS.includes(n.kind)) errors.push(`${at}: kind が不正 (${n.kind})`);
    if (!ROLES.includes(n.role)) errors.push(`${at}: role が不正 (${n.role})`);
    if (!BANDS.includes(n.band)) errors.push(`${at}: band が不正 (${n.band})`);
    if (!Array.isArray(n.specs) || n.specs.length === 0) errors.push(`${at}: specs が空`);
    if (!Array.isArray(n.facts) || n.facts.length === 0) errors.push(`${at}: facts が空`);
    const place = lv.get(n.id);
    if (!place) errors.push(`${at}: layout.json に置かれていない`);
    else if (place.band !== n.band) errors.push(`${at}: band (${n.band}) と layout.json の段 (${place.band}) が食い違う`);

    (n.facts || []).forEach((f, i) => {
      if (!f.text) errors.push(`${at} facts[${i}]: text がない`);
      checkCite(`${at} facts[${i}]`, f.cite, f.quote, errors);
    });
    (n.edges || []).forEach((e, i) => {
      const w = `${at} edges[${i}]`;
      if (![...FACT_EDGES, ...INTERP_EDGES].includes(e.type)) errors.push(`${w}: type が不正 (${e.type})`);
      if (!ids.has(e.to)) errors.push(`${w}: 存在しないノード ${e.to}`);
      if (FACT_EDGES.includes(e.type)) checkCite(w, e.cite, e.quote, errors);
      // 置き場所のルール：運ぶもの（ridesOn の相手）より必ず上に置く
      if (e.type === "ridesOn" && place && lv.get(e.to) && !(place.level > lv.get(e.to).level)) {
        errors.push(`${w}: 置き場所のルール違反。${n.id} は ${e.to} の上に乗るので、より上の段・行に置く必要がある`);
      }
    });
  }
  return errors;
}

// 引用 1 件を識別するキー
export function citeKey(nodeId, cite, quote) {
  return `${nodeId}|${JSON.stringify(cite)}|${quote ?? ""}`;
}
