(function () {
  'use strict';

  const STREET_INDEX_PATH = 'data/streets.csv';
  const DISPLAY_COLUMNS = [
    'shop_name',
    'industry',
    'industry_detail',
    'address',
    'distance_to_street_m',
    'zone_judgment',
    'review_good_summary',
    'review_bad_summary',
    'review_source',
    'review_count',
    'retrieved_at',
    'notes',
  ];
  const EMPTY_TEXT = '未取得';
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

  const els = {
    street: document.getElementById('street-select'),
    industry: document.getElementById('industry-select'),
    status: document.getElementById('status'),
    table: document.getElementById('shop-table'),
  };

  let map;
  let markerLayer;
  let stores = [];
  let columns = [];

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

  function initMap() {
    map = L.map('map');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(map);
    markerLayer = L.layerGroup().addTo(map);
    map.setView([35.6, 139.65], 14);
  }

  function populateIndustries() {
    const industries = [...new Set(stores.map((s) => s.industry).filter(Boolean))].sort();
    els.industry.replaceChildren();
    els.industry.append(new Option('すべて', ''));
    industries.forEach((name) => els.industry.append(new Option(INDUSTRY_LABELS[name] || name, name)));
  }

  function isEmptyValue(col, value) {
    return value === '' || (col === 'review_source' && value === 'none');
  }

  function renderTable(rows) {
    // 全店で空の列は表示しない（口コミ等を転記すると自動で現れる）
    const cols = DISPLAY_COLUMNS.filter((c) => columns.includes(c) && stores.some((s) => !isEmptyValue(c, s[c])));
    const thead = els.table.tHead;
    const tbody = els.table.tBodies[0];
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
          td.textContent = c === 'industry' ? INDUSTRY_LABELS[value] || value : value;
        }
        tr.append(td);
      });
      tbody.append(tr);
    });
  }

  function renderMarkers(rows) {
    markerLayer.clearLayers();
    const points = [];
    rows.forEach((store) => {
      const lat = Number(store.lat);
      const lon = Number(store.lon);
      if (store.lat === '' || store.lon === '' || Number.isNaN(lat) || Number.isNaN(lon)) return;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = store.shop_name;
      const detail = document.createElement('div');
      detail.textContent = `${INDUSTRY_LABELS[store.industry] || store.industry} / 距離 ${store.distance_to_street_m || '-'}m / ${store.zone_judgment || '-'}`;
      popup.append(title, detail);
      L.marker([lat, lon]).bindPopup(popup).addTo(markerLayer);
      points.push([lat, lon]);
    });
    if (points.length > 0) {
      map.fitBounds(points, { padding: [24, 24], maxZoom: 16 });
    }
  }

  function applyFilter() {
    const industry = els.industry.value;
    const rows = industry ? stores.filter((s) => s.industry === industry) : stores;
    const withoutCoords = rows.filter((s) => s.lat === '' || s.lon === '').length;
    renderTable(rows);
    renderMarkers(rows);
    setStatus(`表示 ${rows.length} 件 / 全 ${stores.length} 件` +
      (withoutCoords ? `（座標なし ${withoutCoords} 件は地図に表示されません）` : ''));
  }

  async function loadStreet(street) {
    setStatus('読み込み中…');
    stores = await fetchCsv(street.dataset);
    columns = stores.length ? Object.keys(stores[0]) : [];
    populateIndustries();
    applyFilter();
  }

  async function init() {
    initMap();
    try {
      const streets = await fetchCsv(STREET_INDEX_PATH);
      if (streets.length === 0) throw new Error('商店街の索引（data/streets.csv）が空です');

      streets.forEach((s, idx) => els.street.append(new Option(s.street_name, idx)));
      els.street.addEventListener('change', () => loadStreet(streets[els.street.value]).catch(showError));
      els.industry.addEventListener('change', applyFilter);

      await loadStreet(streets[0]);
    } catch (err) {
      showError(err);
    }
  }

  function showError(err) {
    setStatus(err.message || String(err), true);
  }

  init();
})();
