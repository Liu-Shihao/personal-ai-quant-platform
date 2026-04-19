const cny = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  maximumFractionDigits: 2,
});

const integer = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 0,
});

const pct = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const state = {
  dashboard: null,
  selectedPage: "overview",
  selectedSymbol: "600118",
  selectedBars: [],
  selectedIntradayBars: [],
  chartFrame: "daily",
  marketOverview: null,
  strategies: null,
  backtests: null,
  execution: {
    orders: null,
    fills: null,
    snapshots: null,
  },
  risk: {
    events: null,
  },
  settings: null,
  research: {
    notes: null,
  },
  monitor: {
    jobs: null,
    jobRuns: null,
    staleData: null,
    scheduler: null,
  },
};

function formatMoney(value) {
  return cny.format(Number(value || 0));
}

function formatPct(value) {
  const number = Number(value || 0);
  const sign = number > 0 ? "+" : "";
  return `${sign}${pct.format(number)}%`;
}

function trendClass(value) {
  const number = Number(value || 0);
  if (number > 0) {
    return "positive";
  }
  if (number < 0) {
    return "negative";
  }
  return "neutral";
}

function pillClass(value) {
  return String(value || "watch").toLowerCase();
}

async function fetchJson(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    return await response.json();
  } catch (error) {
    return null;
  }
}

function frameLabel(frame) {
  return (
    {
      intraday: "分时",
      daily: "日线",
      weekly: "周线",
      monthly: "月线",
    }[frame] ?? "日线"
  );
}

