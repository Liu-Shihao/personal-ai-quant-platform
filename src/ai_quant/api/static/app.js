const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const cny = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  maximumFractionDigits: 2,
});

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const pct = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const shortDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
});

const fullDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const marketCards = [
  { symbol: "SH000001", label: "上证指数", name: "上证指数", exchange: "SSE", value: "--", change: 0 },
  { symbol: "SZ399001", label: "深证成指", name: "深证成指", exchange: "SZSE", value: "--", change: 0 },
  { symbol: "SZ399006", label: "创业板指", name: "创业板指", exchange: "SZSE", value: "--", change: 0 },
  { label: "军工热度", value: "87.6", change: 3.48 },
  { label: "量化命中率", value: "61.8%", change: 0.93 },
];

const movingAveragePeriods = [5, 10, 20, 60];
const movingAverageColors = ["#f0b90b", "#4ea1ff", "#ff9f43", "#b37feb"];

const appState = {
  selectedSymbol: "600118",
  activeTab: "positions",
  activeNav: "watchlist",
  activePeriod: "time",
  searchResults: [],
  searchActiveIndex: -1,
  hoverIndex: null,
  chartPoints: [],
  chartZoomWindow: {
    time: 18,
    day: 90,
    week: 52,
    month: 24,
  },
  realBars: new Map(),
};

const zoomConfig = {
  time: { min: 8, max: 18, step: 2, default: 18, label: "点" },
  day: { min: 20, max: 180, step: 20, default: 90, label: "条" },
  week: { min: 12, max: 104, step: 8, default: 52, label: "条" },
  month: { min: 6, max: 60, step: 6, default: 24, label: "条" },
};

function formatPct(value) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${pct.format(value)}%`;
}

function trendClass(value) {
  return value >= 0 ? "positive" : "negative";
}

function signalClass(signal) {
  return signal.toLowerCase();
}

function money(stock, value) {
  return stock.exchange === "SSE" || stock.exchange === "SZSE" ? cny.format(value) : usd.format(value);
}

function createIndexStock(symbol, name, exchange) {
  return {
    symbol,
    name,
    exchange,
    price: 0,
    changePct: 0,
    turnover: 0,
    strategy: "指数观察",
    signal: "WATCH",
    marketCap: "--",
    thesis: `${name} 指数主图。`,
    candles: [],
    signals: [{ title: "指数跟踪", signal: "WATCH", body: `用于观察 ${name} 的趋势与量价结构。` }],
  };
}

const data = {
  stocks: [
    createIndexStock("SH000001", "上证指数", "SSE"),
    createIndexStock("SZ399001", "深证成指", "SZSE"),
    createIndexStock("SZ399006", "创业板指", "SZSE"),
  ],
  watchlist: [],
  positions: [],
  orders: [
    { time: "09:35", symbol: "600118", side: "BUY", qty: 300, status: "Filled" },
    { time: "10:08", symbol: "NVDA", side: "SELL", qty: 20, status: "Partial" },
    { time: "10:42", symbol: "AAPL", side: "BUY", qty: 50, status: "Queued" },
  ],
  strategies: [],
  news: [
    { title: "中国卫星近期成交活跃，军工链热度回升", body: "更适合做观察池核心标的，而不是在首页塞过多二级模块。" },
    { title: "量化平台首页设计应优先服务交易决策", body: "打开第一屏先看到图和报价，再做持仓、委托、策略切换，认知负担更低。" },
  ],
  assistant: {
    summary: "正常的量化交易平台首页，核心不是堆功能，而是让用户第一眼就看到主图、标的状态和下一步动作。",
    bullets: [
      "主 K 线必须在第一屏中间位置。",
      "自选股和交易面板应与主图同屏。",
      "持仓、委托、策略、资讯应通过 tab 切换，不应全部展开。",
    ],
    risk: "当前设计已收敛成终端式工作台结构，后续再逐步补更多专业功能，而不是继续往首页堆卡片。",
  },
};

function currentStock() {
  return data.stocks.find((item) => item.symbol === appState.selectedSymbol) ?? data.stocks[0];
}

function ensureStockEntry(symbol, fallback = {}) {
  const existing = data.stocks.find((item) => item.symbol === symbol);
  if (existing) {
    return existing;
  }

  const created = {
    symbol,
    name: fallback.name ?? symbol,
    exchange: fallback.exchange ?? "SSE",
    price: 0,
    changePct: 0,
    turnover: 0,
    strategy: fallback.strategy ?? "指数观察",
    signal: "WATCH",
    marketCap: "--",
    thesis: `${fallback.name ?? symbol} 图表观察。`,
    candles: fallback.candles ?? [],
    signals: [{ title: "图表观察", signal: "WATCH", body: `跟踪 ${fallback.name ?? symbol} 的走势变化。` }],
  };
  data.stocks.unshift(created);
  return created;
}

function applyWorkspacePayload(payload) {
  data.watchlist = payload.watchlist ?? [];
  data.positions = (payload.positions ?? []).map((item) => ({
    ...item,
    quantity: Number(item.quantity),
    cost: Number(item.cost),
  }));
  data.strategies = payload.strategies ?? [];

  data.watchlist.forEach((item) => {
    const stock = ensureStockEntry(item.symbol, {
      name: item.name,
      exchange: item.exchange,
      strategy: item.strategy,
      candles: [],
    });
    stock.name = item.name;
    stock.exchange = item.exchange;
    stock.strategy = item.strategy;
  });

  data.positions.forEach((item) => {
    const stock = ensureStockEntry(item.symbol, {
      name: item.name,
      exchange: item.exchange,
      strategy: "持仓股",
      candles: [],
    });
    stock.name = item.name;
    stock.exchange = item.exchange;
  });

  if (!data.watchlist.some((item) => item.symbol === appState.selectedSymbol) && data.watchlist.length > 0) {
    appState.selectedSymbol = data.watchlist[0].symbol;
  }
}

function parseChartDate(value) {
  return new Date(value.length <= 10 ? `${value}T00:00:00` : value);
}

function formatAxisDate(value, mode) {
  const date = parseChartDate(value);
  if (mode === "month") {
    return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, "0")}`;
  }
  if (mode === "week") {
    return shortDateFormatter.format(date);
  }
  return shortDateFormatter.format(date);
}

