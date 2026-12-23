# kyr-jp

`https://kyr.jp`（`www` なし集約）を正規 URL とする、Cloudflare Workers 製のステートレスなプライバシー＆接続チェッカーです。

- **ログ非保存:** Workers Logs / observability 無効
- **外部通信ゼロ:** 外部 CDN・解析タグ・外部フォント読み込みなし（各ページ単一 HTML にインライン）
- **CLI / API 対応:** `curl` や PowerShell からアクセスすると IP アドレスを 1 行で返却
- **ミニマルな UI:** トップページ（`/`）で接続・プライバシー情報を 1 画面表示。解説・FAQ は `/about`、ポリシーは `/privacy`

## 使い方（CLI / API）

```sh
# グローバル IP（1 行）
curl kyr.jp

# ネットワーク・エッジ情報（JSON）
curl -s https://kyr.jp/json

# 死活確認
curl -fsS https://kyr.jp/ok
curl -s -o /dev/null -w '%{http_code}\n' https://kyr.jp/204
```

PowerShell:

```powershell
curl.exe kyr.jp
irm kyr.jp
irm https://kyr.jp/json
(iwr https://kyr.jp/204 -UseBasicParsing).StatusCode
```

## エンドポイント

| パス | 応答 | CORS |
| --- | --- | --- |
| `GET /` | CLI（`curl` 等）→ IP 1 行 / ブラウザ → HTML / `?format=json` → JSON（`?format=text`・`?format=html` で強制切替） | CLI テキストのみ `*` |
| `GET /about` | サイトについて（解説・FAQ HTML） | なし |
| `GET /privacy` | プライバシーポリシー（HTML） | なし |
| `GET /ip` | IP 1 行 | `*` |
| `GET /json` | ネットワーク・エッジ情報 JSON（同一オリジン限定） | なし |
| `GET /headers` | リクエストヘッダー JSON（同一オリジン限定。Cookie / Authorization 等の機密ヘッダーは `[redacted]` に置換） | なし |
| `GET /ok` | `ok` | `*` |
| `GET /204` | `204 No Content`（キャプティブポータル判定用） | `*` |
| `GET /time` | UTC / JST 時刻 JSON | `*` |
| `GET /sitemap.xml` | サイトマップ（`/`・`/about`・`/privacy`） | — |
| `GET /robots.txt` | クローラー制御 | — |
| `GET /llms.txt` | サイト概要（Markdown） | — |
| `OPTIONS` | 公開エンドポイント（`/`・`/ip`・`/ok`・`/204`・`/time`）のみ `204`、以外は `405` | 公開分のみ `*` |
| その他 / 非対応メソッド | `404 Not Found` / `405 Method Not Allowed`（`Allow: GET, HEAD, OPTIONS`） | なし |

静的アイコン類は `/favicon-32.png`・`/apple-touch-icon.png`・`/og-image.png` で配信しています（`/favicon.ico` は `204`）。

### ホスト名・プロトコル分岐

- `www.kyr.jp` → `https://kyr.jp` へ `301`
- `http://kyr.jp` のブラウザアクセス（`/`・`/about`・`/privacy`）・`?format=html` → `https://kyr.jp` へ `301`
- `http://kyr.jp` の CLI アクセス（`curl kyr.jp` 等）→ リダイレクトせずそのまま応答
- `localhost` / `127.0.0.1` / `[::1]` / `*.localhost` はリダイレクトなし

## ディレクトリ構成

```text
kyr-jp/
├── .github/workflows/ci.yml   # CI（バンドル確認・ローカル疎通テスト）
├── package.json               # scripts: dev / deploy / check
├── wrangler.jsonc             # Workers・カスタムドメイン設定
└── src/
    ├── worker.js              # ルーティング・CLI/ブラウザ分岐・配信制御
    ├── index.html             # トップページ
    ├── about.html             # サイトについて（解説・FAQ）
    ├── privacy.html           # プライバシーポリシー
    ├── sitemap.xml            # サイトマップ
    ├── robots.txt             # クローラー制御
    ├── llms.txt               # サイト概要（Markdown）
    └── assets/
        ├── favicon-32.png     # ファビコン 32×32
        ├── apple-touch-icon.png # Apple Touch Icon 180×180
        └── og-image.png       # OGP 画像 1200×630
```

## ローカル開発・デプロイ

**必要環境:** Node.js 22.19 以上（24 以上推奨）、npm、Cloudflare アカウント

```sh
npm install
npm run dev      # ローカル起動（http://localhost:8787）
npm run check    # バンドル確認のみ（認証不要）
npm run deploy   # Cloudflare Workers へデプロイ（初回は npx wrangler login）
```

セルフホスト時の注意点:
- Workers Custom Domains を使うため、同一ホスト名の既存 A / AAAA / CNAME レコードは事前に削除しておく
- `http://` での CLI 応答を許可するため、Cloudflare 側の「Always Use HTTPS」は OFF にする
- 外部通信ゼロを維持するため、Cloudflare の Web Analytics（RUM）の自動スクリプト挿入は無効化する
- ローカル実行時は `package.json` の `dev` スクリプト（`--infer-origin-from-routes=false` 付き）を使用する

## プライバシー・セキュリティ検証

- `wrangler.jsonc` で `observability.enabled: false`・`workers_dev: false` を指定
- HTML 応答に `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`、`Permissions-Policy`、`X-Frame-Options: DENY`、`Strict-Transport-Security`、厳格な `Content-Security-Policy` を付与
- 外部スクリプト混入の確認（`0` であれば未混入）:

```sh
curl -s -H 'Accept: text/html' -A 'Mozilla/5.0' https://kyr.jp/ | grep -c cloudflareinsights
```

## CI

`.github/workflows/ci.yml` が `main` への push および Pull Request 時に、バンドル検証とローカル疎通テストを実行します（シークレット不要）。
