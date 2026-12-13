// RFC 公式索引（rfc-index.xml）から、各ノードの主たる仕様の改訂関係を取り出して data/rfc-index.json に書く。
// 「置き換えた・更新した」は手で書かず、必ずここから生成する。
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { loadNodes, ROOT } from "./lib/data.mjs";

const CACHE = path.join(ROOT, "cache", "rfc-index.xml");
const refresh = process.argv.includes("--refresh");

if (refresh || !existsSync(CACHE)) {
  await mkdir(path.dirname(CACHE), { recursive: true });
  const res = await fetch("https://www.rfc-editor.org/rfc-index.xml", { headers: { "user-agent": "netstack-atlas-relations" } });
  if (!res.ok) throw new Error(`rfc-index.xml: HTTP ${res.status}`);
  await writeFile(CACHE, await res.text());
}
const xml = await readFile(CACHE, "utf8");

// rfc-entry を番号ごとに切り出す
const entries = new Map();
for (const m of xml.matchAll(/<rfc-entry>([\s\S]*?)<\/rfc-entry>/g)) {
  const body = m[1];
  const id = body.match(/^\s*<doc-id>RFC(\d+)<\/doc-id>/);
  if (id) entries.set(Number(id[1]), body);
}

const list = (body, tag) => {
  const block = body.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  if (!block) return [];
  return [...block[1].matchAll(/<doc-id>RFC(\d+)<\/doc-id>/g)].map((x) => Number(x[1]));
};
const text = (body, re) => (body.match(re) || [])[1]?.replace(/\s+/g, " ").trim() ?? null;
const unescape = (s) => s && s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

function info(num) {
  const body = entries.get(num);
  if (!body) return null;
  return {
    title: unescape(text(body, /<title>([\s\S]*?)<\/title>/)),
    year: Number(text(body, /<year>(\d+)<\/year>/)),
    month: text(body, /<month>(\w+)<\/month>/),
    status: text(body, /<current-status>([\s\S]*?)<\/current-status>/),
    obsoletes: list(body, "obsoletes"),
    obsoletedBy: list(body, "obsoleted-by"),
    updates: list(body, "updates"),
    updatedBy: list(body, "updated-by"),
  };
}

const nodes = await loadNodes();
const wanted = new Set();
for (const n of nodes) {
  for (const s of n.specs || []) if (s.rfc) wanted.add(s.rfc);
  for (const f of n.facts || []) if (f.cite?.rfc) wanted.add(f.cite.rfc);
  for (const e of n.edges || []) if (e.cite?.rfc) wanted.add(e.cite.rfc);
}

const out = {};
const titlesNeeded = new Set();
for (const num of [...wanted].sort((a, b) => a - b)) {
  const i = info(num);
  if (!i) { console.warn(`索引に RFC ${num} がない`); continue; }
  out[num] = i;
  for (const k of ["obsoletes", "obsoletedBy", "updates", "updatedBy"]) i[k].forEach((x) => titlesNeeded.add(x));
}
const titles = {};
for (const num of titlesNeeded) {
  const i = info(num);
  if (i) titles[num] = { title: i.title, year: i.year };
}

await writeFile(path.join(ROOT, "data", "rfc-index.json"), JSON.stringify({ generatedFrom: "https://www.rfc-editor.org/rfc-index.xml", rfcs: out, titles }, null, 2) + "\n");

// 主たる仕様がすでに廃止されているノードを警告する
for (const n of nodes) {
  for (const s of n.specs || []) {
    if (s.rfc && out[s.rfc]?.obsoletedBy.length) {
      console.warn(`注意: ${n.id} の主たる仕様 RFC ${s.rfc} は RFC ${out[s.rfc].obsoletedBy.join(", ")} により廃止されている`);
    }
  }
}
console.log(`RFC ${Object.keys(out).length} 本の改訂関係を書き出した`);