function aggregateBars(bars, frame) {
  if (frame === "daily") {
    return bars;
  }
  const buckets = new Map();
  for (const item of bars) {
    const date = new Date(item.timestamp);
    const key =
      frame === "weekly"
        ? `${date.getUTCFullYear()}-W${Math.ceil((date.getUTCDate() + new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).getUTCDay()) / 7)}-${date.getUTCMonth() + 1}`
        : `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, { ...item });
      continue;
    }
    existing.high = Math.max(Number(existing.high), Number(item.high));
    existing.low = Math.min(Number(existing.low), Number(item.low));
    existing.close = Number(item.close);
    existing.volume = Number(existing.volume) + Number(item.volume);
    existing.timestamp = item.timestamp;
  }
  return Array.from(buckets.values());
}

function movingAverageBars(bars, period) {
  return bars.map((item, index) => {
    if (index + 1 < period) {
      return null;
    }
    const window = bars.slice(index + 1 - period, index + 1);
    const total = window.reduce((sum, current) => sum + Number(current.close || 0), 0);
    return total / period;
  });
}

function formatDateTimeLabel(value) {
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month}-${day} ${hours}:${minutes}`;
}

function currentMarketPage() {
  return state.dashboard?.pages?.market ?? {};
}

function watchlistItems() {
  return currentMarketPage().watchlist ?? [];
}

function selectedQuote() {
  return watchlistItems().find((item) => item.symbol === state.selectedSymbol) ?? watchlistItems()[0] ?? null;
}

function setTopbar(copy) {
  document.getElementById("topbar-eyebrow").textContent = copy.eyebrow;
  document.getElementById("page-title").textContent = copy.title;
  document.getElementById("page-subtitle").textContent = copy.subtitle;
}

function renderNav() {
  const items = state.dashboard?.navigation ?? [];
  document.getElementById("nav-list").innerHTML = items
    .map(
      (item) => `
        <button class="nav-button ${item.id === state.selectedPage ? "active" : ""}" data-page="${item.id}" type="button">
          <span>${item.label}</span>
          <span class="badge">${item.id}</span>
        </button>
      `,
    )
    .join("");
}

function renderMarketStrip() {
  const cards =
    state.marketOverview?.items?.map((item) => ({
      name: item.label,
      price: item.close,
      change_pct: item.change_pct,
      strategy_note: item.symbol,
    })) ??
    state.dashboard?.market_cards ??
    [];
  document.getElementById("market-strip").innerHTML = cards
    .map(
      (item) => `
        <article class="market-card">
          <p class="eyebrow">${item.name}</p>
          <strong class="code">${typeof item.price === "number" ? formatMoney(item.price) : item.price}</strong>
          <div class="trend ${trendClass(item.change_pct)}">${formatPct(item.change_pct)}</div>
          <small class="muted">${item.strategy_note}</small>
        </article>
      `,
    )
    .join("");
}

function renderSidebarMeta() {
  const settings = state.settings ?? state.dashboard?.pages?.settings ?? {};
  document.getElementById("sidebar-mode").textContent = settings.paper_trading ? "PAPER ONLY" : "LIVE ENABLED";
  document.getElementById("sidebar-dsn").textContent = settings.postgres_dsn ?? settings.dsn ?? "本地 PostgreSQL";
}

function renderSelectedSymbolCard() {
  const quote = selectedQuote();
  if (!quote) {
    return;
  }

  document.getElementById("selected-symbol-title").textContent = `${quote.name} · ${quote.symbol}`;
  document.getElementById("selected-exchange").textContent = quote.exchange;
  document.getElementById("selected-price").textContent = formatMoney(quote.price);

  const changeNode = document.getElementById("selected-change");
  changeNode.textContent = formatPct(quote.change_pct);
  changeNode.className = `trend ${trendClass(quote.change_pct)}`;

  document.getElementById("symbol-facts").innerHTML = `
    <div class="fact-grid two">
      <div class="fact-item">
        <p class="eyebrow">最新信号</p>
        <strong class="pill ${pillClass(quote.signal)}">${quote.signal}</strong>
      </div>
      <div class="fact-item">
        <p class="eyebrow">成交量</p>
        <strong class="code">${integer.format(quote.volume)}</strong>
      </div>
      <div class="fact-item">
        <p class="eyebrow">20 日高点</p>
        <strong class="code">${quote.range_high}</strong>
      </div>
      <div class="fact-item">
        <p class="eyebrow">20 日低点</p>
        <strong class="code">${quote.range_low}</strong>
      </div>
    </div>
  `;

  const insight = currentMarketPage().insight ?? {};
  const researchNotes = state.research.notes?.items ?? [];
  const bullets =
    researchNotes.length > 0
      ? researchNotes.slice(0, 3).map((item) => item.summary || item.title || item.content)
      : insight.bullets ?? [];
  const summary = researchNotes[0]?.summary || insight.summary;
  document.getElementById("insight-list").innerHTML = [
    summary ? `<article class="note-card">${summary}</article>` : "",
    ...bullets.map((item) => `<article class="note-card">${item}</article>`),
  ].join("");
}

function renderEquityChart(points) {
  if (!points.length) {
    return '<div class="empty-state">暂无净值曲线</div>';
  }

  const width = 760;
  const height = 220;
  const padding = 16;
  const values = points.map((item) => Number(item.equity));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const x = (index) => padding + (index * (width - padding * 2)) / Math.max(values.length - 1, 1);
  const y = (value) => height - padding - ((value - min) / range) * (height - padding * 2);
  const line = values
    .map((value, index) => `${index === 0 ? "M" : "L"} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`)
    .join(" ");
  const area = `${line} L ${x(values.length - 1).toFixed(1)} ${height - padding} L ${x(0).toFixed(1)} ${height - padding} Z`;

  return `
    <div class="table-head">
      <div>
        <p class="eyebrow">Equity Curve</p>
        <h3>净值走势</h3>
      </div>
      <span class="badge">${points.length} 日</span>
    </div>
    <div class="equity-chart chart-card">
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        <defs>
          <linearGradient id="equityFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stop-color="rgba(240,185,11,0.38)"></stop>
            <stop offset="100%" stop-color="rgba(240,185,11,0.02)"></stop>
          </linearGradient>
        </defs>
        <path d="${area}" fill="url(#equityFill)"></path>
        <path d="${line}" fill="none" stroke="#f0b90b" stroke-width="3"></path>
      </svg>
    </div>
  `;
}

function renderTable(columns, rows, emptyText = "暂无数据") {
  if (!rows.length) {
    return `<div class="empty-state">${emptyText}</div>`;
  }

  const header = columns.map((item) => `<th>${item.label}</th>`).join("");
  const body = rows
    .map(
      (row) => `
        <tr>
          ${columns.map((item) => `<td>${item.render(row)}</td>`).join("")}
        </tr>
      `,
    )
    .join("");

  return `
    <div class="table-scroll">
      <table>
        <thead><tr>${header}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>
  `;
}

function renderOverviewPage() {
  const overview = state.dashboard.pages.overview;
  const metrics = overview.metrics ?? [];
  const strategyRows = state.dashboard.strategy_table ?? [];

  setTopbar({
    eyebrow: "总览",
    title: state.dashboard.hero.title,
    subtitle: state.dashboard.hero.subtitle,
  });

  return `
    <div class="overview-grid">
      <section class="metric-grid">
        ${metrics
          .map((item) => {
            const display =
              item.unit === "CNY"
                ? formatMoney(item.value)
                : item.unit === "PERCENT"
                  ? `${pct.format(item.value)}%`
                  : integer.format(item.value);
            return `
              <article class="metric-card">
                <p class="eyebrow">${item.label}</p>
                <strong class="code">${display}</strong>
                <small class="trend ${trendClass(item.change_pct)}">${formatPct(item.change_pct)}</small>
              </article>
            `;
          })
          .join("")}
      </section>

      ${renderEquityChart(state.dashboard.equity_curve ?? [])}

      <section class="card-grid two">
        <article class="data-card">
          <div class="table-head">
            <div>
              <p class="eyebrow">Alerts</p>
              <h3>最新提醒</h3>
            </div>
          </div>
          <div class="list-table">
            ${(overview.alerts ?? [])
              .map(
                (item) => `
                  <article class="list-row">
                    <div class="list-row-head">
                      <strong>${item.title}</strong>
                      <span class="pill ${pillClass(item.level)}">${item.level}</span>
                    </div>
                    <div class="muted">${item.detail}</div>
                  </article>
                `,
              )
              .join("")}
          </div>
        </article>

        <article class="data-card">
          <div class="table-head">
            <div>
              <p class="eyebrow">Jobs</p>
              <h3>计划任务</h3>
            </div>
          </div>
          <div class="list-table">
            ${(overview.jobs ?? [])
              .map(
                (item) => `
                  <article class="list-row">
                    <div class="list-row-head">
                      <strong>${item.name}</strong>
                      <span class="pill ${pillClass(item.status)}">${item.status}</span>
                    </div>
                    <div class="muted">${item.schedule}</div>
                    <div class="muted">${item.last_run}</div>
                  </article>
                `,
              )
              .join("")}
          </div>
        </article>
      </section>

      <section class="card-grid two">
        <article class="table-card">
          <div class="table-head">
            <div>
              <p class="eyebrow">Strategies</p>
              <h3>策略概览</h3>
            </div>
          </div>
          ${renderTable(
            [
              { label: "策略", render: (row) => row.name },
              { label: "状态", render: (row) => `<span class="pill ${pillClass(row.status)}">${row.status}</span>` },
              { label: "信号", render: (row) => `<span class="pill ${pillClass(row.signal)}">${row.signal}</span>` },
              { label: "收益", render: (row) => `<span class="trend ${trendClass(row.return_pct)}">${formatPct(row.return_pct)}</span>` },
            ],
            strategyRows,
          )}
        </article>

        <article class="data-card">
          <div class="table-head">
            <div>
              <p class="eyebrow">Activity</p>
              <h3>近期活动</h3>
            </div>
          </div>
          <div class="list-table">
            ${(overview.activity_feed ?? [])
              .map(
                (item) => `
                  <article class="list-row">
                    <div class="list-row-head">
                      <strong>${item.title}</strong>
                      <span class="muted code">${item.time}</span>
                    </div>
                    <div class="muted">${item.detail}</div>
                  </article>
                `,
              )
              .join("")}
          </div>
        </article>
      </section>
    </div>
  `;
}

function renderMarketPage() {
  const page = state.dashboard.pages.market;
  const quote = selectedQuote();
  const indices =
    state.marketOverview?.items?.map((item) => ({
      name: item.label,
      value: item.close,
      change_pct: item.change_pct,
      signal: item.symbol,
    })) ?? page.indices ?? [];
  setTopbar({
    eyebrow: "市场",
    title: "A 股行情与观察池",
    subtitle: "自选股、指数和主图集中在同一页，优先服务研究与交易决策。",
  });

  return `
    <section class="data-card market-chart-shell">
      <div class="market-hero">
        <div>
          <p class="eyebrow">Main Chart</p>
          <h3>${quote?.name ?? page.watchlist?.[0]?.name ?? "行情主图"} · ${state.selectedSymbol}</h3>
        </div>
        <div class="market-hero-meta">
          <span class="badge">${frameLabel(state.chartFrame)}</span>
          <span class="badge">MA5 / MA10 / MA20 / MA60</span>
        </div>
      </div>

      <div class="chart-toolbar">
        <div class="chart-tabs">
          ${[
            ["intraday", "分时"],
            ["daily", "日线"],
            ["weekly", "周线"],
            ["monthly", "月线"],
          ]
            .map(
              ([value, label]) => `
                <button class="chart-tab ${state.chartFrame === value ? "active" : ""}" data-chart-frame="${value}" type="button">
                  ${label}
                </button>
              `,
            )
            .join("")}
        </div>
        <div class="ma-legend">
          <span class="ma-pill">MA5</span>
          <span class="ma-pill">MA10</span>
          <span class="ma-pill">MA20</span>
          <span class="ma-pill">MA60</span>
        </div>
      </div>

      <div class="chart-card">
        <svg id="market-chart" viewBox="0 0 920 420" preserveAspectRatio="none"></svg>
        <div class="chart-empty" id="chart-empty" hidden>暂无可展示的真实日线数据</div>
      </div>
      <div class="chart-meta-grid" id="chart-meta-grid"></div>
    </section>

    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Watchlist</p>
            <h3>观察池</h3>
          </div>
        </div>
        <div class="list-table">
          ${(page.watchlist ?? [])
            .map(
              (item) => `
                <button class="nav-button ${item.symbol === state.selectedSymbol ? "active" : ""}" data-symbol="${item.symbol}" type="button">
                  <span>${item.name} · ${item.symbol}</span>
                  <span class="trend ${trendClass(item.change_pct)}">${formatPct(item.change_pct)}</span>
                </button>
              `,
            )
            .join("")}
        </div>
      </article>

      <article class="table-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Indices</p>
            <h3>指数概览</h3>
          </div>
        </div>
        ${renderTable(
          [
            { label: "指数", render: (row) => row.name },
            { label: "点位", render: (row) => (typeof row.value === "number" ? row.value.toFixed(3) : row.value) },
            { label: "涨跌幅", render: (row) => `<span class="trend ${trendClass(row.change_pct)}">${formatPct(row.change_pct)}</span>` },
            { label: "信号", render: (row) => `<span class="pill ${pillClass(row.signal)}">${row.signal}</span>` },
          ],
          indices,
        )}
      </article>
    </section>
  `;
}

function renderStrategyPage() {
  const items =
    state.strategies?.items?.map((item) => ({
      name: item.name,
      signal: item.latest_signal ?? item.signal ?? "WATCH",
      description: item.description,
      status: item.status,
      return_pct: item.return_pct ?? 0,
      universe: item.signal_count ? `已记录 ${item.signal_count} 条信号` : item.universe ?? "A股观察池",
    })) ??
    state.dashboard.pages.strategy.items ??
    [];
  setTopbar({
    eyebrow: "策略",
    title: "策略注册表",
    subtitle: "展示策略状态、最新信号和适用范围，为后续参数持久化预留结构。",
  });

  return `
    <section class="list-table">
      ${items
        .map(
          (item) => `
            <article class="list-row">
              <div class="list-row-head">
                <strong>${item.name}</strong>
                <span class="pill ${pillClass(item.signal)}">${item.signal}</span>
              </div>
              <div class="muted">${item.description}</div>
              <div class="fact-grid two">
                <div class="fact-item">
                  <p class="eyebrow">状态</p>
                  <strong>${item.status}</strong>
                </div>
                <div class="fact-item">
                  <p class="eyebrow">适用范围 / 回测收益</p>
                  <strong class="trend ${trendClass(item.return_pct)}">${formatPct(item.return_pct)}</strong>
                  <div class="muted">${item.universe}</div>
                </div>
              </div>
            </article>
          `,
        )
        .join("")}
    </section>
  `;
}

function renderBacktestPage() {
  const page = state.dashboard.pages.backtest;
  const runs = state.backtests?.items ?? [];
  const latestRun = runs[0] ?? null;
  const sample = latestRun
    ? {
        latest_signal: latestRun.status,
        total_return: latestRun.total_return,
        trades: latestRun.trade_count,
      }
    : page.sample_result ?? {};
  setTopbar({
    eyebrow: "回测",
    title: "策略回测工作区",
    subtitle: "先用当前样例打通单标的回测路径，后续再扩成参数扫描和结果持久化。",
  });

  return `
    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Sample Run</p>
            <h3>${latestRun?.symbol_scope?.[0] ?? page.sample_symbol}</h3>
          </div>
          <span class="pill ${pillClass(sample.latest_signal)}">${sample.latest_signal ?? "WATCH"}</span>
        </div>
        <div class="fact-grid two">
          <div class="fact-item">
            <p class="eyebrow">总收益</p>
            <strong class="trend ${trendClass((sample.total_return || 0) * 100)}">${formatPct((sample.total_return || 0) * 100)}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">交易次数</p>
            <strong>${sample.trades ?? 0}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">回测状态</p>
            <strong>${latestRun?.status ?? "sample"}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">策略键</p>
            <strong class="code">${latestRun?.run_name ?? "moving_average_cross"}</strong>
          </div>
        </div>
      </article>

      <article class="table-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Runs</p>
            <h3>历史回测</h3>
          </div>
        </div>
        ${renderTable(
          [
            { label: "开始时间", render: (row) => row.started_at ?? "-" },
            { label: "标的", render: (row) => row.symbol_scope?.join(", ") ?? "-" },
            { label: "任务", render: (row) => row.run_name ?? "-" },
            { label: "状态", render: (row) => `<span class="pill ${pillClass(row.status)}">${row.status}</span>` },
          ],
          runs,
          "暂无回测记录",
        )}
      </article>
    </section>
  `;
}

function renderPortfolioPage() {
  const page = state.dashboard.pages.portfolio;
  const latestSnapshot = state.execution.snapshots?.items?.[0] ?? null;
  const summary = latestSnapshot
    ? {
        market_value: latestSnapshot.market_value ?? 0,
        total_cost: Math.max((latestSnapshot.market_value ?? 0) - (latestSnapshot.daily_pnl ?? 0), 0),
        total_pnl: latestSnapshot.daily_pnl ?? 0,
      }
    : page.summary;
  setTopbar({
    eyebrow: "组合",
    title: "持仓与暴露",
    subtitle: "围绕仓位、成本、浮盈亏和资产分布展示账户层视角。",
  });

  return `
    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Summary</p>
            <h3>组合摘要</h3>
          </div>
        </div>
        <div class="fact-grid two">
          <div class="fact-item">
            <p class="eyebrow">持仓市值</p>
            <strong>${formatMoney(summary.market_value)}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">总成本</p>
            <strong>${formatMoney(summary.total_cost)}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">总盈亏</p>
            <strong class="trend ${trendClass(summary.total_pnl)}">${formatMoney(summary.total_pnl)}</strong>
          </div>
        </div>
      </article>

      <article class="table-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Positions</p>
            <h3>持仓明细</h3>
          </div>
        </div>
        ${renderTable(
          [
            { label: "股票", render: (row) => `${row.name} · ${row.symbol}` },
            { label: "数量", render: (row) => integer.format(row.quantity) },
            { label: "成本", render: (row) => formatMoney(row.cost) },
            { label: "现价", render: (row) => formatMoney(row.last_price) },
            { label: "盈亏", render: (row) => `<span class="trend ${trendClass(row.pnl)}">${formatMoney(row.pnl)}</span>` },
          ],
          page.positions ?? [],
        )}
      </article>
    </section>
  `;
}

function renderExecutionPage() {
  const page = state.dashboard.pages.execution;
  const snapshot = state.execution.snapshots?.items?.[0] ?? null;
  const orders = state.execution.orders?.items ?? page.orders ?? [];
  const fills = state.execution.fills?.items ?? page.fills ?? [];
  setTopbar({
    eyebrow: "交易",
    title: "模拟交易面板",
    subtitle: "默认仅启用 paper trading，并把订单、成交和账户可用资金放到同一页。",
  });

  return `
    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Account</p>
            <h3>账户状态</h3>
          </div>
          <span class="pill paper">${page.account.mode}</span>
        </div>
        <div class="fact-grid two">
          <div class="fact-item">
            <p class="eyebrow">Buying Power</p>
            <strong>${formatMoney(snapshot?.cash ?? page.account.buying_power)}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">Cash</p>
            <strong>${formatMoney(snapshot?.cash ?? page.account.cash)}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">Equity</p>
            <strong>${formatMoney(snapshot?.equity ?? 0)}</strong>
          </div>
          <div class="fact-item">
            <p class="eyebrow">Daily PnL</p>
            <strong class="trend ${trendClass(snapshot?.daily_pnl ?? 0)}">${formatMoney(snapshot?.daily_pnl ?? 0)}</strong>
          </div>
        </div>
      </article>

      <article class="table-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Orders</p>
            <h3>委托记录</h3>
          </div>
        </div>
        ${renderTable(
          [
            { label: "时间", render: (row) => row.submitted_at ?? row.time ?? "-" },
            { label: "标的", render: (row) => row.symbol },
            { label: "方向", render: (row) => `<span class="pill ${pillClass(row.side)}">${row.side}</span>` },
            { label: "数量", render: (row) => integer.format(row.requested_qty ?? row.submitted_qty ?? row.qty ?? 0) },
            { label: "状态", render: (row) => row.status },
          ],
          orders,
        )}
      </article>

      <article class="table-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Fills</p>
            <h3>成交记录</h3>
          </div>
        </div>
        ${renderTable(
          [
            { label: "时间", render: (row) => row.fill_time ?? row.filled_at ?? row.time ?? "-" },
            { label: "标的", render: (row) => row.symbol },
            { label: "价格", render: (row) => formatMoney(row.price ?? row.fill_price ?? 0) },
            { label: "数量", render: (row) => integer.format(row.fill_qty ?? row.qty ?? row.quantity ?? 0) },
          ],
          fills,
          "暂无成交记录",
        )}
      </article>
    </section>
  `;
}

function renderRiskPage() {
  const page = state.dashboard.pages.risk;
  const events =
    state.risk.events?.items?.map((item) => ({
      time: item.occurred_at ?? item.time,
      level: item.severity ?? item.level,
      detail: item.message ?? item.detail,
    })) ?? page.events ?? [];
  setTopbar({
    eyebrow: "风险",
    title: "风控与限制",
    subtitle: "把硬限制和事件日志集中展示，确保下单前风险可见且可解释。",
  });

  return `
    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Limits</p>
            <h3>风控上限</h3>
          </div>
        </div>
        <div class="list-table">
          ${(page.limits ?? [])
            .map(
              (item) => `
                <article class="list-row">
                  <div class="list-row-head">
                    <strong>${item.label}</strong>
                    <span class="pill ${pillClass(item.state)}">${item.state}</span>
                  </div>
                  <div>${item.value}</div>
                  <div class="muted">${item.detail}</div>
                </article>
              `,
            )
            .join("")}
        </div>
      </article>

      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Events</p>
            <h3>风险事件</h3>
          </div>
        </div>
        <div class="list-table">
          ${events
            .map(
              (item) => `
                <article class="list-row">
                  <div class="list-row-head">
                    <strong>${item.time}</strong>
                    <span class="pill ${pillClass(item.level)}">${item.level}</span>
                  </div>
                  <div class="muted">${item.detail}</div>
                </article>
              `,
            )
            .join("")}
        </div>
      </article>
    </section>
  `;
}

function renderMonitorPage() {
  const fallback = state.dashboard.pages.monitor;
  const jobsPayload = state.monitor.jobs;
  const runsPayload = state.monitor.jobRuns;
  const stalePayload = state.monitor.staleData;
  const schedulerPayload = state.monitor.scheduler;
  const jobs = jobsPayload?.items ?? fallback.ingestion_runs ?? [];
  const runs = runsPayload?.items ?? [];
  const staleItems = stalePayload?.items ?? fallback.stale_symbols ?? [];
  const schedulerState = schedulerPayload ?? jobsPayload?.scheduler ?? { running: false, timezone: "Asia/Shanghai", jobs: [] };
  setTopbar({
    eyebrow: "监控",
    title: "调度与数据健康",
    subtitle: "围绕同步任务、运行状态、日志和过期数据监控平台健康度。",
  });

  return `
    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Scheduler</p>
            <h3>调度状态</h3>
          </div>
          <span class="pill ${pillClass(schedulerState.running ? "success" : "warning")}">${schedulerState.running ? "running" : "stopped"}</span>
        </div>
        <div class="list-table">
          <article class="list-row">
            <div class="list-row-head">
              <strong>Scheduler Runtime</strong>
              <span class="muted">${schedulerState.timezone ?? "Asia/Shanghai"}</span>
            </div>
            <div class="muted">${schedulerState.reason ?? "调度器正常运行或已完成降级初始化。"}</div>
          </article>
          ${(jobs ?? [])
            .map(
              (item) => `
                  <article class="list-row">
                    <div class="list-row-head">
                      <strong>${item.name ?? item.job_name}</strong>
                      <span class="pill ${pillClass(item.status ?? item.last_status ?? "info")}">${item.status ?? item.last_status ?? "unknown"}</span>
                    </div>
                    <div class="muted">${item.schedule ?? item.cron_expr ?? item.description ?? "manual"}</div>
                    <div class="muted">${item.last_run ?? item.last_run_at ?? item.next_run_at ?? "暂无运行记录"}</div>
                  </article>
                `,
            )
            .join("")}
        </div>
      </article>

      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Runs</p>
            <h3>最近任务运行</h3>
          </div>
        </div>
        <div class="list-table">
          ${
            runs.length
              ? runs
                  .map(
                    (item) => `
                      <article class="list-row">
                        <div class="list-row-head">
                          <strong>${item.job_name ?? "unknown job"}</strong>
                          <span class="pill ${pillClass(item.status)}">${item.status}</span>
                        </div>
                        <div class="muted">触发方式：${item.trigger_type ?? "manual"} / 请求者：${item.requested_by ?? "system"}</div>
                        <div class="muted">开始：${item.started_at ?? "-"} / 结束：${item.completed_at ?? "-"}</div>
                        <div class="muted">写入行数：${item.rows_written ?? 0}${item.error_message ? ` / 错误：${item.error_message}` : ""}</div>
                      </article>
                    `,
                  )
                  .join("")
              : (fallback.logs ?? []).map((item) => `<article class="list-row"><div class="code">${item}</div></article>`).join("")
          }
        </div>
      </article>
    </section>
    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Stale Data</p>
            <h3>过期数据</h3>
          </div>
        </div>
        <div class="list-table">
          ${
            staleItems.length
              ? staleItems
                  .map(
                    (item) => `
                      <article class="list-row">
                        <div class="list-row-head">
                          <strong>${item.symbol}</strong>
                          <span class="pill warning">stale</span>
                        </div>
                        <div class="muted">最近交易日：${item.latest_trade_date ?? "无数据"}</div>
                        <div class="muted">过期阈值：${item.stale_after_days ?? 3} 天</div>
                      </article>
                    `,
                  )
                  .join("")
              : '<div class="empty-state">暂无过期标的</div>'
          }
        </div>
      </article>

      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Next Runs</p>
            <h3>下次调度</h3>
          </div>
        </div>
        <div class="list-table">
          ${
            (schedulerState.jobs ?? []).length
              ? schedulerState.jobs
                  .map(
                    (item) => `
                      <article class="list-row">
                        <div class="list-row-head">
                          <strong>${item.job_name}</strong>
                          <span class="muted">${item.next_run_at ?? "未计划"}</span>
                        </div>
                      </article>
                    `,
                  )
                  .join("")
              : '<div class="empty-state">当前没有可展示的下次调度时间</div>'
          }
        </div>
      </article>
    </section>
  `;
}

function renderSettingsPage() {
  const page = state.settings ?? state.dashboard.pages.settings;
  const scheduler = page.scheduler ?? {};
  const account = page.account_profile ?? { total_assets: 0, available_cash: 0, market_value: 0 };
  setTopbar({
    eyebrow: "设置",
    title: "环境设置",
    subtitle: "聚合本地数据库、市场配置和运行模式，保持工作台可追踪可维护。",
  });

  return `
    <section class="card-grid two">
      <article class="data-card">
        <div class="table-head">
          <div>
            <p class="eyebrow">Account Profile</p>
            <h3>账户配置</h3>
          </div>
        </div>
        <div class="action-stack">
          <input id="account-total-assets" class="panel-input" type="number" min="0" step="1000" value="${Number(account.total_assets || 0)}" />
          <input id="account-available-cash" class="panel-input" type="number" min="0" step="1000" value="${Number(account.available_cash || 0)}" />
          <input id="account-market-value" class="panel-input" type="number" min="0" step="1000" value="${Number(account.market_value || 0)}" />
          <button class="action-button primary full-width" id="save-account-profile" type="button">保存账户配置</button>
          <div class="helper-text" id="account-profile-feedback">这里的值会作为总资产、可用现金、仓位的真实配置基线。</div>
        </div>
      </article>

      <article class="data-card">
        <div class="fact-grid two">
      <article class="fact-item">
        <p class="eyebrow">PostgreSQL DSN</p>
        <strong class="code">${page.postgres_dsn ?? page.dsn}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">市场</p>
        <strong>${page.market}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">数据源</p>
        <strong>${page.stock_data_provider}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">Paper Trading</p>
        <strong>${page.paper_trading ? "开启" : "关闭"}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">Broker Provider</p>
        <strong>${page.broker_provider}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">Timezone</p>
        <strong>${page.app_timezone}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">Startup Catchup</p>
        <strong>${page.startup_sync_if_stale ? "开启" : "关闭"}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">Stale After Days</p>
        <strong>${page.stale_after_days}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">默认观察池数量</p>
        <strong>${page.default_watchlist_size}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">Scheduler</p>
        <strong>${scheduler.running ? "运行中" : "未运行"}</strong>
      </article>
      <article class="fact-item">
        <p class="eyebrow">Scheduler Jobs</p>
        <strong>${scheduler.jobs?.length ?? 0}</strong>
      </article>
        </div>
      </article>
    </section>
  `;
}

function renderPage() {
  if (!state.dashboard) {
    return;
  }

  const pageRenderers = {
    overview: renderOverviewPage,
    market: renderMarketPage,
    strategy: renderStrategyPage,
    backtest: renderBacktestPage,
    portfolio: renderPortfolioPage,
    execution: renderExecutionPage,
    risk: renderRiskPage,
    monitor: renderMonitorPage,
    settings: renderSettingsPage,
  };

  const renderer = pageRenderers[state.selectedPage] ?? renderOverviewPage;
  document.getElementById("page-content").innerHTML = renderer();
  if (state.selectedPage === "market") {
    renderChart();
  }
}

function renderChart() {
  const svg = document.getElementById("market-chart");
  const empty = document.getElementById("chart-empty");
  const metaGrid = document.getElementById("chart-meta-grid");
  if (!svg || !empty) {
    return;
  }
  const rawBars = state.chartFrame === "intraday" ? state.selectedIntradayBars ?? [] : state.selectedBars ?? [];
  if (metaGrid) {
    metaGrid.innerHTML = "";
  }

  if (state.chartFrame === "intraday") {
    if (!rawBars.length) {
      svg.innerHTML = "";
      empty.hidden = false;
      empty.textContent = "暂无可展示的真实分时数据";
      return;
    }
    empty.hidden = true;
    empty.textContent = "暂无可展示的真实日线数据";
    const width = 920;
    const height = 420;
    const padding = { top: 20, right: 28, bottom: 24, left: 18 };
    const priceAreaBottom = 290;
    const volumeAreaTop = 322;
    const volumeAreaBottom = 388;
    const values = rawBars.map((item) => Number(item.close));
    const volumes = rawBars.map((item) => Number(item.volume || 0));
    const max = Math.max(...values);
    const min = Math.min(...values);
    const volumeMax = Math.max(...volumes, 1);
    const range = max - min || 1;
    const x = (index) =>
      padding.left + (index * (width - padding.left - padding.right)) / Math.max(rawBars.length - 1, 1);
    const y = (value) => priceAreaBottom - ((value - min) / range) * (priceAreaBottom - padding.top);
    const volumeY = (value) => volumeAreaBottom - (value / volumeMax) * (volumeAreaBottom - volumeAreaTop);
    const line = values
      .map((value, index) => `${index === 0 ? "M" : "L"} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`)
      .join(" ");
    const area = `${line} L ${x(rawBars.length - 1).toFixed(1)} ${priceAreaBottom} L ${x(0).toFixed(1)} ${priceAreaBottom} Z`;
    const volumeBars = rawBars
      .map((item, index) => {
        const barX = x(index) - 1.5;
        const barY = volumeY(Number(item.volume || 0));
        const color = Number(item.close) >= Number(item.open) ? "#d84b45" : "#1fa774";
        return `<rect x="${barX}" y="${barY}" width="3" height="${Math.max(1, volumeAreaBottom - barY)}" fill="${color}" opacity="0.72" />`;
      })
      .join("");
    const labels = [rawBars[0], rawBars[Math.floor(rawBars.length / 2)], rawBars[rawBars.length - 1]]
      .filter(Boolean)
      .map((item, index, list) => {
        const labelX = index === 0 ? padding.left : index === list.length - 1 ? width - padding.right - 84 : width / 2 - 34;
        return `<text x="${labelX}" y="${height - 8}" fill="rgba(255,255,255,0.65)" font-size="11">${formatDateTimeLabel(item.timestamp)}</text>`;
      })
      .join("");
    const latest = rawBars[rawBars.length - 1];
    const previous = rawBars[rawBars.length - 2] ?? latest;
    const changePct = previous.close ? ((Number(latest.close) / Number(previous.close) - 1) * 100) : 0;
    if (metaGrid) {
      metaGrid.innerHTML = [
        { label: "最新", value: Number(latest.close).toFixed(2), cls: trendClass(changePct) },
        { label: "均价", value: (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2) },
        { label: "最高", value: max.toFixed(2) },
        { label: "最低", value: min.toFixed(2) },
        { label: "分时量", value: integer.format(Number(latest.volume || 0)) },
      ]
        .map(
          (item) => `
            <div class="chart-stat">
              <p class="eyebrow">${item.label}</p>
              <strong class="${item.cls ? `trend ${item.cls}` : "code"}">${item.value}</strong>
            </div>
          `,
        )
        .join("");
    }
    svg.innerHTML = `
      <defs>
        <linearGradient id="intradayFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="rgba(70,182,255,0.35)"></stop>
          <stop offset="100%" stop-color="rgba(70,182,255,0.02)"></stop>
        </linearGradient>
      </defs>
      ${volumeBars}
      <path d="${area}" fill="url(#intradayFill)"></path>
      <path d="${line}" fill="none" stroke="#46b6ff" stroke-width="2.2"></path>
      <line x1="${padding.left}" y1="${priceAreaBottom + 12}" x2="${width - padding.right}" y2="${priceAreaBottom + 12}" stroke="rgba(255,255,255,0.08)" />
      ${labels}
    `;
    return;
  }

  const bars = aggregateBars(rawBars, state.chartFrame);
  if (!bars.length) {
    svg.innerHTML = "";
    empty.hidden = false;
    empty.textContent = "暂无可展示的真实日线数据";
    return;
  }

  empty.textContent = "暂无可展示的真实日线数据";
  empty.hidden = true;
  const width = 920;
  const height = 420;
  const padding = { top: 18, right: 28, bottom: 24, left: 18 };
  const priceAreaBottom = 290;
  const volumeAreaTop = 322;
  const volumeAreaBottom = 388;
  const highs = bars.map((item) => Number(item.high));
  const lows = bars.map((item) => Number(item.low));
  const volumes = bars.map((item) => Number(item.volume || 0));
  const max = Math.max(...highs);
  const min = Math.min(...lows);
  const volumeMax = Math.max(...volumes, 1);
  const range = max - min || 1;
  const maConfigs = [
    { period: 5, color: "#f0b90b" },
    { period: 10, color: "#46b6ff" },
    { period: 20, color: "#f765b5" },
    { period: 60, color: "#7ce38b" },
  ];
  const bodyWidth = Math.max(4, Math.floor((width - padding.left - padding.right) / Math.max(bars.length * 1.8, 1)));
  const x = (index) =>
    padding.left + ((index + 0.5) * (width - padding.left - padding.right)) / Math.max(bars.length, 1);
  const y = (value) => priceAreaBottom - ((value - min) / range) * (priceAreaBottom - padding.top);
  const volumeY = (value) =>
    volumeAreaBottom - (value / volumeMax) * (volumeAreaBottom - volumeAreaTop);

  const grid = [0.25, 0.5, 0.75]
    .map((ratio) => {
      const lineY = padding.top + (priceAreaBottom - padding.top) * ratio;
      return `<line x1="${padding.left}" y1="${lineY}" x2="${width - padding.right}" y2="${lineY}" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 6" />`;
    })
    .join("");

  const candles = bars
    .map((item, index) => {
      const wickX = x(index);
      const openY = y(item.open);
      const closeY = y(item.close);
      const highY = y(item.high);
      const lowY = y(item.low);
      const rectY = Math.min(openY, closeY);
      const rectHeight = Math.max(2, Math.abs(closeY - openY));
      const color = item.close >= item.open ? "#d84b45" : "#1fa774";
      return `
        <line x1="${wickX}" y1="${highY}" x2="${wickX}" y2="${lowY}" stroke="${color}" stroke-width="1.5" />
        <rect x="${wickX - bodyWidth / 2}" y="${rectY}" width="${bodyWidth}" height="${rectHeight}" rx="1.5" fill="${color}" />
      `;
    })
    .join("");

  const maLines = maConfigs
    .map(({ period, color }) => {
      const values = movingAverageBars(bars, period);
      const path = values
        .map((value, index) => {
          if (!value) {
            return "";
          }
          return `${index === values.findIndex((item) => item) ? "M" : "L"} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`;
        })
        .filter(Boolean)
        .join(" ");
      return path ? `<path d="${path}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" />` : "";
    })
    .join("");

  const volumeBars = bars
    .map((item, index) => {
      const barX = x(index) - bodyWidth / 2;
      const barY = volumeY(Number(item.volume || 0));
      const color = item.close >= item.open ? "#d84b45" : "#1fa774";
      return `<rect x="${barX}" y="${barY}" width="${bodyWidth}" height="${Math.max(1, volumeAreaBottom - barY)}" fill="${color}" opacity="0.7" />`;
    })
    .join("");

  const labels = [bars[0], bars[Math.floor(bars.length / 2)], bars[bars.length - 1]]
    .filter(Boolean)
    .map((item, index, list) => {
      const labelX = index === 0 ? padding.left : index === list.length - 1 ? width - padding.right - 56 : width / 2 - 28;
      return `<text x="${labelX}" y="${height - 8}" fill="rgba(255,255,255,0.65)" font-size="11">${item.timestamp.slice(0, 10)}</text>`;
    })
    .join("");

  const latest = bars[bars.length - 1];
  const previous = bars[bars.length - 2] ?? latest;
  const changePct = previous.close ? ((Number(latest.close) / Number(previous.close) - 1) * 100) : 0;

  if (metaGrid) {
    metaGrid.innerHTML = [
      { label: "开", value: Number(latest.open).toFixed(2) },
      { label: "高", value: Number(latest.high).toFixed(2) },
      { label: "低", value: Number(latest.low).toFixed(2) },
      { label: "收", value: Number(latest.close).toFixed(2), cls: trendClass(changePct) },
      { label: "量", value: integer.format(Number(latest.volume || 0)) },
    ]
      .map(
        (item) => `
          <div class="chart-stat">
            <p class="eyebrow">${item.label}</p>
            <strong class="${item.cls ? `trend ${item.cls}` : "code"}">${item.value}</strong>
          </div>
        `,
      )
      .join("");
  }

  svg.innerHTML = `
    ${grid}
    <line x1="${padding.left}" y1="${priceAreaBottom + 12}" x2="${width - padding.right}" y2="${priceAreaBottom + 12}" stroke="rgba(255,255,255,0.08)" />
    ${volumeBars}
    ${candles}
    ${maLines}
    ${labels}
  `;
}

async function loadBars(symbol) {
  const fetchBars = async () => {
    const response = await fetch(`/api/stocks/${symbol}/bars?limit=240`);
    if (!response.ok) {
      return null;
    }
    const payload = await response.json();
    return payload.bars ?? [];
  };

  try {
    let bars = await fetchBars();
    if (!bars?.length) {
      await fetch(`/api/stocks/${symbol}/sync`, { method: "POST" }).catch(() => null);
      bars = await fetchBars();
    }
    state.selectedBars = bars ?? [];
  } catch (error) {
    state.selectedBars = [];
  }
  renderChart();
}

async function loadIntraday(symbol) {
  try {
    const response = await fetch(`/api/stocks/${symbol}/intraday?period=1&limit=240`);
    if (!response.ok) {
      state.selectedIntradayBars = [];
      renderChart();
      return;
    }
    const payload = await response.json();
    state.selectedIntradayBars = payload.bars ?? [];
  } catch (error) {
    state.selectedIntradayBars = [];
  }
  renderChart();
}

async function loadMonitor() {
  const requests = [
    fetchJson("/api/monitor/jobs"),
    fetchJson("/api/monitor/job-runs"),
    fetchJson("/api/monitor/stale-data"),
    fetchJson("/api/monitor/scheduler"),
  ];
  const [jobs, jobRuns, staleData, scheduler] = await Promise.all(requests);
  state.monitor = { jobs, jobRuns, staleData, scheduler };
}

async function loadFrontendData(symbol) {
  const requests = [
    fetchJson("/api/market-overview"),
    fetchJson("/api/strategies"),
    fetchJson("/api/backtests"),
    fetchJson("/api/orders"),
    fetchJson("/api/fills"),
    fetchJson("/api/portfolio/snapshots"),
    fetchJson("/api/risk/events"),
    fetchJson("/api/settings"),
    fetchJson(`/api/research-notes?symbol=${encodeURIComponent(symbol)}&limit=5`),
  ];
  const [marketOverview, strategies, backtests, orders, fills, snapshots, riskEvents, settings, researchNotes] =
    await Promise.all(requests);
  state.marketOverview = marketOverview;
  state.strategies = strategies;
  state.backtests = backtests;
  state.execution = { orders, fills, snapshots };
  state.risk = { events: riskEvents };
  state.settings = settings;
  state.research = { notes: researchNotes };
}

function syncSelectedSymbol() {
  const quote = selectedQuote();
  if (!quote) {
    return;
  }

  fetch(`/api/stocks/${quote.symbol}/sync`, { method: "POST" })
    .then((response) => response.json())
    .then(() => Promise.all([loadBars(quote.symbol), loadIntraday(quote.symbol)]))
    .catch(() => null);
}

async function searchSymbol(query) {
  const response = await fetch(`/api/securities/search?q=${encodeURIComponent(query)}`);
  if (!response.ok) {
    return [];
  }
  const payload = await response.json();
  return payload.items ?? [];
}

async function selectSymbolFromInput() {
  const input = document.getElementById("symbol-search");
  const query = input.value.trim();
  if (!query) {
    return;
  }

  const exact = watchlistItems().find((item) => item.symbol === query || item.name === query);
  if (exact) {
    state.selectedSymbol = exact.symbol;
    await loadFrontendData(exact.symbol);
    renderSelectedSymbolCard();
    await Promise.all([loadBars(exact.symbol), loadIntraday(exact.symbol)]);
    return;
  }

  const results = await searchSymbol(query);
  if (results.length) {
    state.selectedSymbol = results[0].symbol;
    await loadFrontendData(results[0].symbol);
    document.getElementById("selected-symbol-title").textContent = `${results[0].name} · ${results[0].symbol}`;
    renderSelectedSymbolCard();
    await Promise.all([loadBars(results[0].symbol), loadIntraday(results[0].symbol)]);
  }
}

async function addWatchlist() {
  const symbolInput = document.getElementById("watchlist-symbol");
  const strategyInput = document.getElementById("watchlist-strategy");
  const feedback = document.getElementById("watchlist-feedback");
  const symbol = symbolInput.value.trim();
  const strategy = strategyInput.value.trim() || "新加入观察";
  if (!symbol) {
    feedback.textContent = "请输入股票代码或名称。";
    return;
  }
  try {
    const response = await fetch("/api/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol, strategy }),
    });
    const payload = await response.json();
    if (!response.ok) {
      feedback.textContent = payload.detail || payload.reason || "加入观察池失败。";
      return;
    }
    feedback.textContent = `${payload.item?.symbol ?? symbol} 已加入跟踪股票。`;
    symbolInput.value = "";
    strategyInput.value = "";
    await loadDashboard();
  } catch (error) {
    feedback.textContent = "加入观察池失败，请稍后重试。";
  }
}

