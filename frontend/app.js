(() => {
  'use strict';

  /**
   * Yapılandırma:
   * - Aynı sunucuda (ör. Render backend) çalışırken '/api/predict' otomatik kullanılır.
   * - Sadece statik hostta (Netlify/Vercel/Cloudflare/GitHub Pages) kullanıyorsanız
   *   ve backend'e bağlanmak istemiyorsanız apiEndpoint değerini null yapabilirsiniz.
   */
  const CONFIG = {
    apiEndpoint: '/api/predict',
    apiTimeoutMs: 5000,
  };

  const $ = (id) => document.getElementById(id);
  const ROOT = document.documentElement;
  const fmt = (n, d = 1) => Number(n).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const r2 = (n) => Math.round(n * 100) / 100;

  const DAYS = { daily: 1, weekly: 7, monthly: 30 };
  const PERIOD_TXT = { daily: 'Önümüzdeki 24 saat', weekly: 'Önümüzdeki 7 gün', monthly: 'Önümüzdeki 30 gün' };
  const PREV_META = {
    daily: {
      legend: 'Son 3 Gün Referansı (kWh)',
      badge: '3 Günlük Baz',
      labels: ['Dün', '2 gün önce', '3 gün önce'],
    },
    weekly: {
      legend: 'Son 3 Hafta Referansı (kWh)',
      badge: '3 Haftalık Baz',
      labels: ['1. Hafta', '2. Hafta', '3. Hafta'],
    },
    monthly: {
      legend: 'Son 3 Ay Referansı (kWh)',
      badge: '3 Aylık Baz',
      labels: ['1. Ay', '2. Ay', '3. Ay'],
    },
  };
  const WD = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const TARIFF = { lowPrice: 2.59, highPrice: 3.89, lowLimitPerDay: 5000 / 365, co2: 0.442 };
  const HOURLY = [0.55, 0.45, 0.4, 0.38, 0.4, 0.55, 0.9, 1.35, 1.25, 0.95, 0.85, 0.85, 0.95, 0.9, 0.85, 0.9, 1.05, 1.4, 1.75, 1.85, 1.7, 1.45, 1.1, 0.8];

  const state = {
    horizon: 'weekly',
    chartType: 'bar',
    last: null,
    staticHostDetected: window.location.protocol === 'file:' || !CONFIG.apiEndpoint,
  };

  function updatePeriodLabels() {
    const meta = PREV_META[state.horizon] || PREV_META.weekly;
    $('prevLegend').textContent = meta.legend;
    $('bBaseLbl').textContent = meta.badge;
    $('prevLbl1').textContent = meta.labels[0];
    $('prevLbl2').textContent = meta.labels[1];
    $('prevLbl3').textContent = meta.labels[2];
  }

  function setRangeFill(r) {
    const p = ((r.value - r.min) / (r.max - r.min)) * 100;
    r.style.setProperty('--p', p + '%');
  }

  function bindPair(rangeId, numId) {
    const r = $(rangeId);
    const n = $(numId);
    r.addEventListener('input', () => {
      n.value = r.value;
      setRangeFill(r);
    });
    n.addEventListener('input', () => {
      const v = parseFloat(n.value);
      if (!Number.isNaN(v)) {
        r.value = Math.min(Math.max(v, r.min), r.max);
        setRangeFill(r);
      }
    });
  }

  bindPair('T1r', 'T1n');
  bindPair('Toutr', 'Toutn');

  function setTemp(id, v) {
    $(id + 'r').value = v;
    $(id + 'n').value = v;
    setRangeFill($(id + 'r'));
  }

  function setDefaults() {
    $('p1').value = 11.2;
    $('p2').value = 10.8;
    $('p3').value = 11.5;
    setTemp('T1', 21);
    setTemp('Tout', 14);
    $('budget').value = Math.round(32 * DAYS[state.horizon]);
  }

  function readPayload() {
    const num = (id) => parseFloat($(id).value);
    const p = {
      horizon: state.horizon,
      prev_1_kwh: num('p1'),
      prev_2_kwh: num('p2'),
      prev_3_kwh: num('p3'),
      T1: num('T1n'),
      T_out: num('Toutn'),
      start_weekday: parseInt($('wd').value, 10),
      budget_limit: num('budget'),
    };
    const bad = Object.entries(p).filter(([k, v]) => k !== 'horizon' && (typeof v !== 'number' || Number.isNaN(v)));
    if (bad.length) throw new Error('Lütfen tüm alanları geçerli sayılarla doldurun.');
    if (p.prev_1_kwh < 0 || p.prev_2_kwh < 0 || p.prev_3_kwh < 0 || p.budget_limit < 0) {
      throw new Error('Tüketim ve bütçe değerleri negatif olamaz.');
    }
    return p;
  }

  function localPredict(p) {
    const days = DAYS[p.horizon];
    const avgInputDay = (p.prev_1_kwh + p.prev_2_kwh + p.prev_3_kwh) / 3;
    const heat = Math.max(0, p.T1 - p.T_out - 4) * 0.42;
    const cool = Math.max(0, p.T_out - 27) * 0.55;
    const baseDayKwh = avgInputDay + heat + cool;

    const labels = [];
    const values = [];
    if (p.horizon === 'daily') {
      const sum = HOURLY.reduce((a, b) => a + b, 0);
      const weekendMult = p.start_weekday >= 5 ? 1.08 : 1.0;
      const d = baseDayKwh * weekendMult;
      for (let h = 0; h < HOURLY.length; h++) {
        labels.push(String(h).padStart(2, '0') + ':00');
        values.push(r2((HOURLY[h] / sum) * d));
      }
    } else if (p.horizon === 'weekly') {
      for (let i = 0; i < 7; i++) {
        const wd = (p.start_weekday + i) % 7;
        const dayMult = wd >= 5 ? 1.08 : 1.0;
        values.push(r2(baseDayKwh * dayMult));
        labels.push(WD[wd]);
      }
    } else {
      for (let i = 0; i < 30; i++) {
        const wd = (p.start_weekday + i) % 7;
        const dayMult = wd >= 5 ? 1.08 : 1.0;
        values.push(r2(baseDayKwh * dayMult));
        labels.push(String(i + 1));
      }
    }

    const total = values.reduce((a, b) => a + b, 0);
    const periodAvg = total / days;
    const baselinePeriodTotal = avgInputDay * days;
    const lowLimit = TARIFF.lowLimitPerDay * days;
    const low = Math.min(total, lowLimit);
    const high = Math.max(0, total - lowLimit);
    const bill = low * TARIFF.lowPrice + high * TARIFF.highPrice;
    const target = p.budget_limit <= lowLimit * TARIFF.lowPrice
      ? p.budget_limit / TARIFF.lowPrice
      : lowLimit + (p.budget_limit - lowLimit * TARIFF.lowPrice) / TARIFF.highPrice;
    const reduce = Math.max(0, total - target);
    const peakIdx = values.indexOf(Math.max(...values));

    return {
      total_kwh: r2(total),
      total_bill_tl: r2(bill),
      change_percent: r2(baselinePeriodTotal > 0 ? ((total - baselinePeriodTotal) / baselinePeriodTotal) * 100 : 0),
      daily_avg_kwh: r2(periodAvg),
      low_kwh: r2(low),
      high_kwh: r2(high),
      co2_kg: r2(total * TARIFF.co2),
      budget_limit: r2(p.budget_limit),
      budget_exceeded: bill > p.budget_limit,
      target_max_kwh: r2(target),
      kwh_to_reduce: r2(reduce),
      daily_kwh_to_reduce: r2(reduce / days),
      peak_label: labels[peakIdx],
      peak_value: values[peakIdx],
      unit_label: p.horizon === 'daily' ? 'kWh/saat' : 'kWh/gün',
      labels,
      values,
    };
  }

  function setStatus(mode) {
    const dot = $('apiDot');
    const pill = $('statusPill');
    if (mode === 'live') {
      dot.className = 'h-2.5 w-2.5 shrink-0 rounded-full transition-colors bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]';
      pill.title = 'Sistem Aktif (Sunucu)';
    } else if (mode === 'syncing') {
      dot.className = 'h-2.5 w-2.5 shrink-0 rounded-full transition-colors bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]';
      pill.title = 'Sunucuya Bağlanılıyor…';
    } else if (mode === 'local') {
      dot.className = 'h-2.5 w-2.5 shrink-0 rounded-full transition-colors bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]';
      pill.title = 'Hızlı Yerel Hesaplama Modu';
    } else {
      dot.className = 'h-2.5 w-2.5 shrink-0 rounded-full transition-colors bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.75)]';
      pill.title = 'Sunucu Bağlantısı Yok (Yerel Mod)';
    }
  }

  let activeCtrl = null;
  async function callApi(payload) {
    if (activeCtrl) activeCtrl.abort();
    const ctrl = new AbortController();
    activeCtrl = ctrl;
    const timer = setTimeout(() => ctrl.abort(), CONFIG.apiTimeoutMs);
    try {
      const res = await fetch(CONFIG.apiEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      if (res.status === 404 || res.status === 405) {
        state.staticHostDetected = true;
        return { data: null, status: 'static' };
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (!Array.isArray(data.values) || !Array.isArray(data.labels)) throw new Error('Geçersiz yanıt');
      return { data, status: 'live' };
    } catch (e) {
      if (e && e.name === 'AbortError') return { data: null, status: 'aborted' };
      return { data: null, status: 'offline' };
    } finally {
      clearTimeout(timer);
      if (activeCtrl === ctrl) activeCtrl = null;
    }
  }

  let reqId = 0;
  let apiDebounceTimer = null;

  async function syncApi(id, payload) {
    setStatus('syncing');
    const res = await callApi(payload);
    if (id !== reqId) return;

    if (res.status === 'live' && res.data) {
      setStatus('live');
      render(res.data, false);
    } else if (res.status === 'static') {
      setStatus('local');
    } else if (res.status === 'offline') {
      setStatus('offline');
    }
  }

  function predict(opts = {}) {
    const { forceApi = false, liveInput = false } = typeof opts === 'boolean' ? { forceApi: opts } : opts;
    let payload;
    try {
      payload = readPayload();
      $('formErr').classList.add('hidden');
    } catch (e) {
      if (!liveInput) {
        $('formErr').textContent = e.message;
        $('formErr').classList.remove('hidden');
      }
      return;
    }

    const id = ++reqId;
    updateBadges();

    // 1) Anında yerel hesaplamayı ekrana bas (0ms gecikme, yükleme/animasyon kilidi yok)
    const instantData = localPredict(payload);
    render(instantData, liveInput);

    // 2) Statik modda değilse arka planda API senkronizasyonu dene
    clearTimeout(apiDebounceTimer);
    if (!CONFIG.apiEndpoint || window.location.protocol === 'file:' || (state.staticHostDetected && !forceApi)) {
      setStatus('local');
      return;
    }

    if (liveInput) {
      apiDebounceTimer = setTimeout(() => syncApi(id, payload), 220);
    } else {
      syncApi(id, payload);
    }
  }

  function render(d, instantChart = false) {
    state.last = d;
    $('totalKwh').textContent = fmt(d.total_kwh);
    $('totalBill').textContent = fmt(d.total_bill_tl, 2);
    $('dailyAvg').textContent = fmt(d.daily_avg_kwh, 2);

    const up = d.change_percent >= 0;
    $('changeBadge').textContent = (up ? '▲ +' : '▼ ') + fmt(d.change_percent) + '%';
    $('changeBadge').className = 'sk rounded-full px-2 py-0.5 text-xs font-semibold ' + (up ? 'bg-warn/10 text-warn' : 'bg-good/15 text-good');
    $('compareNote').textContent = state.horizon === 'weekly'
      ? '7 günlük dönem bazına göre değişim'
      : state.horizon === 'monthly'
        ? '30 günlük dönem bazına göre değişim'
        : '24 saatlik dönem bazına göre değişim';

    $('unitLbl').textContent = d.unit_label;
    $('peakVal').textContent = fmt(d.peak_value, 2) + ' ' + d.unit_label;
    $('peakLbl').textContent = d.peak_label;

    const ratio = d.budget_limit > 0 ? d.total_bill_tl / d.budget_limit : 0;
    const clamped = Math.min(Math.max(ratio, 0), 1);
    const len = Math.PI * 85;
    $('gArc').setAttribute('stroke-dasharray', (len * clamped) + ' 999');
    const gColor = d.budget_exceeded ? '#E5484D' : 'rgb(var(--acc))';
    $('gArc').style.stroke = gColor;
    const ang = Math.PI * (1 - clamped);
    $('gDot').setAttribute('cx', 110 + 85 * Math.cos(ang));
    $('gDot').setAttribute('cy', 115 - 85 * Math.sin(ang));
    $('gDot').style.fill = gColor;
    $('gPct').textContent = '%' + Math.round(ratio * 100);
    $('budgetLimitOut').textContent = fmt(d.budget_limit, 0);
    $('budgetFlag').textContent = d.budget_exceeded ? 'Bütçe Aşıldı' : 'Bütçe İçinde';
    $('budgetFlag').className = 'sk rounded-md px-2 py-0.5 text-[11px] font-semibold ' + (d.budget_exceeded ? 'bg-warn text-white' : 'bg-good/15 text-good');
    $('targetMax').textContent = fmt(d.target_max_kwh);
    $('toReduce').textContent = fmt(d.kwh_to_reduce);
    $('dailyReduce').textContent = fmt(d.daily_kwh_to_reduce, 2);

    $('lowKwh').textContent = fmt(d.low_kwh);
    $('highKwh').textContent = fmt(d.high_kwh);
    const tierTotal = Math.max(d.low_kwh + d.high_kwh, 0.0001);
    $('lowBar').style.width = (d.low_kwh / tierTotal) * 100 + '%';
    $('highBar').style.width = (d.high_kwh / tierTotal) * 100 + '%';
    $('co2').textContent = fmt(d.co2_kg);
    $('co2km').textContent = fmt(d.co2_kg / 0.12, 0);

    const tIn = parseFloat($('T1n').value);
    const tOut = parseFloat($('Toutn').value);
    const tDiff = tIn - tOut;
    $('hvacStatus').textContent = tDiff > 4 ? `Isıtma (Δ ${fmt(tDiff)} °C)` : (tOut > 27 ? 'Soğutma Aktif' : 'Dengeli');
    $('trendStatus').textContent = d.change_percent >= 0 ? `%${fmt(d.change_percent)} artış` : `%${fmt(Math.abs(d.change_percent))} tasarruf`;
    $('unitCost').textContent = d.total_kwh > 0 ? `${fmt(d.total_bill_tl / d.total_kwh, 2)} ₺/kWh` : '—';

    drawChart(d, instantChart);
  }

  let chart = null;
  let renderedChartType = null;

  function getThemeColors() {
    const cs = getComputedStyle(ROOT);
    const inkT = cs.getPropertyValue('--ink').trim();
    const lineT = cs.getPropertyValue('--line').trim();
    const accT = cs.getPropertyValue('--acc').trim();
    const isDark = ROOT.classList.contains('dark');
    return {
      isDark,
      line: `rgb(${lineT} / 0.55)`,
      grid: `rgb(${inkT} / 0.08)`,
      mute: `rgb(${cs.getPropertyValue('--mute').trim()})`,
      ink: `rgb(${inkT})`,
      card: `rgb(${cs.getPropertyValue('--card').trim()})`,
      acc: `rgb(${accT})`,
      accSoft: `rgba(${accT.split(' ').join(',')},${isDark ? 0.18 : 0.10})`,
    };
  }

  function buildDataset(d, c) {
    const avg = d.values.reduce((a, b) => a + b, 0) / d.values.length;
    const isBar = state.chartType === 'bar';
    if (isBar) {
      const thick = d.values.length > 20 ? 6 : 10;
      return {
        type: 'bar',
        label: d.unit_label,
        data: d.values,
        backgroundColor: d.values.map((v) => (v > avg ? c.acc : c.line)),
        borderRadius: 3,
        barThickness: thick,
        maxBarThickness: thick,
      };
    }
    return {
      type: 'line',
      label: d.unit_label,
      data: d.values,
      borderColor: c.acc,
      borderWidth: 2,
      tension: 0.4,
      fill: true,
      backgroundColor: c.accSoft,
      pointRadius: d.values.map((v) => (v === d.peak_value ? 4 : 0)),
      pointBackgroundColor: c.acc,
      pointBorderColor: c.card,
      pointBorderWidth: 2,
    };
  }

  function drawChart(d, instant = false) {
    if (typeof Chart === 'undefined') return;
    const c = getThemeColors();
    const ds = buildDataset(d, c);

    // Grafik türü değişmediyse mevcut örneği güncelleyerek yeniden oluşturma maliyetini sıfırla
    if (chart && renderedChartType === state.chartType) {
      chart.data.labels = d.labels;
      Object.assign(chart.data.datasets[0], ds);
      chart.options.plugins.tooltip.backgroundColor = c.isDark ? 'rgba(10,12,38,0.92)' : 'rgba(30,29,78,0.92)';
      chart.options.plugins.tooltip.borderColor = c.isDark ? 'rgba(255,255,255,0.14)' : 'transparent';
      chart.options.plugins.tooltip.borderWidth = c.isDark ? 1 : 0;
      chart.options.plugins.tooltip.callbacks.label = (ctx) => fmt(ctx.parsed.y, 2) + ' ' + d.unit_label;
      chart.options.scales.x.ticks.color = c.mute;
      chart.options.scales.y.grid.color = c.grid;
      chart.options.scales.y.ticks.color = c.mute;
      chart.update(instant ? 'none' : undefined);
      return;
    }

    if (chart) chart.destroy();
    renderedChartType = state.chartType;
    chart = new Chart($('chart'), {
      data: { labels: d.labels, datasets: [ds] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 180 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: c.isDark ? 'rgba(10,12,38,0.92)' : 'rgba(30,29,78,0.92)',
            titleColor: '#FFFFFF',
            bodyColor: '#E1E3FF',
            borderColor: c.isDark ? 'rgba(255,255,255,0.14)' : 'transparent',
            borderWidth: c.isDark ? 1 : 0,
            padding: 10,
            cornerRadius: 10,
            displayColors: false,
            titleFont: { family: 'Outfit', weight: '600' },
            bodyFont: { family: 'Outfit' },
            callbacks: { label: (ctx) => fmt(ctx.parsed.y, 2) + ' ' + d.unit_label },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: { color: c.mute, font: { family: 'Outfit', size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 12 },
          },
          y: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: c.grid },
            ticks: { color: c.mute, font: { family: 'Outfit', size: 11 }, maxTicksLimit: 5 },
          },
        },
      },
    });
  }

  // Skeleton bars (hazırda tutulur)
  (() => {
    const s = $('chartSkel');
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 28; i++) {
      const b = document.createElement('div');
      b.className = 'sk w-1.5 rounded';
      b.style.height = 25 + 55 * Math.abs(Math.sin(i * 0.7)) + '%';
      frag.appendChild(b);
    }
    s.appendChild(frag);
  })();

  function setActive(sel, attr, val) {
    document.querySelectorAll(sel).forEach((b) => {
      const on = b.dataset[attr] === val;
      b.setAttribute('aria-checked', on);
      b.classList.toggle('bg-ink', on);
      b.classList.toggle('text-onink', on);
      b.classList.toggle('text-ink/70', !on);
    });
  }

  document.querySelectorAll('.hz').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.h === state.horizon) return;
    const prevDays = DAYS[state.horizon];
    state.horizon = b.dataset.h;
    const bv = parseFloat($('budget').value);
    if (!Number.isNaN(bv)) $('budget').value = Math.round((bv / prevDays) * DAYS[state.horizon]);
    setActive('.hz', 'h', state.horizon);
    updatePeriodLabels();
    updateBadges();
    $('periodLbl').textContent = PERIOD_TXT[state.horizon];
    predict(false);
  }));

  document.querySelectorAll('.ct').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.ct === state.chartType) return;
    state.chartType = b.dataset.ct;
    setActive('.ct', 'ct', state.chartType);
    if (state.last) drawChart(state.last);
  }));

  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    predict({ forceApi: true, liveInput: false });
  });

  function applyTheme(dark, persist) {
    ROOT.classList.toggle('dark', dark);
    const btn = $('themeBtn');
    btn.setAttribute('aria-pressed', String(dark));
    btn.setAttribute('aria-label', dark ? 'Açık temaya geç' : 'Koyu temaya geç');
    btn.title = dark ? 'Açık tema' : 'Koyu tema';
    $('sunIc').classList.toggle('hidden', !dark);
    $('moonIc').classList.toggle('hidden', dark);
    document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#070816' : '#F0F1FF');
    if (persist) {
      try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (e) {}
    }
    if (state.last) drawChart(state.last);
  }

  $('themeBtn').addEventListener('click', () => applyTheme(!ROOT.classList.contains('dark'), true));
  applyTheme(ROOT.classList.contains('dark'), false);

  function updateBadges() {
    const n = (id) => parseFloat($(id).value);
    const t1 = n('T1n');
    const tout = n('Toutn');
    const prevs = ['p1', 'p2', 'p3'].map(n).filter((v) => !Number.isNaN(v));
    $('bT1').textContent = Number.isNaN(t1) ? '—' : `${fmt(t1)} °C`;
    $('bTout').textContent = Number.isNaN(tout) ? '—' : `${fmt(tout)} °C`;
    $('bBase').textContent = prevs.length === 3 ? `${fmt(prevs.reduce((a, b) => a + b, 0) / 3, 2)} kWh` : '—';
  }

  $('form').addEventListener('input', () => {
    updateBadges();
    predict({ liveInput: true });
  });
  $('form').addEventListener('change', () => {
    predict({ liveInput: false });
  });

  document.querySelectorAll('.hbadge').forEach((b) => b.addEventListener('click', () => {
    const field = $(b.dataset.field);
    const input = $(b.dataset.target);
    field.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
    if (input.select) input.select();
    field.classList.remove('flash');
    void field.offsetWidth;
    field.classList.add('flash');
    clearTimeout(field._flashT);
    field._flashT = setTimeout(() => field.classList.remove('flash'), 1500);
  }));

  // Gauge ticks
  (() => {
    const g = $('gTicks');
    const frag = document.createDocumentFragment();
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI * (1 - i / 20);
      const r1 = 97;
      const r2o = i % 5 === 0 ? 105 : 101;
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('x1', 110 + r1 * Math.cos(a));
      l.setAttribute('y1', 115 - r1 * Math.sin(a));
      l.setAttribute('x2', 110 + r2o * Math.cos(a));
      l.setAttribute('y2', 115 - r2o * Math.sin(a));
      l.style.stroke = i % 5 === 0 ? 'rgb(var(--ink))' : 'rgb(var(--line))';
      l.setAttribute('stroke-width', i % 5 === 0 ? 1.6 : 1);
      l.setAttribute('stroke-linecap', 'round');
      frag.appendChild(l);
    }
    g.appendChild(frag);
  })();

  // İlk açılışta verileri ve grafiği anında hazırla
  $('todayLbl').textContent = new Date().toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'long' });
  $('periodLbl').textContent = PERIOD_TXT[state.horizon];
  const todayWd = (new Date().getDay() + 6) % 7;
  $('wd').value = String(todayWd);
  setActive('.hz', 'h', state.horizon);
  setActive('.ct', 'ct', state.chartType);
  updatePeriodLabels();
  setDefaults();
  updateBadges();
  predict(false);
})();