function formatFullDate(value) {
  return fullDateFormatter.format(parseChartDate(value));
}

function mondayOf(date) {
  const copy = new Date(date);
  const day = copy.getDay() || 7;
  copy.setDate(copy.getDate() - day + 1);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function aggregateCandles(candles, period) {
  const groups = new Map();

  candles.forEach((candle) => {
    const date = parseChartDate(candle.date);
    const groupKey =
      period === "week"
        ? mondayOf(date).toISOString().slice(0, 10)
        : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        date: candle.date,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      });
      return;
    }

    const current = groups.get(groupKey);
    current.high = Math.max(current.high, candle.high);
    current.low = Math.min(current.low, candle.low);
    current.close = candle.close;
    current.date = candle.date;
    current.volume += candle.volume;
  });

  return Array.from(groups.values());
}

function buildIntradaySeries(candles) {
  const latest = candles[candles.length - 1];
  const previous = candles[candles.length - 2] ?? latest;
  const times = [
    "09:30", "09:45", "10:00", "10:15", "10:30", "10:45", "11:00", "11:15", "11:30",
    "13:00", "13:15", "13:30", "13:45", "14:00", "14:15", "14:30", "14:45", "15:00",
  ];
  const span = Math.max(latest.high - latest.low, Math.abs(latest.close - latest.open), 0.6);
  const floor = latest.low;
  const ceil = latest.high;

  const points = times.map((time, index) => {
    const progress = index / Math.max(times.length - 1, 1);
    const drift = latest.open + (latest.close - latest.open) * progress;
    const wave = (Math.sin(index / 1.7) * 0.22 + Math.cos(index / 2.3) * 0.14) * span;
    let price = drift + wave;

    if (index === 0) {
      price = latest.open;
    } else if (index === times.length - 1) {
      price = latest.close;
    } else {
      price = Math.max(floor, Math.min(ceil, price));
    }

    return {
      date: latest.date,
      time,
      price: Number(price.toFixed(2)),
    };
  });

  let total = 0;
  return points.map((point, index) => {
    total += point.price;
    const volumeWeight = 0.7 + Math.sin((index / Math.max(points.length - 1, 1)) * Math.PI) * 0.9;
    return {
      ...point,
      avgPrice: Number((total / (index + 1)).toFixed(2)),
      volume: Math.round((latest.volume / points.length) * volumeWeight),
      previousClose: previous.close,
    };
  });
}

function activeCandlesFor(stock) {
  const source = appState.realBars.get(stock.symbol) ?? stock.candles;
  if (!Array.isArray(source) || source.length === 0) {
    return [];
  }
  if (appState.activePeriod === "week") {
    return aggregateCandles(source, "week");
  }
  if (appState.activePeriod === "month") {
    return aggregateCandles(source, "month");
  }
  return source;
}

function visibleWindowSize(period, total) {
  const config = zoomConfig[period];
  const requested = appState.chartZoomWindow[period] ?? config.default;
  if (total <= config.min) {
    return total;
  }
  return Math.max(config.min, Math.min(total, requested));
}

function visibleChartItems(items, period) {
  return items.slice(-visibleWindowSize(period, items.length));
}

function chartModelFor(stock) {
  const candles = activeCandlesFor(stock);
  if (!candles.length) {
    return null;
  }
  if (appState.activePeriod === "time") {
    const points = visibleChartItems(buildIntradaySeries(candles), "time");
    return {
      mode: "time",
      items: points,
      latest: points[points.length - 1],
      previousClose: points[0]?.previousClose ?? points[points.length - 1]?.price ?? 0,
    };
  }

  const visibleCount = visibleWindowSize(appState.activePeriod, candles.length);
  const trimmed = candles.slice(-visibleCount);
  const movingAverages = movingAveragePeriods.map((period) => ({
    period,
    values: movingAverage(candles, period).slice(-visibleCount),
  }));

  return {
    mode: "candle",
    items: trimmed,
    movingAverages,
    latest: trimmed[trimmed.length - 1],
    previousClose: trimmed[trimmed.length - 2]?.close ?? trimmed[trimmed.length - 1]?.open ?? 0,
  };
}