async function submitTrade(side) {
  const feedback = document.getElementById("trade-feedback");
  const quantityInput = document.getElementById("trade-quantity");
  const quantity = Number(quantityInput.value || 0);
  if (!state.selectedSymbol) {
    feedback.textContent = "请先选择股票。";
    return;
  }
  if (!quantity || quantity <= 0) {
    feedback.textContent = "请输入有效数量。";
    return;
  }
  try {
    const response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ symbol: state.selectedSymbol, side, quantity }),
    });
    const payload = await response.json();
    if (!response.ok) {
      feedback.textContent = payload.detail || payload.reason || "下单失败。";
      return;
    }
    feedback.textContent = `${side} ${state.selectedSymbol} ${integer.format(quantity)} 股已写入 paper trading。`;
    await Promise.all([loadFrontendData(state.selectedSymbol), loadBars(state.selectedSymbol), loadIntraday(state.selectedSymbol)]);
    renderSelectedSymbolCard();
    renderPage();
  } catch (error) {
    feedback.textContent = "下单失败，请稍后重试。";
  }
}

async function saveAccountProfile() {
  const totalAssets = Number(document.getElementById("account-total-assets")?.value || 0);
  const availableCash = Number(document.getElementById("account-available-cash")?.value || 0);
  const marketValue = Number(document.getElementById("account-market-value")?.value || 0);
  const feedback = document.getElementById("account-profile-feedback");
  if (!totalAssets || totalAssets <= 0) {
    feedback.textContent = "总资产必须大于 0。";
    return;
  }
  if (availableCash + marketValue > totalAssets + 0.01) {
    feedback.textContent = "可用现金 + 持仓市值不能大于总资产。";
    return;
  }
  try {
    const response = await fetch("/api/workspace/account-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        total_assets: totalAssets,
        available_cash: availableCash,
        market_value: marketValue,
      }),
    });
    const payload = await response.json();
    if (!response.ok) {
      feedback.textContent = payload.detail || "保存账户配置失败。";
      return;
    }
    feedback.textContent = "账户配置已保存，首页总资产与仓位会按这里的值重算。";
    await loadDashboard();
    state.selectedPage = "settings";
    renderNav();
    renderPage();
  } catch (error) {
    feedback.textContent = "保存账户配置失败，请稍后重试。";
  }
}

