// data/ と site/ から公開用の dist/ を作る。形式エラーや置き場所のルール違反があれば失敗する。
import { readFile, writeFile, mkdir, rm, cp } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { loadNodes, loadLayout, validate, citeKey, levels, ROOT, FACT_EDGES } from "./lib/data.mjs";
import { loadScenarios, validateScenarios } from "./lib/scenarios.mjs";

const DIST = path.join(ROOT, "dist");
const nodes = await loadNodes();
const layout = await loadLayout();

const scenarios = await loadScenarios();
const errors = [...validate(nodes, layout), ...validateScenarios(scenarios, nodes)];
if (errors.length) {
  console.error(errors.map((e) => "✗ " + e).join("\n"));
  console.error(`\n形式エラー ${errors.length} 件。ビルドを中止した。`);
  process.exit(1);
}

const readJson = async (p, fallback) => (existsSync(p) ? JSON.parse(await readFile(p, "utf8")) : fallback);
const verification = await readJson(path.join(ROOT, "data", "verification.json"), {});
const rfcIndex = await readJson(path.join(ROOT, "data", "rfc-index.json"), { rfcs: {}, titles: {} });

const statusOf = (nodeId, cite, quote) => {
  if (cite?.ieee != null) return "ieee";
  return verification[citeKey(nodeId, cite, quote)]?.status === "verified" ? "verified" : "unverified";
};

let factCount = 0, verifiedCount = 0;
const outNodes = nodes.map((n) => {
  const facts = n.facts.map((f) => {
    const status = statusOf(n.id, f.cite, f.quote);
    factCount++;
    if (status === "verified") verifiedCount++;
    return { ...f, status };
  });
  const edges = (n.edges || []).map((e) => (FACT_EDGES.includes(e.type) ? { ...e, status: statusOf(n.id, e.cite, e.quote) } : e));
  return { ...n, facts, edges };
});

// シナリオの事実と「仕様で決まる値」にも照合状態を付ける
const outScenarios = scenarios.map((sc) => {
  const key = `scenario:${sc.id}`;
  return {
    ...sc,
    steps: sc.steps.map((st) => {
      const facts = (st.facts || []).map((f) => {
        const status = statusOf(key, f.cite, f.quote);
        factCount++; if (status === "verified") verifiedCount++;
        return { ...f, status };
      });
      const packet = st.packet && {
        ...st.packet,
        layers: st.packet.layers.map((l) => ({
          ...l,
          fields: l.fields.map((f) => (f.kind === "spec" ? { ...f, status: statusOf(key, f.cite, f.quote) } : f)),
        })),
      };
      return { ...st, facts, packet };
    }),
  };
});

// 公開物に「未照合の RFC 引用」が残っていないことを保証する（IEEE は別扱い）
const unverified = [];
for (const sc of outScenarios) sc.steps.forEach((st, i) => {
  st.facts.forEach((f, j) => f.status === "unverified" && unverified.push(`scenario ${sc.id} steps[${i}].facts[${j}]`));
  (st.packet?.layers || []).forEach((l) => l.fields.forEach((f) => f.status === "unverified" && unverified.push(`scenario ${sc.id} steps[${i}] ${l.node}.${f.name}`)));
});
for (const n of outNodes) {
  n.facts.forEach((f, i) => f.status === "unverified" && unverified.push(`${n.id} facts[${i}]`));
  n.edges.forEach((e) => e.status === "unverified" && unverified.push(`${n.id} edge ${e.type}→${e.to}`));
}
if (unverified.length && !process.argv.includes("--allow-unverified")) {
  console.error("原文と照合できていない RFC 引用がある（npm run verify で直す）:\n" + unverified.map((u) => "  " + u).join("\n"));
  process.exit(1);
}

// 主たる仕様どうしの「置き換えた」関係を、ノード間の線として索引から生成する
const specOwner = new Map();
for (const n of nodes) for (const s of n.specs) if (s.rfc) specOwner.set(s.rfc, n.id);
const replaces = [];
const seenReplace = new Set();
const addReplace = (from, to, rfc, old) => {
  const k = `${from}|${to}|${rfc}|${old}`;
  if (from !== to && !seenReplace.has(k)) { seenReplace.add(k); replaces.push({ from, to, rfc, old }); }
};
for (const [num, owner] of specOwner) {
  const info = rfcIndex.rfcs[num];
  if (!info) continue;
  // 新しい側の obsoletes と、古い側の obsoleted-by の両方から拾う
  for (const old of info.obsoletes) if (specOwner.has(old)) addReplace(owner, specOwner.get(old), num, old);
  for (const neu of info.obsoletedBy) if (specOwner.has(neu)) addReplace(specOwner.get(neu), owner, neu, num);
}

const lv = levels(layout);
const data = {
  builtAt: new Date().toISOString().slice(0, 10),
  layout,
  placement: Object.fromEntries([...lv].map(([id, p]) => [id, p])),
  nodes: outNodes,
  scenarios: outScenarios,
  replaces,
  rfc: rfcIndex,
  stats: { nodes: nodes.length, facts: factCount, verified: verifiedCount },
};

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp(path.join(ROOT, "site"), DIST, { recursive: true });
await writeFile(path.join(DIST, "data.js"), "window.ATLAS = " + JSON.stringify(data) + ";\n");
await writeFile(path.join(DIST, ".nojekyll"), "");
console.log(`dist/ を作成: ${nodes.length} ノード、シナリオ ${scenarios.length} 本、事実 ${factCount} 件（照合済み ${verifiedCount} 件）、置き換えの線 ${replaces.length} 本`);