function linePath(values, width, height, padding, min, max) {
  const range = max - min || 1;
  return values
    .map((value, index) => {
      const x = padding + (index * (width - padding * 2)) / Math.max(values.length - 1, 1);
      const y = height - padding - ((value - min) / range) * (height - padding * 2);
      return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
}

function coordinatePath(values, xFor, yFor) {
  return values
    .map((value, index) => `${index === 0 ? "M" : "L"} ${xFor(index).toFixed(2)} ${yFor(value).toFixed(2)}`)
    .join(" ");
}

function movingAverage(candles, period) {
  return candles.map((item, index) => {
    const slice = candles.slice(Math.max(0, index - period + 1), index + 1);
    const sum = slice.reduce((total, candle) => total + candle.close, 0);
    return sum / slice.length;
  });
}

function renderMarketStrip() {
  document.getElementById("market-strip").innerHTML = marketCards
    .map(
      (item) => `
        <article class="${item.symbol === appState.selectedSymbol ? "active" : ""} ${item.symbol ? "market-card" : ""}" ${item.symbol ? `data-symbol="${item.symbol}"` : ""}>
          <div class="eyebrow">${item.label}</div>
          <strong>${item.value}</strong>
          <div class="${trendClass(item.change)}">${formatPct(item.change)}</div>
        </article>
      `,
    )
    .join("");
}

function renderSidebarNav() {
  document.querySelectorAll(".sidebar-menu-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.nav === appState.activeNav);
  });
}

function renderSidePanel() {
  const eyebrowByNav = {
    watchlist: "Watchlist",
    positions: "Positions",
    strategies: "Strategies",
    indices: "Indices",
  };
  const titleByNav = {
    watchlist: "自选股",
    positions: "持仓股",
    strategies: "策略",
    indices: "指数监控",
  };

  document.getElementById("side-panel-eyebrow").textContent = eyebrowByNav[appState.activeNav];
  document.getElementById("side-panel-title").textContent = titleByNav[appState.activeNav];

  let html = "";
  if (appState.activeNav === "watchlist") {
    html = data.watchlist
      .map((item) => {
        const stock = ensureStockEntry(item.symbol, item);
        return `
          <article class="watch-item with-action ${stock.symbol === appState.selectedSymbol ? "active" : ""}" data-symbol="${stock.symbol}">
            <button class="watch-item-main" data-symbol="${stock.symbol}" type="button">
              <div>
                <div class="watch-name">${stock.name} · ${stock.symbol}</div>
                <div class="watch-sub">${stock.strategy || "自选观察"}</div>
              </div>
              <div class="watch-right">
                <strong>${money(stock, stock.price)}</strong>
                <div class="${trendClass(stock.changePct)}">${formatPct(stock.changePct)}</div>
              </div>
            </button>
            <button class="watch-delete" data-delete-symbol="${stock.symbol}" type="button" aria-label="删除自选股">×</button>
          </article>
        `;
      })
      .join("");
  } else if (appState.activeNav === "positions") {
    html = data.positions
      .map((item) => {
        const stock = ensureStockEntry(item.symbol, item);
        const pnl = (stock.price - item.cost) * item.quantity;
        return `
          <button class="watch-item ${stock.symbol === appState.selectedSymbol ? "active" : ""}" data-symbol="${stock.symbol}" type="button">
            <div>
              <div class="watch-name">${item.name} · ${stock.symbol}</div>
              <div class="watch-sub">持仓 ${item.quantity} 股 · 成本 ${money(stock, item.cost)}</div>
            </div>
            <div class="watch-right">
              <strong>${money(stock, stock.price)}</strong>
              <div class="${trendClass(pnl)}">${money(stock, pnl)}</div>
            </div>
          </button>
        `;
      })
      .join("");
  } else if (appState.activeNav === "strategies") {
    html = data.strategies
      .map(
        (item) => `
          <article class="strategy-card">
            <div class="panel-header">
              <strong>${item.name}</strong>
              <span class="signal-chip ${signalClass(item.signal)}">${item.signal}</span>
            </div>
            <p>${item.body}</p>
          </article>
        `,
      )
      .join("");
  } else {
    html = marketCards
      .filter((item) => item.symbol)
      .map(
        (item) => `
          <button class="watch-item ${item.symbol === appState.selectedSymbol ? "active" : ""}" data-symbol="${item.symbol}" type="button">
            <div>
              <div class="watch-name">${item.label}</div>
              <div class="watch-sub">${item.symbol}</div>
            </div>
            <div class="watch-right">
              <strong>${item.value}</strong>
              <div class="${trendClass(item.change)}">${formatPct(item.change)}</div>
            </div>
          </button>
        `,
      )
      .join("");
  }

  document.getElementById("watchlist").innerHTML = html || '<div class="watch-meta">暂无数据</div>';
}

function renderHeader() {
  const stock = currentStock();
  document.getElementById("selected-symbol-name").textContent = `${stock.name} · ${stock.symbol}`;
  document.getElementById("selected-exchange").textContent = stock.exchange;
  document.getElementById("selected-price").textContent = money(stock, stock.price);
  document.getElementById("selected-change").textContent = formatPct(stock.changePct);
  document.getElementById("selected-change").className = `headline-change ${trendClass(stock.changePct)}`;
}

function renderPositions() {
  document.getElementById("positions-body").innerHTML = data.positions
    .map((item) => {
      const related = data.stocks.find((stock) => stock.symbol === item.symbol) ?? currentStock();
      const pnl = (related.price - item.cost) * item.quantity;
      return `
        <tr>
          <td>${item.symbol}</td>
          <td>${item.quantity}</td>
          <td>${money(related, item.cost)}</td>
          <td>${money(related, related.price)}</td>
          <td class="${trendClass(pnl)}">${money(related, pnl)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderOrders() {
  document.getElementById("orders-body").innerHTML = data.orders
    .map(
      (item) => `
        <tr>
          <td>${item.time}</td>
          <td>${item.symbol}</td>
          <td class="${item.side === "BUY" ? "positive" : "negative"}">${item.side}</td>
          <td>${item.qty}</td>
          <td>${item.status}</td>
        </tr>
      `,
    )
    .join("");
}

function renderStrategies() {
  document.getElementById("strategy-list").innerHTML = data.strategies
    .map(
      (item) => `
        <article class="strategy-card">
          <div class="panel-header">
            <strong>${item.name}</strong>
            <span class="signal-chip ${signalClass(item.signal)}">${item.signal}</span>
          </div>
          <p>${item.body}</p>
        </article>
      `,
    )
    .join("");
}

function renderNews() {
  document.getElementById("news-list").innerHTML = data.news
    .map(
      (item) => `
        <article class="news-card">
          <strong>${item.title}</strong>
          <p>${item.body}</p>
        </article>
      `,
    )
    .join("");

  document.getElementById("assistant-summary").textContent = data.assistant.summary;
  document.getElementById("assistant-list").innerHTML = data.assistant.bullets
    .map((item) => `<li>${item}</li>`)
    .join("");
  document.getElementById("risk-box").textContent = data.assistant.risk;
}

function renderTabs() {
  document.querySelectorAll(".tab-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === appState.activeTab);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${appState.activeTab}`);
  });
}