async function loadDashboard() {
  const response = await fetch("/api/dashboard");
  state.dashboard = await response.json();
  state.selectedSymbol = state.dashboard.pages.market.selected_symbol ?? state.selectedSymbol;
  await Promise.all([loadMonitor(), loadFrontendData(state.selectedSymbol)]);
  renderNav();
  renderMarketStrip();
  renderSidebarMeta();
  renderPage();
  renderSelectedSymbolCard();
  await Promise.all([loadBars(state.selectedSymbol), loadIntraday(state.selectedSymbol)]);
}

function attachEvents() {
  document.getElementById("nav-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button) {
      return;
    }
    state.selectedPage = button.dataset.page;
    renderNav();
    renderPage();
  });

  document.getElementById("page-content").addEventListener("click", async (event) => {
    const frameButton = event.target.closest("[data-chart-frame]");
    if (frameButton) {
      state.chartFrame = frameButton.dataset.chartFrame;
      if (state.chartFrame === "intraday" && !state.selectedIntradayBars.length) {
        await loadIntraday(state.selectedSymbol);
      }
      renderPage();
      return;
    }
    const button = event.target.closest("[data-symbol]");
    if (!button) {
      return;
    }
    state.selectedPage = "market";
    state.selectedSymbol = button.dataset.symbol;
    await loadFrontendData(state.selectedSymbol);
    renderNav();
    renderPage();
    renderSelectedSymbolCard();
    await Promise.all([loadBars(state.selectedSymbol), loadIntraday(state.selectedSymbol)]);
  });

  document.getElementById("refresh-button").addEventListener("click", () => loadDashboard());
  document.getElementById("quick-sync").addEventListener("click", () => syncSelectedSymbol());
  document.getElementById("quick-backtest").addEventListener("click", () => {
    state.selectedPage = "backtest";
    renderNav();
    renderPage();
  });

  document.getElementById("symbol-search").addEventListener("keydown", async (event) => {
    if (event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    await selectSymbolFromInput();
  });
  document.getElementById("add-watchlist-button").addEventListener("click", () => addWatchlist());
  document.getElementById("watchlist-symbol").addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      await addWatchlist();
    }
  });
  document.querySelectorAll("[data-trade-side]").forEach((button) => {
    button.addEventListener("click", () => submitTrade(button.dataset.tradeSide));
  });
  document.getElementById("page-content").addEventListener("click", async (event) => {
    const saveAccount = event.target.closest("#save-account-profile");
    if (saveAccount) {
      await saveAccountProfile();
    }
  });
}

attachEvents();
loadDashboard();
