(function () {
  'use strict';

  const STREET_INDEX_PATH = 'data/streets.csv';
  const EMPTY_TEXT = '未取得';
  const TABLE_COLUMNS = [
    'shop_name', 'industry', 'industry_detail', 'address', 'distance_to_street_m',
    'zone_judgment', 'review_good_summary', 'review_bad_summary', 'review_source',
    'review_count', 'retrieved_at',
  ];
  const COLUMN_LABELS = {
    shop_name: '店舗名',
    industry: '業種',
    industry_detail: '業種詳細',
    address: '住所',
    distance_to_street_m: '距離(m)',
    zone_judgment: '判定',
    review_good_summary: '口コミ（良い点）',
    review_bad_summary: '口コミ（悪い点）',
    review_source: '口コミ出典',
    review_count: '口コミ件数',
    retrieved_at: '取得日',
    notes: '備考',
  };
  const INDUSTRY_LABELS = {
    ramen: 'ラーメン',
    cafe: 'カフェ',
    bakery: 'パン屋',
    izakaya: '居酒屋',
    retail: '小売',
    service: 'サービス',
    other: 'その他',
  };
  // 商店街に業種が無いときに「未登録」として示す候補
  const CANDIDATE_INDUSTRIES = ['ramen', 'cafe', 'bakery', 'izakaya', 'retail', 'service'];
  // 表示順（カフェ → パン屋 → ラーメン → その他）。「その他」は industry_detail で分ける
  const GROUP_ORDER = ['cafe', 'bakery', 'ramen', 'izakaya', 'retail', 'service',
    'other:restaurant', 'other:fast_food', 'other'];
  const OTHER_GROUP_LABELS = { restaurant: '飲食店', fast_food: 'ファストフード' };
  const ZONES = ['商店街内', '商店街周辺'];

  const $ = (id) => document.getElementById(id);
  const els = {
    street: $('street-select'),
    status: $('status'),
    streetLink: $('street-osm-link'),
    mapIndustry: $('map-industry'),
    mapTable: $('shop-table'),
    compareIndustry: $('compare-industry'),
    compareNote: $('compare-note'),
    compareTable: $('compare-table'),
    cardStore: $('card-store'),
    card: $('card'),
    industryBars: $('industry-bars'),
    zoneBars: $('zone-bars'),
    summary: $('summary'),
    streetSuggestions: $('street-suggestions'),
    storeSuggestions: $('store-suggestions'),
  };

  let map;
  let markerLayer;
  let stores = [];
  let columns = [];
  let reviews = [];

  const REVIEW_CATEGORY_LABELS = {
    taste: '味',
    price: '価格',
    service: '接客',
    wait: '待ち時間',
    atmosphere: '雰囲気',
    other: 'その他',
  };
  const SENTIMENT_LABELS = { good: '良い点', bad: '改善要望' };
  const PLATFORM_LABELS = { yahoo_map: 'Yahoo!マップ', tabelog: '食べログ', retty: 'Retty', ekiten: 'エキテン' };

  // Parses CSV text, supporting quoted fields, escaped quotes and CRLF line endings.
  function parseCsv(text) {
    const source = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (inQuotes) {
        if (ch === '"' && source[i + 1] === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && source[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    if (field !== '' || row.length > 0) {
      row.push(field);
      rows.push(row);
    }

    const [header, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''));
    return body.map((cells) => {
      const record = {};
      header.forEach((name, idx) => {
        record[name.trim()] = (cells[idx] || '').trim();
      });
      return record;
    });
  }

  async function fetchCsv(path) {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`${path} の読み込みに失敗しました (${res.status})`);
    }
    return parseCsv(await res.text());
  }

  function setStatus(message, isError) {
    els.status.textContent = message;
    els.status.classList.toggle('error', Boolean(isError));
  }

  function industryLabel(value) {
    return INDUSTRY_LABELS[value] || value || '未分類';
  }

  function isEmptyValue(col, value) {
    return value === '' || (col === 'review_source' && value === 'none');
  }

  function hasReview(store) {
    return reviewsOf(store).length > 0 ||
      !isEmptyValue('review_good_summary', store.review_good_summary) ||
      !isEmptyValue('review_bad_summary', store.review_bad_summary);
  }

  function fillSelect(select, options, allLabel) {
    select.replaceChildren();
    if (allLabel !== undefined) select.append(new Option(allLabel, ''));
    options.forEach(({ value, label }) => select.append(new Option(label, value)));
  }

  function industriesInData() {
    return [...new Set(stores.map((s) => s.industry).filter(Boolean))].sort();
  }

  function groupOf(store) {
    if (store.industry === 'other' && OTHER_GROUP_LABELS[store.industry_detail]) {
      return `other:${store.industry_detail}`;
    }
    return store.industry;
  }

  function groupLabel(key) {
    if (key.startsWith('other:')) return `その他（${OTHER_GROUP_LABELS[key.slice(6)]}）`;
    return industryLabel(key);
  }

  function groupOptions() {
    const keys = new Set(stores.map(groupOf));
    return [...GROUP_ORDER.filter((k) => keys.has(k)), ...[...keys].filter((k) => k && !GROUP_ORDER.includes(k))].map((k) => ({ value: k, label: groupLabel(k) }));
  }

  function sortByGroup(list) {
    const rank = (s) => {
      const i = GROUP_ORDER.indexOf(groupOf(s));
      return i === -1 ? GROUP_ORDER.length : i;
    };
    return [...list].sort((a, b) => rank(a) - rank(b));
  }

  // 同じ店舗名が複数あるときは、判定と距離を添えて区別する
  function labelDuplicateNames(list) {
    const counts = {};
    list.forEach((s) => { counts[s.shop_name] = (counts[s.shop_name] || 0) + 1; });
    list.forEach((s) => {
      s.display = counts[s.shop_name] > 1
        ? `${s.shop_name}（${s.zone_judgment || '判定なし'}・${s.distance_to_street_m || '-'}m）`
        : s.shop_name;
    });
  }

  // ---- 地図・一覧 ----

  function reviewsOf(store) {
    return reviews.filter((r) => r.shop_id === store.shop_id);
  }

  // 件数の多いカテゴリを「味 2・待ち時間 1」の形式で返す（口コミがなければ空文字）
  function categorySummary(store, sentiment) {
    const list = reviewsOf(store).filter((r) => r.sentiment === sentiment);
    return Object.keys(REVIEW_CATEGORY_LABELS)
      .map((key) => ({ key, count: list.filter((r) => (r.category || 'other') === key).length }))
      .filter((c) => c.count > 0)
      .map((c) => `${REVIEW_CATEGORY_LABELS[c.key]} ${c.count}`)
      .join('・');
  }

  // 良い点を先、改善要望を後に並べる
  function sortBySentiment(list) {
    return [...list].sort((a, b) => (a.sentiment === 'bad') - (b.sentiment === 'bad'));
  }

  function topCategories(list) {
    const counts = {};
    list.forEach((r) => {
      const key = r.category || 'other';
      counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({ key, label: REVIEW_CATEGORY_LABELS[key] || key, count }));
  }

  function reviewBlock(store) {
    const list = reviewsOf(store);
    const wrap = document.createElement('div');
    wrap.className = 'reviews';
    const heading = document.createElement('h3');
    heading.textContent = "口コミ要約（" + list.length + " 項目）";
    wrap.append(heading);

    if (list.length === 0) {
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent = '口コミは未入力です。掲載元の要約を 対象商店街の reviews.csv に追加すると表示されます。';
      wrap.append(note);
      return wrap;
    }

    Object.keys(REVIEW_CATEGORY_LABELS).forEach((key) => {
      const group = list.filter((r) => (r.category || 'other') === key);
      if (group.length === 0) return;
      const groupHeading = document.createElement('h4');
      groupHeading.className = 'review-group-title';
      groupHeading.textContent = `${REVIEW_CATEGORY_LABELS[key]}（${group.length} 件）`;
      const ul = document.createElement('ul');
      ul.className = 'review-list';
      sortBySentiment(group).forEach((r) => {
        const li = document.createElement('li');
        li.className = `review review-${r.sentiment || 'good'}`;
        const head = document.createElement('div');
        head.className = 'review-head';
        const sentiment = document.createElement('span');
        sentiment.className = 'sentiment';
        sentiment.textContent = SENTIMENT_LABELS[r.sentiment] || '口コミ';
        const meta = document.createElement('span');
        meta.className = 'review-meta';
        meta.textContent = [
          PLATFORM_LABELS[r.platform] || r.platform,
          r.rating ? `★${r.rating}` : '',
          r.posted_on,
          r.checked_on ? `確認 ${r.checked_on}` : '',
        ].filter(Boolean).join(' ・ ');
        head.append(sentiment, meta);
        if (r.source_url) {
          const source = document.createElement('a');
          source.className = 'ext-link';
          source.href = r.source_url;
          source.target = '_blank';
          source.rel = 'noopener';
          source.textContent = '出典';
          head.append(source);
        }
        const body = document.createElement('p');
        body.className = 'review-body';
        body.textContent = r.summary || EMPTY_TEXT;
        li.append(head, body);
        ul.append(li);
      });
      wrap.append(groupHeading, ul);
    });
    return wrap;
  }

  // 店舗データの要約・件数が空の店だけ、口コミファイルの内容で補う
  function applyReviewSummaries() {
    stores.forEach((s) => {
      const mine = reviewsOf(s);
      if (mine.length === 0) return;
      const join = (sentiment) => mine
        .filter((r) => r.sentiment === sentiment && r.summary)
        .map((r) => r.summary)
        .join('・');
      if (isEmptyValue('review_good_summary', s.review_good_summary)) s.review_good_summary = join('good');
      if (isEmptyValue('review_bad_summary', s.review_bad_summary)) s.review_bad_summary = join('bad');
      // 要約の項目数と掲載元の口コミ件数は別に扱う。
      if (isEmptyValue('review_source', s.review_source)) {
        s.review_source = [...new Set(mine.map((r) => PLATFORM_LABELS[r.platform] || r.platform))].join('・');
      }
    });
  }

  // 口コミの読み込み（口コミファイルがない商店街は空として扱う）
  async function loadReviews(datasetPath) {
    const path = datasetPath.replace(/[^/]+$/, 'reviews.csv');
    try {
      return (await fetchCsv(path)).filter((r) => r.shop_id);
    } catch (err) {
      return [];
    }
  }

  function externalLink(href, text) {
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    a.className = 'ext-link';
    a.textContent = text;
    return a;
  }

  // 店舗の出典URL（店舗データ → 口コミファイルの順）
  function sourceUrlOf(store) {
    if (store.review_source_url) return store.review_source_url;
    const first = reviewsOf(store).find((r) => r.source_url);
    return first ? first.source_url : '';
  }

  function osmLink(id, text) {
    const a = document.createElement('a');
    a.href = `https://www.openstreetmap.org/${id}`;
    a.target = '_blank';
    a.rel = 'noopener';
    a.className = 'ext-link';
    a.textContent = text;
    return a;
  }

  function makeChip(value) {
    const chip = document.createElement('span');
    chip.className = `chip chip-${value || 'other'}`;
    chip.textContent = industryLabel(value);
    return chip;
  }

  function initMap() {
    if (typeof L === 'undefined') { $('map').textContent = '地図ライブラリを読み込めませんでした。通信環境を確認してください。店舗一覧は引き続き利用できます。'; return; }
    map = L.map('map');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(map);
    markerLayer = L.layerGroup().addTo(map);
    map.setView([35.6, 139.65], 14);
  }

  function renderMap(rows) {
    if (!map || !markerLayer || !$('map').offsetWidth) return;
    markerLayer.clearLayers();
    const points = [];
    rows.forEach((store) => {
      const lat = Number(store.lat);
      const lon = Number(store.lon);
      if (store.lat === '' || store.lon === '' || Number.isNaN(lat) || Number.isNaN(lon)) return;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.append(osmLink(store.shop_id, store.display));
      const detail = document.createElement('div');
      detail.textContent = `${industryLabel(store.industry)} / 距離 ${store.distance_to_street_m || '-'}m / ${store.zone_judgment || '-'}`;
      popup.append(title, detail);
      const cardButton = document.createElement('button'); cardButton.type = 'button'; cardButton.className = 'popup-card'; cardButton.textContent = '店舗カルテを見る →'; cardButton.addEventListener('click', () => openStore(stores.indexOf(store))); popup.append(cardButton);
      const colors = { cafe: '#007b78', bakery: '#b66621', ramen: '#c34f45', izakaya: '#9460a9', retail: '#4379aa', service: '#647846' };
      L.circleMarker([lat, lon], { radius: 8, color: '#ffffff', weight: 2, fillColor: colors[store.industry] || '#526b75', fillOpacity: 1 }).bindPopup(popup).addTo(markerLayer);
      points.push([lat, lon]);
    });
    if (points.length > 0) {
      map.fitBounds(points, { padding: [24, 24], maxZoom: 16 });
    }
  }

  function renderMapTable(rows) {
    const cols = TABLE_COLUMNS.filter((c) => columns.includes(c) && stores.some((s) => !isEmptyValue(c, s[c])));
    const thead = els.mapTable.tHead;
    const tbody = els.mapTable.tBodies[0];
    thead.replaceChildren();
    tbody.replaceChildren();

    const headRow = document.createElement('tr');
    cols.forEach((c) => {
      const th = document.createElement('th');
      th.textContent = COLUMN_LABELS[c] || c;
      headRow.append(th);
    });
    thead.append(headRow);

    rows.forEach((store) => {
      const tr = document.createElement('tr');
      cols.forEach((c) => {
        const td = document.createElement('td');
        const value = store[c];
        if (isEmptyValue(c, value)) {
          td.textContent = EMPTY_TEXT;
          td.classList.add('empty');
        } else {
          if (c === 'industry') {
            td.append(makeChip(value));
          } else if (c === 'shop_name') {
            td.append(osmLink(store.shop_id, value));
          } else if (c === 'review_source' && sourceUrlOf(store)) {
            td.append(externalLink(sourceUrlOf(store), value));
          } else {
            td.textContent = value;
          }
        }
        tr.append(td);
      });
      tbody.append(tr);
    });
  }

  function renderMapTab() {
    const industry = els.mapIndustry.value;
    const query = $('map-search').value.trim().toLocaleLowerCase(); const zone = $('map-zone').value; const rows = stores.filter((s) => (!industry || groupOf(s) === industry) && (!zone || s.zone_judgment === zone) && (!query || [s.shop_name, s.address, s.industry, s.industry_detail].join(' ').toLocaleLowerCase().includes(query)));
    const withoutCoords = rows.filter((s) => s.lat === '' || s.lon === '').length;
    renderDirectory(rows);
    renderMapTable(rows);
    renderMap(rows);
    setStatus(`表示 ${rows.length} 件 / 全 ${stores.length} 件` +
      (withoutCoords ? `（座標なし ${withoutCoords} 件は地図に表示されません）` : ''));
  }

  // ---- 同業比較 ----

  function renderCompare() {
    const industry = els.compareIndustry.value;
    const rows = stores.filter((s) => groupOf(s) === industry);
    const thead = els.compareTable.tHead;
    const tbody = els.compareTable.tBodies[0];
    thead.replaceChildren();
    tbody.replaceChildren();

    if (rows.length === 0) {
      els.compareNote.textContent = '該当する店舗がありません。';
      return;
    }
    const inside = rows.filter((s) => s.zone_judgment === ZONES[0]).length;
    const reviewed = rows.filter(hasReview).length;
    els.compareNote.textContent =
      `${groupLabel(industry)} ${rows.length} 軒（商店街内 ${inside} / 周辺 ${rows.length - inside}）。` +
      `口コミを入力済みは ${reviewed} 軒です。未取得の項目は「${EMPTY_TEXT}」と表示しています。`;

    const headRow = document.createElement('tr');
    const corner = document.createElement('th');
    corner.textContent = '項目';
    headRow.append(corner);
    rows.forEach((s) => {
      const th = document.createElement('th');
      th.append(osmLink(s.shop_id, s.display));
      headRow.append(th);
    });
    thead.append(headRow);

    const fields = ['industry_detail', 'address', 'distance_to_street_m', 'zone_judgment',
      'review_good_summary', 'review_bad_summary', 'review_count'];
    fields.forEach((field) => {
      const tr = document.createElement('tr');
      const label = document.createElement('th');
      label.textContent = COLUMN_LABELS[field] || field;
      tr.append(label);
      rows.forEach((s) => {
        const td = document.createElement('td');
        const value = s[field];
        if (isEmptyValue(field, value)) {
          td.textContent = EMPTY_TEXT;
          td.classList.add('empty');
        } else {
          td.textContent = value;
        }
        tr.append(td);
      });
      tbody.append(tr);
    });

    [
      ['入力済み要約', (s) => String(reviewsOf(s).length) + ' 項目'],
      ['良い点（カテゴリ別）', (s) => categorySummary(s, 'good')],
      ['改善要望（カテゴリ別）', (s) => categorySummary(s, 'bad')],
    ].forEach(([label, pick]) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = label;
      tr.append(th);
      rows.forEach((s) => {
        const td = document.createElement('td');
        const value = pick(s);
        if (value === '') {
          td.textContent = EMPTY_TEXT;
          td.classList.add('empty');
        } else {
          td.textContent = value;
        }
        tr.append(td);
      });
      tbody.append(tr);
    });
  }

  // ---- 店舗カルテ ----

  function dataRow(label, value) {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    if (isEmptyValue(label, value)) {
      dd.textContent = EMPTY_TEXT;
      dd.classList.add('empty');
    } else {
      dd.textContent = value;
    }
    wrap.append(dt, dd);
    return wrap;
  }

  function renderCard() {
    const store = stores[els.cardStore.value];
    els.card.replaceChildren();
    if (!store) return;

    const title = document.createElement('h2');
    title.append(osmLink(store.shop_id, store.display));
    const meta = document.createElement('p');
    meta.className = 'meta';
    const zone = document.createElement('span');
    zone.textContent = `${store.zone_judgment || '判定なし'} ・ 商店街から ${store.distance_to_street_m || '-'}m`;
    meta.append(makeChip(store.industry), zone);

    const dl = document.createElement('dl');
    dl.className = 'card-grid';
    [
      ['住所', store.address],
      ['業種詳細', store.industry_detail],
      ['口コミ（良い点）', store.review_good_summary],
      ['口コミ（悪い点）', store.review_bad_summary],
      ['掲載元の表示値', store.review_count ? store.review_count + '（単位は出典参照）' : ''],
      ['取得日', store.retrieved_at],
    ].forEach(([label, value]) => dl.append(dataRow(label, value)));

    const sameIndustry = stores.filter((s) => s !== store && groupOf(s) === groupOf(store));
    const peers = document.createElement('p');
    peers.className = 'note';
    peers.textContent = sameIndustry.length
      ? `同業（${industryLabel(store.industry)}）: ${sameIndustry.map((s) => s.display).join('、')}`
      : `この商店街に同業（${industryLabel(store.industry)}）は他にありません。`;

    const heading = document.createElement('h3');
    heading.textContent = 'この店舗の改善の仮説';
    const list = document.createElement('ul');
    list.className = 'suggestions';
    storeSuggestions(store).forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      list.append(li);
    });
    if (list.children.length === 0) {
      const li = document.createElement('li');
      li.textContent = '目立った課題は見つかりませんでした。';
      list.append(li);
    }

    els.card.append(title, meta, dl, reviewBlock(store), peers, heading, list);
  }

  // ---- 業種構成 ----

  function renderBars(container, entries) {
    container.replaceChildren();
    const max = Math.max(1, ...entries.map((e) => e.count));
    entries.forEach(({ label, count }) => {
      const row = document.createElement('div');
      row.className = 'bar-row';
      const name = document.createElement('span');
      name.className = 'bar-label';
      name.textContent = label;
      const track = document.createElement('div');
      track.className = 'bar-track';
      const fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.width = `${Math.round((count / max) * 100)}%`;
      track.append(fill);
      const value = document.createElement('span');
      value.className = 'bar-value';
      value.textContent = `${count} 件`;
      row.append(name, track, value);
      container.append(row);
    });
  }

  function renderStructure() {
    const keys = groupOptions().map((g) => g.value);
    renderBars(els.industryBars, keys.map((k) => ({
      label: groupLabel(k),
      count: stores.filter((s) => groupOf(s) === k).length,
    })));
    renderBars(els.zoneBars, ZONES.map((z) => ({
      label: z,
      count: stores.filter((s) => s.zone_judgment === z).length,
    })));
  }

  // ---- 改善の仮説（ルールベース） ----

  function storeSuggestions(store) {
    const out = [];
    if (!hasReview(store)) {
      out.push('口コミが未取得です。Googleマップ・食べログの要約を転記すると、良い点・悪い点を比べられます。');
    }
    if (store.lat === '' || store.lon === '') {
      out.push('座標がないため地図に表示されません。住所から座標を補ってください。');
    }
    const badTop = topCategories(reviewsOf(store).filter((r) => r.sentiment === 'bad'))[0];
    if (badTop) {
      out.push(`改善要望は「${badTop.label}」に関するものが多いです（${badTop.count}項目）。該当する点の見直しを検討できます。`);
    }
    if (store.zone_judgment === ZONES[1] && Number(store.distance_to_street_m) > 500) {
      out.push('商店街から500m超です。通り沿いの案内や共同企画で、来街者の回遊を促す余地があります。');
    }
    const sameArea = stores.filter((s) => s !== store && s.industry === store.industry &&
      s.zone_judgment === store.zone_judgment).length;
    if (store.industry && sameArea >= 1) {
      out.push(`同業が同じ判定エリアに ${sameArea + 1} 軒あります。提供時間・テイクアウト・客層などの違いを比べると、打ち手が見えます。`);
    }
    return out;
  }

  function streetSuggestions() {
    const out = [];
    const reviewed = stores.filter(hasReview).length;
    if (reviewed === 0) {
      out.push('口コミが1件もありません。まず全店の口コミ要約を転記すると、業種ごとの比較ができます。');
    }
    const badTop = topCategories(reviews.filter((r) => r.sentiment === 'bad'))[0];
    if (badTop && badTop.count >= 2) {
      out.push(`改善要望は「${badTop.label}」が最多（${badTop.count}項目）です。商店街全体で共有できる課題か、追加調査で確認しましょう。`);
    }
    CANDIDATE_INDUSTRIES.forEach((v) => {
      if (!stores.some((s) => s.industry === v)) {
        out.push(`${industryLabel(v)}が未登録です。空き店舗の誘致や、既存店との連携企画の候補になり得ます。`);
      }
    });
    const cafes = stores.filter((s) => s.industry === 'cafe').length;
    if (cafes >= 3) {
      out.push(`カフェが ${cafes} 軒あります。テイクアウトや時間帯など、店ごとの差別化を比べる価値があります。`);
    }
    if (stores.some((s) => s.industry === 'bakery') && cafes > 0) {
      out.push('パン屋とカフェがあるため、朝の共同セット企画の候補になり得ます。');
    }
    return out;
  }

  function renderSuggestions() {
    els.streetSuggestions.replaceChildren();
    els.storeSuggestions.replaceChildren();
    const street = streetSuggestions();
    street.forEach((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      els.streetSuggestions.append(li);
    });
    if (street.length === 0) {
      const li = document.createElement('li');
      li.textContent = '商店街全体で目立った課題は見つかりませんでした。';
      els.streetSuggestions.append(li);
    }
    stores.forEach((store) => {
      storeSuggestions(store).forEach((text) => {
        const li = document.createElement('li');
        li.textContent = `${store.display}：${text}`;
        els.storeSuggestions.append(li);
      });
    });
  }

  function renderSummary() {
    const reviewed = stores.filter(hasReview).length;
    const dates = stores.map((s) => s.retrieved_at).filter(Boolean).sort();
    const items = [
      ['店舗数', `${stores.length} 軒`],
      ['商店街内 / 周辺', `${stores.filter((s) => s.zone_judgment === ZONES[0]).length} / ${stores.filter((s) => s.zone_judgment === ZONES[1]).length}`],
      ['入力済み要約', String(reviews.length) + ' 項目'],
      ['口コミ入力済み', `${reviewed} / ${stores.length} 軒`],
      ['業種の数', `${industriesInData().length} 種類`],
      ['最新の取得日', dates.length ? dates[dates.length - 1] : EMPTY_TEXT],
    ];
    els.summary.replaceChildren();
    items.forEach(([label, value]) => {
      const card = document.createElement('div');
      card.className = 'summary-item';
      const k = document.createElement('span');
      k.textContent = label;
      const v = document.createElement('strong');
      v.textContent = value;
      card.append(k, v);
      els.summary.append(card);
    });
  }

  // ---- 読み込み・画面の組み立て ----

  function populateAll() {
    fillSelect(els.mapIndustry, groupOptions(), 'すべて');
    fillSelect(els.compareIndustry, groupOptions());
    fillSelect(els.cardStore, stores.map((s, idx) => ({ value: idx,     label: s.display })));
    renderMapTab();
    renderCompare();
    renderCard();
    renderStructure();
    renderDashboard();
    renderSummary();
    renderSuggestions();
  }

  async function loadStreet(street) {
    setStatus('読み込み中…');
    stores = sortByGroup(await fetchCsv(street.dataset));
    $("dashboard-title").textContent = street.street_name + " の概要";
    els.streetLink.href = `https://www.openstreetmap.org/${street.street_osm_id}`;
    els.streetLink.textContent = `${street.street_name}の道路をOpenStreetMapで見る`;
    labelDuplicateNames(stores);
    reviews = await loadReviews(street.dataset);
    applyReviewSummaries();
    columns = stores.length ? Object.keys(stores[0]) : [];
    populateAll();
  }

  function showTab(id) {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === id));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === id));
    if (id === 'tab-map' && map) { map.invalidateSize(); renderMapTab(); }
  }

  function showError(err) {
    setStatus(err.message || String(err), true);
  }

  async function init() {
    initMap();
    document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    els.mapIndustry.addEventListener('change', renderMapTab);
    els.compareIndustry.addEventListener('change', renderCompare);
    els.cardStore.addEventListener('change', renderCard);
    try {
      const streets = await fetchCsv(STREET_INDEX_PATH);
      if (streets.length === 0) throw new Error('商店街の索引（data/streets.csv）が空です');
      fillSelect(els.street, streets.map((s, idx) => ({ value: idx, label: s.street_name })));
      els.street.addEventListener('change', () => loadStreet(streets[els.street.value]).catch(showError));
      await loadStreet(streets[0]);
    } catch (err) {
      showError(err);
    }
  }

  function openStore(index) {
    els.cardStore.value = String(index);
    renderCard();
    showTab('tab-card');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderDirectory(rows) {
    const list = $('directory-list');
    list.replaceChildren();
    $('directory-count').textContent = rows.length + ' 軒';
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'note directory-empty';
      empty.textContent = '条件に合う店舗がありません。検索条件を変更してください。';
      list.append(empty);
    }
    rows.forEach((store) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'directory-item';
      const name = document.createElement('strong');
      name.textContent = store.display;
      const meta = document.createElement('span');
      meta.textContent = groupLabel(groupOf(store)) + ' · ' + (store.zone_judgment || '判定なし') + ' · ' + (store.distance_to_street_m || '—') + 'm';
      button.append(name, meta);
      button.addEventListener('click', () => {
        const lat = Number(store.lat), lon = Number(store.lon);
        if (map && store.lat && store.lon && Number.isFinite(lat) && Number.isFinite(lon)) {
          map.setView([lat, lon], 17);
          list.querySelectorAll('.directory-item').forEach((item) => item.classList.remove('selected'));
          button.classList.add('selected');
        } else {
          openStore(stores.indexOf(store));
        }
      });
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'directory-card-link';
      card.textContent = 'カルテ →';
      card.addEventListener('click', () => openStore(stores.indexOf(store)));
      const row = document.createElement('div');
      row.className = 'directory-row';
      row.append(button, card);
      list.append(row);
    });
  }

  function renderDashboard() {
    const reviewed = stores.filter(hasReview).length;
    const stats = [
      ['登録店舗', stores.length + ' 軒', '対象地域の登録データ'],
      ['商店街内', stores.filter((s) => s.zone_judgment === '商店街内').length + ' 軒', '現在の距離判定'],
      ['業種', industriesInData().length + ' 種類', '登録された業種'],
      ['口コミ入力済み', reviewed + ' / ' + stores.length, '要約がある店舗']
    ];
    const box = $('dashboard-stats');
    box.replaceChildren();
    stats.forEach(([label, value, note]) => {
      const el = document.createElement('div');
      el.className = 'stat-card';
      const a = document.createElement('span'); a.textContent = label;
      const b = document.createElement('strong'); b.textContent = value;
      const c = document.createElement('small'); c.textContent = note;
      el.append(a, b, c); box.append(el);
    });
    const groups = $('dashboard-groups');
    groups.replaceChildren();
    [...new Set(stores.map(groupOf))].filter(Boolean)
      .sort((a,b) => stores.filter(s => groupOf(s) === b).length - stores.filter(s => groupOf(s) === a).length)
      .forEach((key) => {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'group-button';
        const label = document.createElement('span'); label.textContent = groupLabel(key);
        const count = document.createElement('strong'); count.textContent = stores.filter(s => groupOf(s) === key).length + ' 軒 →';
        btn.append(label, count);
        btn.addEventListener('click', () => {
          els.mapIndustry.value = key;
          $('map-search').value = ''; $('map-zone').value = '';
          showTab('tab-map'); renderMapTab();
        });
        groups.append(btn);
      });
    const actions = $('dashboard-actions');
    actions.replaceChildren();
    [['同業比較', '業種ごとの特徴と口コミを確認', 'tab-compare'],
     ['店舗カルテ', '店舗ごとの情報と改善の仮説を確認', 'tab-card'],
     ['全体の改善案', '商店街全体の仮説を検討', 'tab-overview']].forEach(([title, desc, id]) => {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'action-button';
      const a = document.createElement('strong'); a.textContent = title + ' →';
      const b = document.createElement('span'); b.textContent = desc;
      btn.append(a,b); btn.addEventListener('click', () => showTab(id)); actions.append(btn);
    });
  }

  function exportVisibleStores() {
    const query = $('map-search').value.trim().toLocaleLowerCase();
    const zone = $('map-zone').value;
    const industry = els.mapIndustry.value;
    const rows = stores.filter((s) => (!industry || groupOf(s) === industry) &&
      (!zone || s.zone_judgment === zone) &&
      (!query || [s.shop_name, s.address, s.industry, s.industry_detail].join(' ').toLocaleLowerCase().includes(query)));
    const fields = ['shop_name', 'industry', 'industry_detail', 'address', 'distance_to_street_m',
      'zone_judgment', 'review_good_summary', 'review_bad_summary', 'review_source', 'review_count',
      'review_source_url', 'retrieved_at', 'shop_id'];
    const quote = (value) => '"' + String(value || '').replace(/"/g, '""') + '"';
    const lines = [fields.map(quote).join(',')].concat(rows.map((s) => fields.map((f) => quote(s[f])).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'shopping-street-stores.csv'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('export-stores').addEventListener('click', exportVisibleStores);
  $('print-report').addEventListener('click', () => window.print());
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.go)));
  $('map-search').addEventListener('input', renderMapTab);
  $('map-zone').addEventListener('change', renderMapTab);
  init();
})();




