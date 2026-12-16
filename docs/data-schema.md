# データ項目定義（汎用）

商店街に限らず使えるよう、特定の商店街名に依存しない項目名で定義します。尾山台商店街はサンプルデータとして扱います。

## エンティティ一覧

| エンティティ | 説明 |
|---|---|
| `street` | 商店街（地区単位の単位） |
| `store` | 商店街内の店舗 |
| `visit_record` | 来店・イベント参加などの記録 |
| `review` | 口コミ・評価 |
| `initiative` | 集客・活性化の施策 |
| `kpi_value` | 施策に紐づく指標の測定値 |
| `interview` | 店主・関係者へのヒアリング記録 |

## 項目定義

### street（商店街）

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `street_id` | string | ○ | 主キー |
| `name` | string | ○ | 商店街名 |
| `area` | string | | 地区・所在エリア |
| `store_count` | integer | | 登録店舗数 |
| `created_at` | datetime | ○ | 作成日時 |

### store（店舗）

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `store_id` | string | ○ | 主キー |
| `street_id` | string | ○ | `street.street_id` への外部キー |
| `name` | string | ○ | 店舗名 |
| `category` | string | | 業種（飲食、物販、サービス等） |
| `opened_on` | date | | 開業日 |
| `is_active` | boolean | ○ | 営業中かどうか |

### visit_record（来店・イベント記録）

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `visit_id` | string | ○ | 主キー |
| `store_id` | string | | `store.store_id` への外部キー（商店街全体のイベントは空可） |
| `street_id` | string | ○ | `street.street_id` への外部キー |
| `occurred_on` | date | ○ | 発生日 |
| `source` | string | ○ | 記録元（レジ集計、アンケート、イベント受付など） |
| `count` | integer | ○ | 人数・件数 |

### review（口コミ・評価）

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `review_id` | string | ○ | 主キー |
| `store_id` | string | ○ | `store.store_id` への外部キー |
| `platform` | string | ○ | 掲載元（Google、食べログ等） |
| `rating` | number | | 評価点（掲載元のスケールのまま保持） |
| `body` | text | | 本文 |
| `posted_on` | date | | 投稿日 |

### initiative（施策）

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `initiative_id` | string | ○ | 主キー |
| `street_id` | string | ○ | `street.street_id` への外部キー |
| `title` | string | ○ | 施策名 |
| `goal` | string | ○ | 目的（新規獲得、初回利用・活性化など） |
| `priority` | integer | | 優先順位（小さいほど優先） |
| `status` | string | ○ | `planned` / `in_progress` / `done` / `on_hold` |
| `start_on` | date | | 開始予定日 |
| `end_on` | date | | 終了予定日 |

### kpi_value（指標の測定値）

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `kpi_id` | string | ○ | 指標名（例: 来店者数、口コミ件数） |
| `initiative_id` | string | | `initiative.initiative_id` への外部キー |
| `street_id` | string | ○ | `street.street_id` への外部キー |
| `measured_on` | date | ○ | 測定日 |
| `value` | number | ○ | 測定値 |
| `unit` | string | ○ | 単位 |

### interview（ヒアリング記録）

| 項目 | 型 | 必須 | 説明 |
|---|---|---|---|
| `interview_id` | string | ○ | 主キー |
| `street_id` | string | ○ | `street.street_id` への外部キー |
| `store_id` | string | | `store.store_id` への外部キー |
| `interviewed_on` | date | ○ | 実施日 |
| `summary` | text | ○ | 要点 |
| `issues` | text | | 課題 |

## 関係

- `street` 1 : N `store`
- `store` 1 : N `review`
- `street` 1 : N `visit_record`、`initiative`、`kpi_value`
- `initiative` 1 : N `kpi_value`

## 注意

- 主キーは文字列で持ち、採番ルールはアプリ側で決めます。
- 日付は `YYYY-MM-DD`、日時は ISO 8601 で統一します。

## 店舗比較データ（尾山台サンプル）

店舗の同業比較表は `data/oyamadai/` に置いています。列定義の全文は [generic_data_schema.md](../data/oyamadai/generic_data_schema.md)、データ本体は [oyamadai_ramen_comparison_generic.csv](../data/oyamadai/oyamadai_ramen_comparison_generic.csv) です。1行 = 1店舗です。

上記エンティティとの対応は次のとおりです。

| 比較表の列 | 対応先 |
|---|---|
| `street_id` / `street_name` | `street.street_id` / `street.name` |
| `shop_id` / `shop_name` / `industry` | `store.store_id` / `store.name` / `store.category` |
| `review_*` | `review` の集計値（現時点では未取得） |
| `retrieved_at` | 取得日 |

判定閾値（商店街内 50m、周辺 1km）は仮置きです。商店街ごとに変える場合は `zone_rule` 列に記録します。
