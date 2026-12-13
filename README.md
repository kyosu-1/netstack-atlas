# netstack-atlas

ネットワークのプロトコルを、**何の上に乗って運ばれるか**で層に積んだ学習用の地図。

https://kyosu-1.github.io/netstack-atlas/

- 縦の位置は「そのプロトコルのメッセージが何の中身として運ばれるか」で決める。各プロトコルは、自分を運ぶものより必ず上の段に置く（ビルド時に機械的に検査）。
- 色は役割（Web・名前解決・経路制御・暗号・基盤）。
- 詳細欄の事実には、すべて RFC の節番号つきの出典と原文の短い引用がある。引用がその節の本文に一字一句含まれるかをスクリプトで照合し、照合済みのものだけを公開する。
- 「置き換えた・更新した」の関係は RFC Editor の公式索引から自動生成する。
- 解釈（メモ・先に読むと良い順）は事実と見た目で分ける。
- **シナリオ**では実際の通信（https://example.com を HTTP/2 と HTTP/3 で開く）を 1 ステップずつ追い、各ステップで 1 パケットを割って、各層の「次に中身を渡す相手」を決める欄を見せる。仕様で決まる値は原文と照合し、例の値は文書用の予約値だけを使う（ビルド時に検査）。

## 使い方

```bash
npm run verify     # 事実の出典を RFC 本文と照合し、data/verification.json を更新
npm run relations  # RFC 公式索引から改訂関係を取り出し、data/rfc-index.json を更新
npm test           # 検査ロジックのテスト
npm run dev        # dist/ を作って http://localhost:4173 で確認
```

`main` に push すると GitHub Actions がビルドし、GitHub Pages に公開する。照合できていない RFC 引用が残っているとビルドは失敗する。

## 構成

| パス | 内容 |
|---|---|
| `data/nodes/*.json` | 1 プロトコル 1 ファイル。書き方は [docs/content-guide.md](docs/content-guide.md) |
| `data/layout.json` | 地図上の配置（段・行・列） |
| `data/scenarios/*.json` | シナリオ。書き方は [docs/content-guide.md](docs/content-guide.md) |
| `data/verification.json` | 照合結果（`npm run verify` が生成） |
| `data/rfc-index.json` | RFC の改訂関係（`npm run relations` が生成） |
| `site/` | 画面（HTML・CSS・JS、依存ライブラリなし） |
| `scripts/` | 照合・索引・ビルド |
| `docs/superpowers/specs/` | 設計 |

## 引用と権利

RFC からの引用は IETF Trust Legal Provisions に基づき、改変せず RFC 番号を明記して掲載している。要約・地図・メモはこのリポジトリ独自のもの。
