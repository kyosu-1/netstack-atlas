# ノードの書き方

1 ノード 1 ファイル（`data/nodes/<id>.json`）。見本は `data/nodes/bgp.json`。地図上の位置は `data/layout.json` が決める。

## 一番大事なルール

1. **事実には必ず出典を付ける。** RFC なら節番号まで（`{"rfc": 9293, "section": "3.5"}`）。付録は `"A.1"` のように書く。番号付きの節をまったく持たない古い RFC（768・792・826 など）に限り `"section": "whole"`（本文全体）を使える。
2. **RFC を出典にする事実には、原文の引用 `quote` を付ける。** その節の本文に**一字一句そのまま**含まれる英語の語句（25 語以内、できれば 5〜15 語）。`npm run verify` がその節に本当にあるかを機械的に確かめる。
3. **原文で確かめられないことは事実として書かない。** 自分の理解や補足は `memo`（解釈）に書く。
4. **IEEE 規格（Ethernet・VLAN・Wi-Fi）は本文を照合できない。** `{"ieee": "802.3"}` を出典にでき、サイトでは「未照合」と表示される。条項番号は確かな場合以外書かない。RFC で確かめられること（例：EtherType の値は RFC 9542、IP over Ethernet は RFC 894）はなるべく RFC を出典にする。
5. 日本語の `text` は、引用の直訳でなくてよいが、**引用と出典の節が言っている範囲を超えない**こと。

## 項目

| 項目 | 内容 |
|---|---|
| `id` | ファイル名と同じ英小文字 |
| `name` | 地図に出す短い名前（例 `TCP`） |
| `fullName` | 正式名（任意） |
| `kind` | `protocol` か `mechanism`（NAT・PMTUD・輻輳制御・HTTP の意味論など、それ自体は運ばれない仕組み） |
| `role` | 色。`web` / `naming`（名前解決） / `routing`（経路制御） / `security`（暗号・セキュア） / `base`（基盤） |
| `band` | 段。`link` / `ip` / `transport` / `tls` / `app`。`layout.json` の配置と一致させる |
| `specs` | 主たる仕様。`[{"rfc": 9293}]` や `[{"ieee": "802.3", "title": "IEEE 802.3 Ethernet", "url": "https://..."}]` |
| `summary` | 一文の要約（解釈を含んでよい、短く） |
| `placementNote` | 慣習的な層の呼び方と置き場所がずれる場合の「なぜここ？」。ずれなければ `null` |
| `facts` | 事実の配列。`{text, cite, quote}`。5〜8 件が目安。学ぶ人が「これを知っていれば骨格が分かる」ものを選ぶ |
| `edges` | 関係の線（下記） |
| `memo` | 解釈・学習メモの配列（出典不要。事実と混ぜない） |

## 関係の線

| type | 意味 | 出典 |
|---|---|---|
| `ridesOn` | 自分のメッセージがこのノードに運ばれる（ペイロードになる） | 必須（`cite` + `quote`） |
| `uses` | 内部で使う（例：QUIC が TLS のハンドシェイクを使う） | 必須 |
| `extends` | 拡張する（例：DNSSEC が DNS を拡張） | 必須 |
| `readFirst` | 先に読むと良い（解釈） | 不要 |

- **置き場所のルール**：`ridesOn` の相手より必ず上の段・行に置く。`npm run verify` が検査する。違反したら配置ではなく事実のほうを疑う。
- 「置き換えた・更新した」（RFC の Obsoletes / Updates）は書かない。RFC 公式索引から自動で生成する。

## 確認

```bash
npm run verify            # 全ノード
npm run verify -- tcp udp # 指定ノードの不一致だけ表示
```

不一致は、引用を原文どおりに直すか、節番号を直すか、事実ごと削る。RFC 本文は `cache/rfc/rfcNNNN.txt` に保存されるので、そこで探せる。

# シナリオの書き方

1 シナリオ 1 ファイル（`data/scenarios/<id>.json`）。実際の通信を順に追い、各ステップで 1 パケットを割って見せる。設計は `docs/superpowers/specs/2026-12-13-scenarios-design.md`、検査は `scripts/lib/scenarios.mjs`。

```json
{
  "id": "https-h2",
  "title": "https://example.com を開く（HTTP/2）",
  "summary": "一文で、このシナリオで何が分かるか",
  "actors": [{ "id": "pc", "name": "PC" }, { "id": "server", "name": "Web サーバー" }],
  "steps": [{
    "id": "tcp",
    "title": "接続を確立する（TCP）",
    "nodes": ["tcp", "ipv4", "ethernet"],
    "messages": [{ "from": "pc", "to": "server", "label": "SYN", "note": "任意の補足" }],
    "body": "このステップで何が起きるか、なぜこの順番かの説明（2〜4 文）",
    "facts": [{ "text": "…", "cite": { "rfc": 9293, "section": "3.5" }, "quote": "…" }],
    "packet": {
      "caption": "PC が送る SYN",
      "layers": [
        { "node": "ethernet", "fields": [
          { "name": "EtherType", "value": "0x0800", "meaning": "中身は IPv4", "kind": "spec", "next": true, "cite": { "rfc": 894, "section": "whole" }, "quote": "…" }
        ] }
      ]
    }
  }]
}
```

- `nodes`：そのステップで地図上に光らせるノード。
- `messages`：時系列図の矢印。`from`/`to` は `actors` の id。
- `body`：地の文の説明。事実として主張したいことは `facts` に出典付きで書く。`body` には出典で裏付けられない数値や断定を書かない。
- `facts`：ノードと同じ形（節番号＋原文の引用、照合される）。2〜5 件。
- `packet.layers`：外側（Ethernet）から内側へ。**内側の層は直前の層に `ridesOn` で乗っていること**（検査される）。
- `fields`：そのステップの理解に要る欄だけ（層ごとに 1〜4 個）。
  - `kind: "spec"`：仕様で決まる値（EtherType、プロトコル番号、ウェルノウンポート、ALPN の識別子、メッセージ種別の値など）。出典と引用が必須で、照合される。
  - `kind: "example"`：この例での値。IP アドレス・MAC アドレス・ドメインは文書用の予約値だけ（IPv4 `192.0.2.0/24`・`198.51.100.0/24`・`203.0.113.0/24`、IPv6 `2001:db8::/32`、MAC `00:00:5e:00:53:00`〜`ff`、`example.com`）。検査される。
  - `next: true`：その層で「中身を次に誰へ渡すか」を決める欄（EtherType、プロトコル番号、宛先ポート、ALPN など）。各層に原則 1 つ。
