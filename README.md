# shopping-street-consulting

商店街コンサル（尾山台商店街をサンプルに、他の商店街にも使えるよう汎用化）のアプリ基盤です。

## 目的

- 商店街の店舗・来店・口コミ・施策・指標を一元管理する
- 施策の立案から効果測定までを同じデータ構造で追えるようにする

## 閲覧（静的Webアプリ）

`index.html` を開くと、商店街の店舗一覧・比較表・地図（OpenStreetMap）を確認できます。ビルドは不要です。ローカルで確認する場合はリポジトリ直下で `python -m http.server` を実行し、ブラウザで `http://localhost:8000` を開いてください（`file://` では CSV を読めません）。

### 別の商店街に差し替える

1. 比較 CSV を `data/<任意のフォルダ>/` に置く（列は [データ項目定義](docs/data-schema.md) に合わせる）
2. `data/streets.csv` に 1 行追加する（`street_id,street_name,street_osm_id,dataset`。`dataset` は CSV のパス）

コードの変更は不要です。

## ドキュメント

- [データ項目定義](docs/data-schema.md): 汎用データ項目（エンティティ・主なフィールド・関係）
