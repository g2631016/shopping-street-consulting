# shopping-street-consulting

商店街コンサル（尾山台商店街をサンプルに、他の商店街にも使えるよう汎用化）のアプリ基盤です。

## 目的

- 商店街の店舗・来店・口コミ・施策・指標を一元管理する
- 施策の立案から効果測定までを同じデータ構造で追えるようにする

## 閲覧（静的Webアプリ）

`index.html` を開くと、次の5つの画面で商店街の状況を確認できます。

- **地図・一覧**: 店舗の地図（OpenStreetMap）と比較表（業種で絞り込み）
- **同業比較**: 業種ごとに店舗を並べて、住所・距離・判定・口コミなどを比べる
- **店舗カルテ**: 店舗ごとの情報、同業、改善の仮説
- **業種構成**: 業種と判定（商店街内・周辺）の件数
- **商店街全体・改善の仮説**: 概要と、データや立地から出したルールベースの仮説（AIによる生成ではありません）

ビルドは不要です。ローカルで確認する場合はリポジトリ直下で `python -m http.server` を実行し、ブラウザで `http://localhost:8000` を開いてください（`file://` では CSV を読めません）。

### 別の商店街に差し替える

1. 比較 CSV を `data/<任意のフォルダ>/` に置く（列は [データ項目定義](docs/data-schema.md) に合わせる）
2. `data/streets.csv` に 1 行追加する（`street_id,street_name,street_osm_id,dataset`。`dataset` は CSV のパス）

コードの変更は不要です。

### 口コミを入れる

掲載元（Yahoo!マップ・食べログ・Retty・エキテンなど、無料で閲覧できる公開ページ）の要約を、人が読んで `data/<商店街フォルダ>/reviews.csv` に1行ずつ転記します。1行 = 1つの良い点・改善要望です。

| 列 | 内容 |
|---|---|
| `review_id` | 一意の番号（例: `R0001`） |
| `shop_id` | 店舗の `shop_id`（比較 CSV と同じ値） |
| `platform` | 掲載元（`yahoo_map` / `tabelog` / `retty` / `ekiten` / `google_maps`） |
| `rating` | 掲載元の評価点（任意） |
| `posted_on` | 投稿日（`YYYY-MM-DD`、任意） |
| `sentiment` | `good`（良い点）/ `bad`（改善要望） |
| `category` | `taste` / `price` / `service` / `wait` / `atmosphere` / `other` |
| `summary` | 要約（本文の丸写しはしない） |
| `source_url` | 出典のURL |
| `checked_on` | 確認日（`YYYY-MM-DD`） |

転記すると、カルテ・同業比較・改善の仮説に自動で反映されます。店舗の同一性が確認できない口コミは入れません。

## ドキュメント

- [データ項目定義](docs/data-schema.md): 汎用データ項目（エンティティ・主なフィールド・関係）
