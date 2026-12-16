# 商店街・同業他社比較 汎用データ項目定義

尾山台商店街をサンプルとし、どの商店街にも使える共通項目を定義する。1行 = 1店舗。

型: `text` 文字列 / `number` 数値 / `date` YYYY-MM-DD / `enum` 固定値 / `url` URL
必須: ○ 必須 / △ 取得できた場合に記入 / - 任意

| 列名 | 型 | 必須 | 説明 | 記入例 |
|---|---|---|---|---|
| street_id | text | ○ | 商店街を一意に示す識別子。`都道府県コード-連番` などで付与する。 | `13-SETAGAYA-OYAMADAI` |
| street_name | text | ○ | 商店街の正式名称。 | 尾山台商店街 |
| street_osm_id | text | △ | 商店街の道路を表すOSM要素ID（`way/ID` 形式）。 | `way/43113331` |
| shop_id | text | ○ | 店舗の一意キー。OSM要素IDを優先し、無い場合は自前採番。 | `node/6361920290` |
| shop_name | text | ○ | 店舗名（表示名）。 | ラーメン　無邪気　自由が丘南口店 |
| industry | enum | ○ | 業種の大分類。 `ramen` / `cafe` / `bakery` / `izakaya` / `retail` / `service` / `other` のいずれか。 | ramen |
| industry_detail | text | - | 業種の詳細（例: つけ麺、家系）。 | つけ麺 |
| address | text | ○ | 住所または OSM 逆ジオコーディングの表示名。 | 自由が丘一丁目 付近 |
| lat | number | ○ | 緯度（WGS84, 小数点以下7桁まで）。 | 35.6069720 |
| lon | number | ○ | 経度（WGS84, 小数点以下7桁まで）。 | 139.6683485 |
| geo_source | enum | ○ | 座標の取得元。 `osm_nominatim` / `osm_overpass` / `google_maps` / `manual`。 | osm_nominatim |
| distance_to_street_m | number | ○ | 商店街の道路中心線からの最短距離（メートル, 整数）。 | 1352 |
| zone_judgment | enum | ○ | 判定。`商店街内`（≤50m）/ `商店街周辺`（≤1000m）/ `対象外`（>1000m）。閾値は `zone_rule` 列を参照。 | 対象外 |
| zone_rule | text | ○ | 判定に使った閾値（例: `in<=50m;near<=1000m`）。商店街ごとに変えた場合に比較可能にする。 | in<=50m;near<=1000m |
| comparison_group | text | ○ | 同業比較グループ名。`industry` と商店街内外の組み合わせ等で付与する。 | ramen_nearby_1km |
| review_good_summary | text | △ | 口コミ要約（良い点）。既存方針（Googleマップ・食べログ）で取得した要約のみ記入。 | （未取得） |
| review_bad_summary | text | △ | 口コミ要約（悪い点）。同上。 | （未取得） |
| review_source | enum | △ | 口コミの出典。 `google_maps` / `tabelog` / `both` / `none`。 | none |
| review_count | number | △ | 参照した口コミ件数。 | |
| source | text | ○ | 出典表記。OSM利用時は `© OpenStreetMap contributors (ODbL) / Nominatim` を必ず記載する。 | © OpenStreetMap contributors (ODbL) / Nominatim |
| retrieved_at | date | ○ | 取得日（YYYY-MM-DD）。 | 2026-12-15 |
| notes | text | - | 補足・注意事項（例: 閉店疑い、移転）。 | |

## 運用ルール
- 座標は必ず WGS84。OSM 利用時は Nominatim 1リクエスト/秒、User-Agent 明記。Overpass は失敗時に別ミラーへ切替、結果0件は「未取得」と区別して記録。
- `zone_judgment` は `distance_to_street_m` と `zone_rule` から機械的に算出する（手入力しない）。
- 口コミ要約は既存方針（Googleマップ・食べログ）に従う。方針外のソースは使わない。
- 商店街を差し替える場合は `street_id` / `street_name` / `street_osm_id` のみ変更し、他列は同じ定義で再取得する。