function renderPeriodTabs() {
  document.querySelectorAll(".period-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.period === appState.activePeriod);
  });
}

function renderZoomIndicator() {
  const indicator = document.getElementById("chart-zoom-indicator");
  const config = zoomConfig[appState.activePeriod];
  const count = appState.chartPoints.length || appState.chartZoomWindow[appState.activePeriod];
  indicator.textContent = `显示 ${count} ${config.label}`;
}

function updateChartZoom(action) {
  const period = appState.activePeriod;
  const config = zoomConfig[period];
  const current = appState.chartZoomWindow[period];
  if (action === "reset") {
    appState.chartZoomWindow[period] = config.default;
  } else if (action === "in") {
    appState.chartZoomWindow[period] = Math.max(config.min, current - config.step);
  } else if (action === "out") {
    appState.chartZoomWindow[period] = Math.min(config.max, current + config.step);
  }
  appState.hoverIndex = null;
  render();
}

function renderChart() {
  const stock = currentStock();
  const model = chartModelFor(stock);
  const emptyState = document.getElementById("chart-empty-state");
  const tooltip = document.getElementById("chart-tooltip");
  if (!model || model.items.length === 0) {
    appState.chartPoints = [];
    document.getElementById("candles-chart").innerHTML = "";
    document.getElementById("volume-chart").innerHTML = "";
    document.getElementById("chart-metrics").innerHTML = '<article class="metric-box"><div class="eyebrow">K线</div><strong>暂无真实数据</strong></article>';
    document.getElementById("chart-zoom-indicator").textContent = "暂无数据";
    emptyState.hidden = false;
    tooltip.hidden = true;
    return;
  }

  emptyState.hidden = true;
  const items = model.items;
  appState.chartPoints = items;
  renderZoomIndicator();

  const width = 960;
  const height = 420;
  const volumeHeight = 120;
  const padding = { top: 22, right: 72, bottom: 34, left: 20 };
  const volumePadding = { top: 10, right: 72, bottom: 18, left: 20 };
  const prices =
    model.mode === "time"
      ? items.flatMap((item) => [item.price, item.avgPrice])
      : items.flatMap((item) => [item.high, item.low]);
  const min = Math.min(...prices) * 0.992;
  const max = Math.max(...prices) * 1.008;
  const range = max - min || 1;
  const chartWidth = width - padding.left - padding.right;
  const volumeWidth = width - volumePadding.left - volumePadding.right;
  const slots = Math.max(items.length - 1, 1);
  const xFor = (index) => padding.left + (chartWidth * index) / slots;
  const xForVolume = (index) => volumePadding.left + (volumeWidth * index) / slots;
  const yFor = (value) => height - padding.bottom - ((value - min) / range) * (height - padding.top - padding.bottom);
  const hoverIndex =
    appState.hoverIndex == null ? null : Math.max(0, Math.min(items.length - 1, appState.hoverIndex));
  const hovered = hoverIndex == null ? null : items[hoverIndex];

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((step) => {
      const y = padding.top + step * (height - padding.top - padding.bottom);
      const price = max - step * range;
      return `
        <line x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}" stroke="rgba(255,255,255,0.08)" stroke-width="1" />
        <text x="${width - padding.right + 10}" y="${y + 4}" fill="rgba(255,255,255,0.72)" font-size="11">${price.toFixed(2)}</text>
      `;
    })
    .join("");

  const axisLabels = Array.from({ length: Math.min(6, items.length) }, (_, labelIndex) => {
    const index = Math.round((labelIndex * (items.length - 1)) / Math.max(Math.min(6, items.length) - 1, 1));
    const item = items[index];
    const label = model.mode === "time" ? item.time : formatAxisDate(item.date, appState.activePeriod);
    return `<text x="${xFor(index)}" y="${height - 10}" text-anchor="middle" fill="rgba(255,255,255,0.56)" font-size="11">${label}</text>`;
  }).join("");

  let priceLayer = "";
  let volumeColorFor = () => "rgba(246,70,93,0.72)";

  if (model.mode === "time") {
    const lineValues = items.map((item) => item.price);
    const avgValues = items.map((item) => item.avgPrice);
    const areaPath = `${coordinatePath(lineValues, xFor, yFor)} L ${xFor(items.length - 1)} ${height - padding.bottom} L ${xFor(0)} ${height - padding.bottom} Z`;
    priceLayer = `
      <path d="${areaPath}" fill="rgba(246,70,93,0.14)" />
      <path d="${coordinatePath(lineValues, xFor, yFor)}" fill="none" stroke="#f6465d" stroke-width="2.6" />
      <path d="${coordinatePath(avgValues, xFor, yFor)}" fill="none" stroke="#f0b90b" stroke-width="1.8" stroke-dasharray="6 4" />
    `;
    volumeColorFor = (item, index) => {
      const previous = items[index - 1]?.price ?? item.previousClose;
      return item.price >= previous ? "rgba(246,70,93,0.72)" : "rgba(14,203,129,0.72)";
    };
  } else {
    const candleWidth = Math.max((chartWidth / Math.max(items.length, 1)) * 0.58, 3);
    priceLayer = items
      .map((item, index) => {
        const x = xFor(index);
        const rise = item.close >= item.open;
        const color = rise ? "#f6465d" : "#0ecb81";
        const top = yFor(Math.max(item.open, item.close));
        const bottom = yFor(Math.min(item.open, item.close));
        const bodyHeight = Math.max(3, bottom - top);
        return `
          <g>
            <line x1="${x}" y1="${yFor(item.high)}" x2="${x}" y2="${yFor(item.low)}" stroke="${color}" stroke-width="1.3" />
            <rect x="${x - candleWidth / 2}" y="${top}" width="${candleWidth}" height="${bodyHeight}" rx="1.5" fill="${color}" />
          </g>
        `;
      })
      .join("");

    priceLayer += model.movingAverages
      .map(
        (series, index) => `
          <path
            d="${coordinatePath(series.values, xFor, yFor)}"
            fill="none"
            stroke="${movingAverageColors[index]}"
            stroke-width="${index < 2 ? 2 : 1.6}"
          />
        `,
      )
      .join("");
    volumeColorFor = (item) => (item.close >= item.open ? "rgba(246,70,93,0.72)" : "rgba(14,203,129,0.72)");
  }

  const crosshair = hovered
    ? `
      <line x1="${xFor(hoverIndex)}" y1="${padding.top}" x2="${xFor(hoverIndex)}" y2="${height - padding.bottom}" stroke="rgba(255,255,255,0.24)" stroke-width="1" stroke-dasharray="5 5" />
      <line x1="${padding.left}" y1="${yFor(model.mode === "time" ? hovered.price : hovered.close)}" x2="${width - padding.right}" y2="${yFor(model.mode === "time" ? hovered.price : hovered.close)}" stroke="rgba(255,255,255,0.2)" stroke-width="1" stroke-dasharray="5 5" />
    `
    : "";

  document.getElementById("candles-chart").innerHTML = `
    ${gridLines}
    ${priceLayer}
    ${crosshair}
    ${axisLabels}
  `;

  const maxVolume = Math.max(...items.map((item) => item.volume), 1);
  const volumeBars = items
    .map((item, index) => {
      const barWidth = Math.max((volumeWidth / Math.max(items.length, 1)) * 0.58, 3);
      const x = xForVolume(index) - barWidth / 2;
      const barHeight = (item.volume / maxVolume) * (volumeHeight - volumePadding.top - volumePadding.bottom);
      return `
        <rect
          x="${x}"
          y="${volumeHeight - volumePadding.bottom - barHeight}"
          width="${barWidth}"
          height="${barHeight}"
          rx="1.5"
          fill="${volumeColorFor(item, index)}"
        />
      `;
    })
    .join("");

  const volumeCrosshair = hovered
    ? `<line x1="${xForVolume(hoverIndex)}" y1="${volumePadding.top}" x2="${xForVolume(hoverIndex)}" y2="${volumeHeight - volumePadding.bottom}" stroke="rgba(255,255,255,0.18)" stroke-width="1" stroke-dasharray="5 5" />`
    : "";

  document.getElementById("volume-chart").innerHTML = `
    ${volumeBars}
    ${volumeCrosshair}
  `;

  const latest = model.latest;
  const previousClose = model.previousClose || latest.close || latest.price;
  const high = model.mode === "time" ? Math.max(...items.map((item) => item.price)) : latest.high;
  const low = model.mode === "time" ? Math.min(...items.map((item) => item.price)) : latest.low;
  const open = model.mode === "time" ? items[0].price : latest.open;
  const close = model.mode === "time" ? latest.price : latest.close;
  const changePct = previousClose ? ((close / previousClose) - 1) * 100 : 0;
  const metricRows = [
    ["开盘", money(stock, open)],
    ["最高 / 最低", `${money(stock, high)} / ${money(stock, low)}`],
    ["涨跌幅", formatPct(changePct)],
    ["成交量", compact.format(latest.volume)],
  ];
  if (model.mode === "candle") {
    model.movingAverages.forEach((series, index) => {
      const value = series.values[series.values.length - 1];
      metricRows.push([`MA${series.period}`, value ? money(stock, value) : "--", movingAverageColors[index]]);
    });
  }
  document.getElementById("chart-metrics").innerHTML = metricRows
    .map(
      ([label, value, color], index) => `
        <article class="metric-box">
          <div class="eyebrow">${label}</div>
          <strong class="${index === 2 ? trendClass(changePct) : ""}" ${color ? `style="color:${color}"` : ""}>${value}</strong>
        </article>
      `,
    )
    .join("");

  if (!hovered) {
    tooltip.hidden = true;
    return;
  }

  const chartFrame = tooltip.parentElement;
  const frameWidth = chartFrame.clientWidth;
  const frameHeight = chartFrame.clientHeight;
  const innerWidth = frameWidth - 24;
  const innerHeight = frameHeight - 24;
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const cursorX = 12 + (((xFor(hoverIndex) - padding.left) / plotWidth) * innerWidth);
  const cursorY =
    12 +
    ((((model.mode === "time" ? yFor(hovered.price) : yFor(hovered.close)) - padding.top) / plotHeight) *
      innerHeight);
  const tooltipLeft = Math.min(Math.max(cursorX + 18, 16), frameWidth - 190);
  const tooltipTop = Math.min(Math.max(cursorY - 66, 16), frameHeight - 104);
  tooltip.style.left = `${tooltipLeft}px`;
  tooltip.style.top = `${tooltipTop}px`;
  tooltip.hidden = false;
  tooltip.innerHTML =
    model.mode === "time"
      ? `
          <strong>${formatFullDate(hovered.date)} ${hovered.time}</strong>
          <span>价格 ${money(stock, hovered.price)}</span>
          <span>均价 ${money(stock, hovered.avgPrice)}</span>
          <span class="${trendClass(((hovered.price / hovered.previousClose) - 1) * 100)}">涨跌 ${formatPct(((hovered.price / hovered.previousClose) - 1) * 100)}</span>
        `
      : `
          <strong>${formatFullDate(hovered.date)}</strong>
          <span>开 ${money(stock, hovered.open)} 高 ${money(stock, hovered.high)}</span>
          <span>低 ${money(stock, hovered.low)} 收 ${money(stock, hovered.close)}</span>
          <span>成交量 ${compact.format(hovered.volume)}</span>
        `;
}

