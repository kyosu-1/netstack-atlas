# シナリオとパケットの断面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 実際の通信を順に追うシナリオと、各ステップで 1 パケットを割って層の入れ子を見る断面を、v0.1 の地図に足す。

**Architecture:** シナリオは `data/scenarios/<id>.json`。検査は新しい `scripts/lib/scenarios.mjs`（ノード側の `checkCite` を共有）。`verify.mjs` と `build.mjs` がシナリオの引用も照合・公開判定する。画面は `site/app.js`（地図・ルーティング）に表示用フックを足し、シナリオの描画は新しい `site/scenario.js` に分ける。

**Tech Stack:** Node 22（依存なし、テストは `node --test`）、素の HTML/CSS/JS（SVG）。

**Spec:** `docs/superpowers/specs/2026-12-13-scenarios-design.md`

## Global Constraints

- 依存ライブラリを足さない。
- 仕様で決まる値（`kind: "spec"`）は RFC の節番号＋原文の引用が必須で、照合できなければビルド失敗。
- 例の値（`kind: "example"`）は文書用の予約値だけ：IPv4 は `192.0.2.0/24`・`198.51.100.0/24`・`203.0.113.0/24`、IPv6 は `2001:db8::/32`、ドメインは `example.com`/`example.net`/`example.org`、MAC は `00:00:5e:00:53:00`〜`00:00:5e:00:53:ff`。
- 断面の層は外側から内側へ。内側の層は直前の層に `ridesOn` で乗っていること。
- 文言は日本語、事実と解釈を見た目で分ける（v0.1 と同じ）。

## Review Focus

1. 例の値に予約範囲外の実在アドレスが混ざる → 検査で弾く（Task 1 のテスト `rejects real-world example IPv4`）。
2. 断面の層の順が「上に乗る」と矛盾（例: TLS の内側に TCP）→ 検査で弾く（Task 1 `rejects layer order that breaks ridesOn`）。
3. 存在しないステップ番号の URL（`#/scenario/https-h2/99`）→ 最初のステップに丸める（Task 3）。
4. シナリオ表示中にノードをクリック → 通常の詳細表示に移り、シナリオは解除される（Task 3）。
5. 狭い画面で時系列図・断面がはみ出す → 横スクロールで収まる（Task 5 のブラウザ確認）。

---

### Task 1: シナリオの形式と検査

**Files:**
- Create: `scripts/lib/scenarios.mjs`, `scripts/test/scenarios.test.mjs`
- Modify: `scripts/lib/data.mjs`（`checkCite` を export）、`package.json`（`"test": "node --test scripts/test/"`）

**Interfaces:**
- Produces:
  - `loadScenarios(): Promise<Scenario[]>`（`data/scenarios/*.json`、id とファイル名の一致を検査）
  - `validateScenarios(scenarios, nodes): string[]`（エラー文の配列）
  - `isReservedExample(value: string): boolean`
  - `scenarioCiteItems(scenario): {where, cite, quote}[]`（事実・spec 値の全引用。verify/build が使う）
  - 照合キー: `citeKey("scenario:" + scenario.id, cite, quote)`
- Scenario 形式:
  ```
  { id, title, summary, actors: [{id, name}],
    steps: [{ id, title, nodes: [nodeId], messages: [{from, to, label, note?}],
              body, facts: [{text, cite, quote}],
              packet?: { caption, layers: [{ node, fields: [{ name, value, meaning, kind: "spec"|"example", next?: true, cite?, quote? }] }] } }] }
  ```

