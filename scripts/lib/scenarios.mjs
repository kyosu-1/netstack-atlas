// シナリオ（実際の通信を順に追う）の読み込みと検査。
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { ROOT, checkCite } from "./data.mjs";

export const SCENARIOS_DIR = path.join(ROOT, "data", "scenarios");

export async function loadScenarios() {
  if (!existsSync(SCENARIOS_DIR)) return [];
  const files = (await readdir(SCENARIOS_DIR)).filter((f) => f.endsWith(".json")).sort();
  const out = [];
  for (const f of files) {
    let s;
    try { s = JSON.parse(await readFile(path.join(SCENARIOS_DIR, f), "utf8")); }
    catch (e) { throw new Error(`scenarios/${f}: JSON の形式エラー: ${e.message}`); }
    if (s.id + ".json" !== f) throw new Error(`scenarios/${f}: id (${s.id}) とファイル名が一致しない`);
    out.push(s);
  }
  return out;
}

// 文書用に予約された値か。IPv4・IPv6・MAC・ドメインの形でなければ対象外（true）。
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const MAC = /^([0-9a-f]{2})([:-][0-9a-f]{2}){5}$/i;
const DOMAIN = /^(?=.*[a-z])[a-z0-9-]+(\.[a-z0-9-]+)+\.?$/i;
export function isReservedExample(value) {
  const v = String(value).trim();
  const m = v.match(IPV4);
  if (m) {
    const [a, b, c] = m.slice(1).map(Number);
    return (a === 192 && b === 0 && c === 2) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
  }
  if (v.includes(":") && /^[0-9a-f:]+$/i.test(v) && !MAC.test(v)) return /^2001:0?db8(:|$)/i.test(v);
  if (MAC.test(v)) return /^00[:-]00[:-]5e[:-]00[:-]53[:-][0-9a-f]{2}$/i.test(v);
  if (DOMAIN.test(v)) return /(^|\.)example\.(com|net|org)\.?$/i.test(v);
  return true;
}

export function scenarioCiteItems(s) {
  const items = [];
  (s.steps || []).forEach((st, i) => {
    (st.facts || []).forEach((f, j) => items.push({ where: `steps[${i}].facts[${j}]`, cite: f.cite, quote: f.quote }));
    (st.packet?.layers || []).forEach((l, j) => (l.fields || []).forEach((f, k) => {
      if (f.kind === "spec") items.push({ where: `steps[${i}].packet.layers[${j}].fields[${k}]`, cite: f.cite, quote: f.quote });
    }));
  });
  return items;
}

export function validateScenarios(scenarios, nodes) {
  const errors = [];
  const ids = new Set(nodes.map((n) => n.id));
  const rides = new Map(nodes.map((n) => [n.id, new Set((n.edges || []).filter((e) => e.type === "ridesOn").map((e) => e.to))]));

  for (const s of scenarios) {
    const at = `scenarios/${s.id}.json`;
    for (const k of ["id", "title", "summary"]) if (!s[k]) errors.push(`${at}: ${k} がない`);
    const actors = new Set((s.actors || []).map((a) => a.id));
    if (!s.steps?.length) errors.push(`${at}: steps が空`);
    (s.steps || []).forEach((st, i) => {
      const w = `${at} steps[${i}]`;
      for (const k of ["id", "title", "body"]) if (!st[k]) errors.push(`${w}: ${k} がない`);
      for (const n of st.nodes || []) if (!ids.has(n)) errors.push(`${w}: 存在しないノード ${n}`);
      (st.messages || []).forEach((m, j) => {
        for (const end of [m.from, m.to]) if (!actors.has(end)) errors.push(`${w} messages[${j}]: 存在しない登場人物 ${end}`);
        if (!m.label) errors.push(`${w} messages[${j}]: label がない`);
      });
      (st.facts || []).forEach((f, j) => {
        if (!f.text) errors.push(`${w} facts[${j}]: text がない`);
        checkCite(`${w} facts[${j}]`, f.cite, f.quote, errors);
      });
      const layers = st.packet?.layers || [];
      layers.forEach((l, j) => {
        const lw = `${w} packet.layers[${j}]`;
        if (!ids.has(l.node)) errors.push(`${lw}: 存在しないノード ${l.node}`);
        // 内側の層は、すぐ外側の層の上に乗っていること
        if (j > 0 && ids.has(l.node) && !rides.get(l.node)?.has(layers[j - 1].node)) {
          errors.push(`${lw}: ${l.node} は ${layers[j - 1].node} の上に乗っていない（地図の「上に乗る」と矛盾）`);
        }
        (l.fields || []).forEach((f, k) => {
          const fw = `${lw}.fields[${k}]`;
          for (const key of ["name", "value", "meaning"]) if (f[key] == null || f[key] === "") errors.push(`${fw}: ${key} がない`);
          if (f.kind === "spec") checkCite(fw, f.cite, f.quote, errors);
          else if (f.kind === "example") {
            if (!isReservedExample(f.value)) errors.push(`${fw}: 例の値 ${f.value} が文書用の予約値ではない`);
          } else errors.push(`${fw}: kind は spec か example`);
        });
      });
    });
  }
  return errors;
}