function canSyncSymbol(symbol) {
  const normalized = symbol.toUpperCase();
  return /^\d+$/.test(normalized) || /^(SH|SZ)\d{6}$/.test(normalized);
}

async function hydrateRealBars(symbol, options = {}) {
  const { autoSyncOnMissing = true } = options;
  try {
    const response = await fetch(`/api/stocks/${symbol}/bars?limit=260`);
    if (!response.ok) {
      if (response.status === 404 && autoSyncOnMissing && canSyncSymbol(symbol)) {
        const syncResult = await syncSymbolData(symbol);
        if (syncResult?.synced) {
          await hydrateRealBars(symbol, { autoSyncOnMissing: false });
          return;
        }
      }
      clearRealBars(symbol);
      return;
    }
    const payload = await response.json();
    const marketCard = marketCards.find((item) => item.symbol === symbol);
    const stock = ensureStockEntry(symbol, {
      name: marketCard?.name ?? symbol,
      exchange: payload.currency === "CNY" ? (symbol.startsWith("SZ") ? "SZSE" : "SSE") : "NASDAQ",
    });
    const bars = payload.bars.map((item) => ({
      date: item.timestamp.slice(0, 10),
      open: item.open,
      high: item.high,
      low: item.low,
      close: item.close,
      volume: item.volume,
    }));
    appState.realBars.set(symbol, bars);
    stock.price = payload.summary.latest_close;
    stock.changePct = payload.summary.change_pct;
    stock.turnover = Number((payload.summary.latest_volume / 10000000).toFixed(2));
    stock.candles = bars;
  } catch (error) {
    console.error("failed to load real bars", error);
    clearRealBars(symbol);
  }
}

