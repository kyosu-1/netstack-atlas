// RFC 本文の取得（キャッシュ付き）と、節ごとの分割・正規化。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const CACHE = path.join(ROOT, "cache", "rfc");

export async function fetchRfcText(num) {
  await mkdir(CACHE, { recursive: true });
  const file = path.join(CACHE, `rfc${num}.txt`);
  if (existsSync(file)) return readFile(file, "utf8");
  const url = `https://www.rfc-editor.org/rfc/rfc${num}.txt`;
  const res = await fetch(url, { headers: { "user-agent": "netstack-atlas-verify" } });
  if (!res.ok) throw new Error(`fetch ${url}: HTTP ${res.status}`);
  const text = await res.text();
  await writeFile(file, text);
  return text;
}

// 比較用の正規化：空白をまとめ、引用符・ダッシュの揺れを吸収し、大文字小文字を無視する。
export function normalize(s) {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// ページのヘッダ・フッタと改ページを取り除いた行の配列を返す。
function bodyLines(text) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => !/^\f/.test(l) || l.replace(/\f/g, "").trim() !== "")
    .map((l) => l.replace(/\f/g, ""))
    .filter((l) => !/\[Page \d+\]\s*$/i.test(l))
    .filter((l) => !/^RFC \d+\s{2,}.*\s{2,}(January|February|March|April|May|June|July|August|September|October|November|December|\w+)\s+\d{4}\s*$/.test(l));
}

// 0 桁目から始まる「節番号＋見出し」の行を見出しとして扱う。目次の行（末尾がページ番号）は除く。
const HEADING = /^((?:\d+|[A-Z]|Appendix [A-Z])(?:\.\d+)*)\.?\s+(\S.*)$/;

function headingNumber(line) {
  if (/^\s/.test(line)) return null;
  const m = line.match(HEADING);
  if (!m) return null;
  if (/\.{2,}\s*\d+\s*$/.test(line) || /\s{2,}\d+\s*$/.test(line)) return null; // 目次
  const num = m[1].replace(/^Appendix /, "");
  // 付録の英字見出しは "A." "A.1." "Appendix A" の形に限る（本文の "A host can..." や表の "Z   Reserved" を拾わない）
  if (/^[A-Z]/.test(num) && !/^Appendix /.test(m[1]) && !/^[A-Z](\.\s|(\.\d+)+\.?\s)/.test(line)) return null;
  return num;
}

// 直前に採用した見出しから見て、あり得る次の見出しか。
// 数字の章は同じ章か次の章まで、付録の英字は A から順にしか進まない（表の中の "Z  Reserved" などを除く）。
function plausibleNext(prev, cand) {
  const c = cand.split("."), top = c[0];
  if (/^[A-Z]$/.test(top)) {
    const p = prev ? prev.split(".")[0] : null;
    if (!p || /^\d+$/.test(p)) return top === "A";
    return top === p || top.charCodeAt(0) === p.charCodeAt(0) + 1;
  }
  if (!prev) return true;
  const p = prev.split(".")[0];
  if (/^[A-Z]$/.test(p)) return false; // 付録のあとに本文の章は来ない
  const t = Number(top), pt = Number(p);
  return t === pt || t === pt + 1;
}

// 節番号 -> その節（下位の節を含む）の正規化済み本文
export function sections(text) {
  const lines = bodyLines(text);
  const heads = [];
  let prev = null;
  lines.forEach((l, i) => {
    const n = headingNumber(l);
    if (n && plausibleNext(prev, n)) { heads.push({ n, i }); prev = n; }
  });
  const isWithin = (child, parent) => child === parent || child.startsWith(parent + ".");
  const map = new Map();
  for (let h = 0; h < heads.length; h++) {
    const { n, i } = heads[h];
    let end = lines.length;
    for (let k = h + 1; k < heads.length; k++) {
      if (!isWithin(heads[k].n, n)) { end = heads[k].i; break; }
    }
    const body = normalize(lines.slice(i, end).join("\n"));
    // 同じ番号が複数ある場合（目次の取りこぼし等）は長い方を採用
    if (!map.has(n) || map.get(n).length < body.length) map.set(n, body);
  }
  return { map, whole: normalize(lines.join("\n")) };
}

// quote が section に含まれるか。含まれなければ、実際に含まれる最も深い節を返す。
export function locate(text, section, quote) {
  const { map, whole } = sections(text);
  const q = normalize(quote);
  if (!whole.includes(q)) return { ok: false, reason: "not-found" };
  // 番号付きの節を持たない古い RFC（768・792・826 など）だけは、本文全体（"whole"）を出典の範囲にできる
  if (String(section) === "whole") {
    return !map.has("1") && !map.has("1.1") ? { ok: true } : { ok: false, reason: "has-sections: 節番号を指定すること" };
  }
  const sec = map.get(String(section));
  if (sec && sec.includes(q)) return { ok: true };
  let best = null;
  for (const [n, body] of map) {
    if (body.includes(q) && (!best || n.length > best.length)) best = n;
  }
  return { ok: false, reason: sec ? "other-section" : "no-such-section", foundIn: best };
}
