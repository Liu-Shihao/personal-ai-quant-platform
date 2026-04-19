# Personal AI Quant Platform UI / UX Design Baseline

## 1. Purpose

This document defines the product-facing UI and interaction design baseline for the platform. Visual inspiration comes from the existing [DESIGN.md](/Users/liushihao/Downloads/Projects/personal-ai-quant-platform/DESIGN.md), but this file translates that inspiration into concrete application rules for a personal A-share quant terminal.

## 2. Design Direction

The product should feel like a personal professional trading workbench:

- serious
- data-dense
- calm under pressure
- locally controlled
- more terminal than marketing site

The UI should look capable without becoming visually noisy. The user's attention should go first to:

- account state
- market state
- risk state
- strategy state
- actionability

## 3. Market Convention Rules

These rules are mandatory.

- K-line and price movement colors follow A-share convention.
- Red means price up.
- Green means price down.
- Neutral or flat values use gray or muted text.
- Chinese labels should be used for core trading views where appropriate.

Suggested semantic palette:

- Up / rise: `#D84B45`
- Down / fall: `#1FA774`
- Neutral: `#8A9099`
- Warning: `#F0B90B`
- Danger / hard risk: `#C53B32`

## 4. Product Layout Model

The application uses a three-part shell:

- left sidebar navigation
- top context bar
- central workspace

Optional:

- right detail panel for AI summary, risk hints, or trade details
- bottom split panel for orders, fills, logs, and diagnostics

## 5. Stable Navigation

Top-level menu:

- 总览
- 市场
- 策略
- 回测
- 组合
- 交易
- 风险
- 监控
- 设置

Navigation design rules:

- menu names must remain stable across iterations
- one menu item equals one responsibility domain
- avoid mixing page names with widget names
- active page state must be visually obvious

## 6. Page Responsibilities

### 6.1 总览

Used for:

- today's account status
- key strategy status
- latest risk and sync information

Recommended modules:

- account summary cards
- equity curve
- strategy summary table
- latest alerts
- today's scheduled jobs
- recent activity feed

### 6.2 市场

Used for:

- watchlist browsing
- security search
- index overview
- single security inspection

Recommended layout:

- left: watchlist and indices
- center: K-line, volume, metrics
- right: news, AI summary, signal notes, order shortcut

### 6.3 策略

Used for:

- viewing strategy library and signal status

Recommended layout:

- strategy cards or list table
- parameter summary
- latest signal
- applicable symbols or universe
- quick link to backtest

### 6.4 回测

Used for:

- running and reviewing backtests

Recommended layout:

- top parameter form
- middle chart area for equity and drawdown
- lower metrics, trades, and comparison tables

### 6.5 组合

Used for:

- position and account analytics

Recommended layout:

- asset summary
- holdings table
- PnL decomposition
- exposure view

### 6.6 交易

Used for:

- paper order entry and execution review

Recommended layout:

- order entry panel
- order table
- fill table
- account buying power summary

### 6.7 风险

Used for:

- risk limits and breach visibility

Recommended layout:

- limit cards
- risk gauges
- rejection log
- drawdown and exposure chart

### 6.8 监控

Used for:

- scheduler and data health

Recommended layout:

- latest sync table
- ingestion job status
- failed jobs
- stale symbols
- system logs

### 6.9 设置

Used for:

- environment and behavior configuration

Recommended layout:

- DSN and provider settings
- schedule settings
- paper/live mode
- default watchlists and UI preferences

## 7. Visual System

### 7.1 Visual Character

Use the existing dark-light professional trading aesthetic from `DESIGN.md`, but adapted to a workstation product instead of a landing page.

Visual intent:

- dark shell for immersion
- high-contrast content panels
- restrained yellow accent for primary actions
- red/green reserved for market meaning

### 7.2 Core Color Roles

Recommended roles:

- App background: `#111318`
- Sidebar background: `#161A22`
- Primary panel: `#1C212B`
- Elevated panel: `#232A36`
- Border: `#2F3744`
- Primary text: `#E8EDF5`
- Secondary text: `#9AA4B2`
- Accent yellow: `#F0B90B`
- Focus blue: `#1EAEDB`
- Price up red: `#D84B45`
- Price down green: `#1FA774`

### 7.3 Typography

Typography should optimize for numbers and scanning speed.

Guidelines:

- use a clean sans-serif family with strong numeral readability
- ensure tabular numerals for prices, PnL, and volumes
- large numbers should be denser than marketing headline styles
- Chinese UI labels should be concise and consistent

Recommended hierarchy:

- Page title: 24-28px
- Section title: 18-20px
- Card metric: 24-32px
- Standard body: 13-15px
- Table text: 12-14px
- Micro label: 11-12px

## 8. Core Components

### 8.1 Summary Cards

Used for:

- net asset value
- daily PnL
- position ratio
- latest sync
- active strategies

Rules:

- one dominant number
- one short label
- one supporting delta or status

### 8.2 Tables

Tables are central to the product.

Must support:

- sticky headers where useful
- right-aligned numeric columns
- red/green value coloring
- compact row density
- clear selected row state

### 8.3 K-Line Chart

Must include:

- candlesticks
- volume bars
- last price marker
- hover tooltip
- time-range switching

Preferred additions:

- MA5 / MA10 / MA20
- turnover or amount
- strategy signal markers

### 8.4 Status Badges

Used for:

- strategy status
- sync status
- risk state
- order state

State examples:

- `运行中`
- `研究中`
- `已暂停`
- `成功`
- `失败`
- `预警`

### 8.5 Bottom Detail Tabs

Useful for:

- 持仓
- 委托
- 成交
- 日志
- 资讯

This pattern is appropriate for market and execution-heavy pages.

## 9. Interaction Principles

- The primary page should answer "what needs attention now?"
- Common actions must be reachable within one or two clicks.
- Search should be globally accessible from the top bar.
- Risk and failure states should never be visually subtle.
- Tooltips should explain strategy and risk concepts briefly.

## 10. Responsive Behavior

Desktop is the primary target.

Desktop behavior:

- preserve multi-panel workspace
- prioritize data density and fast switching

Mobile or narrow width fallback:

- collapse left nav
- stack cards vertically
- move side panels below the chart
- keep market monitoring readable, but do not force full desktop parity for MVP

## 11. AI Assistant Placement

AI should appear as a helper panel, not the center of the product.

Good use cases:

- summarize recent news
- explain why a strategy generated a signal
- summarize daily review
- explain abnormal risk or sync events

Bad use cases:

- placing trades without visible human confirmation
- hiding source data behind narrative text only

## 12. UX Anti-Patterns to Avoid

- changing page names casually between iterations
- using marketing-landing layouts for the app shell
- using green-up red-down crypto conventions
- overusing yellow as if it were a semantic gain color
- oversized cards with too little information density
- burying risk state below decorative widgets

## 13. Initial MVP Screen Blueprint

Recommended first-screen priority:

1. 左侧菜单
2. 顶部搜索和全局状态
3. 账户关键指标
4. 市场主视图或策略主视图
5. 风险与同步状态
6. 底部持仓 / 委托 / 资讯面板

## 14. Design Governance

All future UI changes should be evaluated against these questions:

- does this strengthen the operator workflow?
- does this keep page responsibility clear?
- does this respect A-share visual conventions?
- does this increase decision clarity rather than decoration?
- does this align with `spec.md` page structure?