async function hydrateMarketOverview() {
  try {
    const response = await fetch("/api/market-overview");
    if (!response.ok) {
      return;
    }
    const payload = await response.json();
    payload.items.forEach((item, index) => {
      if (marketCards[index]) {
        marketCards[index] = {
          ...marketCards[index],
          label: item.label,
          value: item.close.toLocaleString("zh-CN"),
          change: item.change_pct,
        };
      }
      const stock = ensureStockEntry(item.symbol, {
        name: item.label,
        exchange: item.symbol.startsWith("SZ") ? "SZSE" : "SSE",
        strategy: "指数观察",
      });
      stock.name = item.label;
      stock.price = item.close;
      stock.changePct = item.change_pct;
    });
  } catch (error) {
    console.error("failed to load market overview", error);
  }
}

function render() {
  renderSidebarNav();
  renderMarketStrip();
  renderSidePanel();
  renderHeader();
  renderPositions();
  renderOrders();
  renderStrategies();
  renderNews();
  renderTabs();
  renderPeriodTabs();
  renderChart();
}

async function hydrateWorkspace() {
  try {
    const response = await fetch("/api/workspace");
    if (!response.ok) {
      return;
    }
    applyWorkspacePayload(await response.json());
  } catch (error) {
    console.error("failed to load workspace", error);
  }
}

