// すべての事実・線の出典を RFC 本文と突き合わせ、data/verification.json に結果を書く。
//   node scripts/verify.mjs            全ノード
//   node scripts/verify.mjs tcp udp    指定ノードのみ表示（結果ファイルは全件で更新）
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { loadNodes, loadLayout, validate, citeKey, ROOT, FACT_EDGES } from "./lib/data.mjs";
import { fetchRfcText, locate } from "./lib/rfc.mjs";

const only = new Set(process.argv.slice(2));
const nodes = await loadNodes();
const layout = await loadLayout();

const errors = validate(nodes, layout);
const shown = (id) => only.size === 0 || only.has(id);
for (const e of errors) if (only.size === 0 || [...only].some((id) => e.includes(`/${id}.json`) || e.includes(` ${id}`))) console.log("形式  ✗ " + e);

const results = {};
let ok = 0, ng = 0, ieee = 0;
for (const n of nodes) {
  const items = [
    ...(n.facts || []).map((f, i) => ({ where: `facts[${i}]`, cite: f.cite, quote: f.quote })),
    ...(n.edges || []).filter((e) => FACT_EDGES.includes(e.type)).map((e, i) => ({ where: `edges(${e.type}→${e.to})`, cite: e.cite, quote: e.quote })),
  ];
  for (const it of items) {
    if (!it.cite) continue;
    const key = citeKey(n.id, it.cite, it.quote);
    if (it.cite.ieee != null) {
      results[key] = { status: "ieee" };
      ieee++;
      continue;
    }
    if (it.cite.rfc == null || !it.quote) continue;
    let r;
    try {
      const text = await fetchRfcText(it.cite.rfc);
      r = locate(text, it.cite.section, it.quote);
    } catch (e) {
      r = { ok: false, reason: "fetch-error: " + e.message };
    }
    results[key] = r.ok ? { status: "verified" } : { status: "failed", reason: r.reason, foundIn: r.foundIn ?? null };
    if (r.ok) ok++; else ng++;
    if (shown(n.id) && !r.ok) {
      const hint = r.foundIn ? `（実際は §${r.foundIn} にある）` : "";
      console.log(`引用  ✗ ${n.id} ${it.where}: RFC ${it.cite.rfc} §${it.cite.section} に "${it.quote}" が見つからない [${r.reason}]${hint}`);
    }
  }
}

await writeFile(path.join(ROOT, "data", "verification.json"), JSON.stringify(results, null, 2) + "\n");
console.log(`\n照合済み ${ok} 件 / 不一致 ${ng} 件 / IEEE（照合対象外）${ieee} 件 / 形式エラー ${errors.length} 件`);
process.exit(ng > 0 || errors.length > 0 ? 1 : 0);