- [ ] **Step 1: テストを書く** — `validateScenarios` に対し：正しい最小シナリオはエラー 0 件／存在しないノード／存在しない actor／`kind:"spec"` で cite なし／`rejects real-world example IPv4`（`8.8.8.8`）／`rejects layer order that breaks ridesOn`（ethernet→tcp→ipv4）。`isReservedExample`：`192.0.2.10`・`2001:db8::1`・`www.example.com`・`00:00:5e:00:53:01` は true、`8.8.8.8`・`google.com` は false。
- [ ] **Step 2: `npm test` で失敗を確認**
- [ ] **Step 3: 実装** — 例の判定は IPv4/IPv6/MAC/ドメインの形を見分け、どれでもない値（ポート番号、文字列）は true（予約値の検査対象外）。
- [ ] **Step 4: `npm test` で成功を確認**
- [ ] **Step 5: verify/build に組み込む** — `verify.mjs` はシナリオの引用も照合し `data/verification.json` に書く。`build.mjs` はシナリオを検査し、照合状態を付けて `ATLAS.scenarios` に出す。未照合の spec 値・事実があればビルド失敗。
- [ ] **Step 6: コミット**

### Task 2: シナリオ 2 本の中身

**Files:** Create `data/scenarios/https-h2.json`, `data/scenarios/https-h3.json`

- [ ] **Step 1:** https-h2：dhcp → arp → dns → tcp → tls → http2 の 6 ステップ。actor は PC・ルーター・DHCP サーバー・DNS リゾルバー・Web サーバー。各ステップに断面 1 つ（例: DNS 問い合わせは ethernet→ipv4→udp→dns、TLS ClientHello は ethernet→ipv4→tcp→tls13）。
- [ ] **Step 2:** https-h3：alt-svc の発見（HTTP/2 応答の Alt-Svc フィールド）→ QUIC ハンドシェイク（Initial パケットに TLS ClientHello）→ HTTP/3 リクエストの 3 ステップ。
- [ ] **Step 3:** `npm run verify` が不一致 0・形式エラー 0。
- [ ] **Step 4:** 独立のレビュー担当が日本語と引用・節を読み比べ、指摘を反映。
- [ ] **Step 5: コミット**

### Task 3: 画面の切り替えとルーティング

**Files:** Modify `site/app.js`, `site/index.html`, `site/style.css`

**Interfaces:**
- Produces: `window.ATLAS_UI = { highlightNodes(ids: string[]), clearHighlight(), roleColor(nodeId): string, nodeName(id): string, go(hash: string) }`
- ルーティング: `#/<node>` は従来どおり、`#/scenario/<id>/<n>`（n は 1 始まり）はシナリオ表示。範囲外の n は 1 に丸める。シナリオ表示中にノードをクリックしたら通常の詳細表示へ。

- [ ] **Step 1:** ヘッダに「地図」「シナリオ」の切り替え、地図の下にステップ一覧（シナリオ時のみ表示）。
- [ ] **Step 2:** ブラウザで `#/scenario/https-h2/99` が 1 に丸まり、ノードクリックで抜けることを確認。
- [ ] **Step 3: コミット**

### Task 4: シナリオ欄・時系列図・断面

**Files:** Create `site/scenario.js`; Modify `site/index.html`（読み込み）, `site/style.css`

**Interfaces:**
- Consumes: `window.ATLAS.scenarios`, `window.ATLAS_UI`
- Produces: `window.ATLAS_SCENARIO = { render(panelEl, stepsEl, scenarioId, stepIndex) }`

- [ ] **Step 1:** ステップ欄：見出し、時系列図（actor を縦線、メッセージを矢印。SVG）、説明（解釈扱いではなく地の文）、事実（v0.1 と同じ出典表示）、「パケットを割って見る」（details）。
- [ ] **Step 2:** 断面：外側から内側への入れ子の箱。層ごとに地図の役割色。`next` の欄を強調し次の層へ矢印。spec 値は出典と照合印、example 値は「例」の印。
- [ ] **Step 3:** ← → キーと「前へ／次へ」でステップ移動。地図ではステップの `nodes` を光らせる。
- [ ] **Step 4:** ブラウザで両シナリオの全ステップを確認（1440 幅とモバイル幅）。
- [ ] **Step 5: コミット**

### Task 5: 公開

- [ ] **Step 1:** `npm test && npm run verify && npm run build`
- [ ] **Step 2:** README と「このサイトについて」にシナリオの説明を追記。
- [ ] **Step 3:** push、Actions の成功と公開 URL の反映を確認。