function clearRealBars(symbol) {
  appState.realBars.delete(symbol);
  const stock = data.stocks.find((item) => item.symbol === symbol);
  if (!stock) {
    return;
  }
  stock.candles = [];
  stock.price = 0;
  stock.changePct = 0;
  stock.turnover = 0;
}

async function addWatchlistSymbol(symbol, details = null) {
  const normalized = symbol.toUpperCase();
  const existing = data.stocks.find((item) => item.symbol === normalized);
  const payload = {
    symbol: normalized,
    name: details?.name ?? existing?.name ?? normalized,
    exchange: details?.exchange ?? existing?.exchange ?? (normalized.startsWith("6") || normalized.startsWith("0") ? "SSE" : "NASDAQ"),
    strategy: existing?.strategy ?? "新加入观察",
  };
  const response = await fetch("/api/watchlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error("failed to add watchlist symbol");
  }
  await hydrateWorkspace();
}

async function syncSymbolData(symbol) {
  try {
    const response = await fetch(`/api/stocks/${symbol}/sync`, { method: "POST" });
    if (!response.ok) {
      clearRealBars(symbol);
      return null;
    }
    const payload = await response.json();
    if (!payload.synced) {
      clearRealBars(symbol);
    }
    return payload;
  } catch (error) {
    console.error("failed to sync symbol data", error);
    clearRealBars(symbol);
    return null;
  }
}

async function deleteWatchlistSymbol(symbol) {
  const response = await fetch(`/api/watchlist/${symbol}`, { method: "DELETE" });
  if (!response.ok) {
    throw new Error("failed to delete watchlist symbol");
  }
  await hydrateWorkspace();
  if (appState.selectedSymbol === symbol && data.watchlist.length > 0) {
    appState.selectedSymbol = data.watchlist[0].symbol;
  } else if (data.watchlist.length === 0) {
    appState.selectedSymbol = "SH000001";
  }
}

function hideSuggestions() {
  const box = document.getElementById("symbol-suggestions");
  box.hidden = true;
  box.innerHTML = "";
  appState.searchResults = [];
  appState.searchActiveIndex = -1;
}

function renderSuggestions() {
  const box = document.getElementById("symbol-suggestions");
  if (!appState.searchResults.length) {
    hideSuggestions();
    return;
  }
  box.hidden = false;
  box.innerHTML = appState.searchResults
    .map(
      (item, index) => `
        <button class="search-suggestion ${index === appState.searchActiveIndex ? "active" : ""}" data-suggestion-index="${index}" type="button">
          <div>
            <div class="search-suggestion-code">${item.symbol}</div>
            <div class="search-suggestion-name">${item.name}</div>
          </div>
          <div class="search-suggestion-exchange">${item.exchange}</div>
        </button>
      `,
    )
    .join("");
}

async function searchSymbols(query) {
  const trimmed = query.trim();
  if (!trimmed) {
    hideSuggestions();
    return;
  }
  try {
    const response = await fetch(`/api/securities/search?q=${encodeURIComponent(trimmed)}&limit=8`);
    if (!response.ok) {
      hideSuggestions();
      return;
    }
    const payload = await response.json();
    appState.searchResults = payload.items ?? [];
    appState.searchActiveIndex = appState.searchResults.length ? 0 : -1;
    renderSuggestions();
  } catch (error) {
    console.error("failed to search securities", error);
    hideSuggestions();
  }
}

async function selectSuggestion(item) {
  const input = document.getElementById("symbol-search");
  input.value = item.symbol;
  hideSuggestions();
  await handleAddWatchlistFromInput(item.symbol, item);
}

async function handleAddWatchlist() {
  return handleAddWatchlistFromInput();
}

async function handleAddWatchlistFromInput(forcedSymbol = null, selectedItem = null) {
  const input = document.getElementById("symbol-search");
  const rawInput = (forcedSymbol ?? input.value).trim();
  if (!rawInput) {
    input.focus();
    return;
  }

  const normalizedInput = rawInput.toUpperCase();
  const matchedSearchItem =
    selectedItem ??
    appState.searchResults.find((item) => item.symbol.toUpperCase() === normalizedInput) ??
    appState.searchResults.find((item) => item.name.trim() === rawInput) ??
    appState.searchResults.find((item) => item.name.trim().toUpperCase() === normalizedInput) ??
    (appState.searchResults.length === 1 ? appState.searchResults[0] : null);
  const symbol = matchedSearchItem?.symbol?.toUpperCase() ?? normalizedInput;

  const existing = data.watchlist.find((item) => item.symbol === symbol);
  if (existing) {
    appState.selectedSymbol = symbol;
    appState.activeNav = "watchlist";
    appState.hoverIndex = null;
    input.value = "";
    if (!appState.realBars.has(symbol)) {
      await hydrateRealBars(symbol);
    }
    hideSuggestions();
    render();
    return;
  }

  try {
    await addWatchlistSymbol(symbol, matchedSearchItem);
    const syncResult = await syncSymbolData(symbol);
    if (syncResult?.synced) {
      await hydrateRealBars(symbol);
    } else {
      clearRealBars(symbol);
    }
    appState.selectedSymbol = symbol;
    appState.activeNav = "watchlist";
    appState.hoverIndex = null;
    input.value = "";
    hideSuggestions();
    render();
  } catch (error) {
    console.error("failed to add watchlist", error);
    window.alert(`添加自选失败：${symbol}`);
  }
}

function attachEvents() {
  document.querySelector(".sidebar-menu").addEventListener("click", (event) => {
    const button = event.target.closest("[data-nav]");
    if (!button) {
      return;
    }
    appState.activeNav = button.dataset.nav;
    if (appState.activeNav === "positions") {
      appState.activeTab = "positions";
    } else if (appState.activeNav === "strategies") {
      appState.activeTab = "strategies";
    }
    render();
  });

  document.getElementById("market-strip").addEventListener("click", async (event) => {
    const card = event.target.closest("[data-symbol]");
    if (!card) {
      return;
    }
    appState.selectedSymbol = card.dataset.symbol;
    appState.hoverIndex = null;
    if (!appState.realBars.has(appState.selectedSymbol)) {
      await hydrateRealBars(appState.selectedSymbol);
    }
    render();
  });

  document.getElementById("watchlist").addEventListener("click", async (event) => {
    const deleteButton = event.target.closest("[data-delete-symbol]");
    if (deleteButton) {
      const symbol = deleteButton.dataset.deleteSymbol;
      const stock = data.watchlist.find((item) => item.symbol === symbol);
      const confirmed = window.confirm(`确认删除自选股 ${symbol}${stock?.name ? ` · ${stock.name}` : ""} 吗？`);
      if (!confirmed) {
        return;
      }
      await deleteWatchlistSymbol(symbol);
      render();
      return;
    }

    const button = event.target.closest("[data-symbol]");
    if (!button) {
      return;
    }
    appState.selectedSymbol = button.dataset.symbol;
    appState.hoverIndex = null;
    if (!appState.realBars.has(appState.selectedSymbol)) {
      await hydrateRealBars(appState.selectedSymbol);
    }
    render();
  });

  document.getElementById("bottom-tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tab]");
    if (!button) {
      return;
    }
    appState.activeTab = button.dataset.tab;
    renderTabs();
  });

  document.getElementById("chart-period-tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-period]");
    if (!button) {
      return;
    }
    appState.activePeriod = button.dataset.period;
    appState.hoverIndex = null;
    render();
  });

  document.getElementById("chart-zoom-controls").addEventListener("click", (event) => {
    const button = event.target.closest("[data-zoom-action]");
    if (!button) {
      return;
    }
    updateChartZoom(button.dataset.zoomAction);
  });

  document.querySelector(".chart-frame").addEventListener("mousemove", (event) => {
    if (!appState.chartPoints.length) {
      return;
    }
    const frame = event.currentTarget.getBoundingClientRect();
    const innerWidth = frame.width - 24;
    const plotLeft = 12 + ((20 / (960 - 20 - 72)) * innerWidth);
    const plotWidth = (1 - ((20 + 72) / 960)) * innerWidth;
    const progress = Math.min(Math.max((event.clientX - frame.left - plotLeft) / Math.max(plotWidth, 1), 0), 1);
    appState.hoverIndex = Math.round(progress * (appState.chartPoints.length - 1));
    renderChart();
  });

  document.querySelector(".chart-frame").addEventListener("mouseleave", () => {
    appState.hoverIndex = null;
    renderChart();
  });

  document.querySelector(".chart-frame").addEventListener("wheel", (event) => {
    event.preventDefault();
    updateChartZoom(event.deltaY < 0 ? "in" : "out");
  }, { passive: false });

  document.getElementById("add-symbol-button").addEventListener("click", handleAddWatchlist);
  document.getElementById("symbol-search").addEventListener("input", async (event) => {
    await searchSymbols(event.target.value);
  });
  document.getElementById("symbol-search").addEventListener("keydown", async (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!appState.searchResults.length) {
        return;
      }
      appState.searchActiveIndex = Math.min(appState.searchActiveIndex + 1, appState.searchResults.length - 1);
      renderSuggestions();
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!appState.searchResults.length) {
        return;
      }
      appState.searchActiveIndex = Math.max(appState.searchActiveIndex - 1, 0);
      renderSuggestions();
      return;
    }
    if (event.key === "Escape") {
      hideSuggestions();
      return;
    }
    if (event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    if (appState.searchResults.length && appState.searchActiveIndex >= 0) {
      await selectSuggestion(appState.searchResults[appState.searchActiveIndex]);
      return;
    }
    await handleAddWatchlist();
  });
  document.getElementById("symbol-suggestions").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-suggestion-index]");
    if (!button) {
      return;
    }
    const item = appState.searchResults[Number(button.dataset.suggestionIndex)];
    if (!item) {
      return;
    }
    await selectSuggestion(item);
  });
  document.addEventListener("click", (event) => {
    if (event.target.closest(".search-combobox")) {
      return;
    }
    hideSuggestions();
  });
}

async function boot() {
  await hydrateWorkspace();
  await hydrateMarketOverview();
  if (data.watchlist.length > 0) {
    appState.selectedSymbol = data.watchlist[0].symbol;
    await hydrateRealBars(appState.selectedSymbol);
  } else {
    appState.selectedSymbol = "SH000001";
    await hydrateRealBars("SH000001");
  }
  render();
  attachEvents();
}

boot();
