# Worklog & Application Status (`worklog.md`)

**Last Updated**: 2026-12-28
**Application**: Sales Growth Analyzer
**Status**: Healthy (branch `main`) — `tsc --noEmit`, Vitest (`110/110` across 11 files), `npm run build` (`8.67s`), `npm run convert` / `checkTotals` (`RESULT: PASS (28 checks)`), and `npm run convert-bricks` (`704` bricks, `684/684` sales brick match) all pass with zero errors.

---

## 1. Summary of Recent Improvements

### 1.1 Phase 1: Bug Fixes & Design Alignment (2026-10-25)
- **Tailwind Class Corrections**: Replaced invalid `w-68` with `w-72` in `Sidebar.tsx`, and replaced invalid `py-0.2` with `py-0.5` in `Sidebar.tsx` and `Filters.tsx`.
- **Merge Conflict Resolution**: Cleaned up leftover merge conflict markers in `README.md` and normalized documentation references.
- **Color-Blind-Safe Growth Palette**: Made the Okabe-Ito `up` (`#0072B2`) and `down` (`#D55E00`) palette in `tailwind.config.js` the single source of truth. Exposed tokens as CSS custom properties (`--color-up`, `--color-down`) and wired them into UI badges, table progress bars, and Recharts fills.
- **Visual Feedback on Analysis**: Exposed store's `analyzing` state via an indeterminate progress bar on `TopBar.tsx` and a dimmed transition overlay on the active table container during recalculation.

### 1.2 Phase 2: React Performance & State Architecture (2026-10-25)
- **Zustand Selectors & Shallow Comparison**: Wrapped all store subscriptions across components with granular selectors and `useShallow`. Isolates changes to search text, collapse state, and chart modes from triggering table re-renders.
- **Memoized Table Rows**: Extracted `LevelTableRow` in `LevelTable.tsx` into a `React.memo` component with stable primitive props and memoized callbacks (`toggle`, `handleFilter`).
- **Concurrent React 18 Primitives**: Implemented `useDeferredValue` for table filtering and `useTransition` for filter and period updates.
- **Code-Splitting & Lazy Loading**: Split charts and analytical sections via `React.lazy` and `Suspense` with skeleton loaders.
- **Error Boundaries**: Wrapped each chart and level table with `ErrorBoundary.tsx` to provide graceful retry cards on render exceptions.
- **URL Hash Synchronization via `useSyncExternalStore`**: Built `src/lib/hashState.ts` providing bidirectional URL hash sync validated against `DatasetMeta` on load.
- **Worker Cancellation**: Added cancellation RPC in `workerClient.ts` and `data.worker.ts` so superseded analysis requests are aborted in-flight and skipped.

### 1.3 Phase 3: Accessibility & Responsive UI (2026-10-25)
- **Accessible Table Row Expansion**: Replaced chevron icons with accessible `<button aria-expanded aria-controls aria-label>`, added `aria-sort` on sortable `<th>` headers, and set `aria-rowcount`/`aria-rowindex` on virtualized tables.
- **280px Chart Height & Empty States**: Increased chart containers to `h-[280px]` and replaced `return null` with empty-state placeholder cards.
- **Sticky In-Page Jump Bar**: Implemented `TableJumpBar.tsx` for one-click smooth scrolling between visual sections and stacked level tables.
- **KPI Cards Sparkline**: Added a zero-dependency SVG monthly CY-vs-PY sparkline and removed the static `(CY − PY) / |PY|` caption.

### 1.4 Brick Level Table Removal (2026-10-25)
- Removed the Brick table from the main dashboard stacked tables view and the jump bar per user request.
- Preserved Brick computation in the worker and customer attributes so Brick CY and historical `+N` badges on the Customer table continue functioning seamlessly.

### 1.5 Table & KPI Card Refinements (2026-10-25)
- **Distributor Level Exclusion**: Added `EXCLUDED_DISTRIBUTORS = ['Ezaby', 'Ezzaby']` in `src/lib/config.ts` and filtered `Ezaby` out of `levels.distributor` in `src/lib/aggregate.ts` (since its figures are already illustrated in the SubType level table), while computing each table's footer total directly from its displayed rows (`sumRows(rowList)`).
- **Customer Level Column Cleanup**: Removed the `Customer ID` column from the Customer level table UI in `src/components/LevelTable.tsx` to give more horizontal space to Customer Name, Brick (CY), SubType, and metric columns.
- **3-Column KPI Cards Layout**: Removed the standalone Prior Period KPI card in `src/components/KpiCards.tsx`, displayed the Prior Period figure in the metadata line under the Current Period figure, and aligned the 3 KPI cards side-by-side (`sm:grid-cols-3`).

### 1.6 Phase 4 & Phase 5: Analytical Decomposition & Visual Insights Suite (2026-10-25)
- **Shared Color Palette (`src/lib/palette.ts` & `tailwind.config.js`)**:
  - Exposed `--color-up-vivid` and `--color-down-vivid` on `:root` alongside `--color-up`, `--color-up-light`, `--color-down`, `--color-down-light`.
  - Created `src/lib/palette.ts` exporting `SHARED_PALETTE`, `STATUS_LABEL`, `statusColor(status, isDark)`, `growthScaleStyle(growth, isDark)`, `contribPpScaleStyle(pp, isDark)`, and `treemapFillColor(growth, isDark)`.
- **Phase 4 Metrics & Single-Pass Worker Aggregation (`src/lib/metrics.ts` & `src/lib/aggregate.ts`)**:
  - Added pure helpers `unitPrice`, `shareOfTotal`, `contributionPp`, `priceVolumeRow`, and `decomposePriceVolume` in `src/lib/metrics.ts`.
  - Extended single-pass `analyze(ds, query)` in `src/lib/aggregate.ts` to accumulate `territoryMonths` (`TerritoryMonthRow[]`) and `itemAcc` (`Item` level), returning `territoryMonths` and `insights: AnalysisInsights` (`pvmSummary`, `levelPvmSummary`, and `byLevel` across `subtype`, `distributor`, `territory`, `brick`, `item`).
  - Added `fmtPrice` and `fmtSignedPrice` in `src/lib/format.ts`.
- **Visual Analytics + Cross-Cutting Accessibility (`Chart / Table` toggle, `sr-only` summary, dark mode, formatted tooltips via `format.ts`, and empty state with filter reset)**:
  - **Bubble Scatter (`src/components/BubbleScatterChart.tsx`)**: Plots `x = PY`, `y = YoY %`, `size = CY`, and `color = status`; clicking a bubble adds a cross-filter drill chip (`addDrillRow`). Removed the redundant `Drill` column from its table toggle view for cleaner presentation.
  - **CY Value Treemap Colored by Growth (`src/components/CyTreemap.tsx`)**: Recharts `Treemap` sized by `CY Value` and colored by `YoY Value Growth %` from the shared palette (`treemapFillColor`), with level selector and click-to-drill tiles.
  - **Upgraded `MonthChart` to `ComposedChart` (`src/components/MonthChart.tsx`)**: Primary left Y-axis with `PY` / `CY` bars plus a secondary right Y-axis with a `YoY Growth %` line overlay, plus `Chart / Table` toggle on both `MonthChart.tsx` and `GrowthChart.tsx`.

### 1.7 Item-to-Line Reallocation & PY-Only Unallocated Item Removal (2026-10-25)
- **Latest CY Period Item Attribution (`src/lib/aggregate.ts`)**:
  - Added `computeItemAllocations` inside `prepare(ds)` so every row of an `Item` (across both PY and CY) is attributed to the `Line` and `Brand` recorded in that item's latest period in the Current Year (`202609` Sep 2026 first, falling back to `202608`/`202607` if the item had CY activity in Jul/Aug 2026 but no Sep invoice).
  - For example, `Ampofer 100 mg 5 Amp` (which was in `Capital 1` in PY and moved to `Capital 3` in CY) now has all of its PY and CY rows attributed to `Capital 3`.
- **Global Removal of Unallocated PY-Only Items (`src/lib/aggregate.ts`)**:
  - Items that exist only in PY (`2025`) and have no allocation to any Line in CY (`2026`) receive `lineOfItem[it] = -1`, have their rows excluded (`tx[i] = 0`) from all aggregations, and are omitted from `buildMeta(ds)` (`meta.products`, `brandOptions`, `itemOptions`).
  - Ensures that the sum of the 9 Lines reconciles 100% with the `All Lines` total.

### 1.8 Sidebar Removal, Visual Insights Streamlining & Outside-End Data Labels (2026-10-25)
- **Sidebar Removal (`src/pages/Dashboard.tsx`, `src/components/TopBar.tsx`)**:
  - Removed `src/components/Sidebar.tsx` and the mobile drawer trigger in `TopBar.tsx`, expanding the main report to full viewport width without requiring any Sales Line selection while preserving `computeItemAllocations` in `src/lib/aggregate.ts`.
- **Visual Insights Streamlining (`src/pages/Dashboard.tsx`)**:
  - Removed `TerritoryHeatmap.tsx` and `ContributionPriceVolume.tsx` from the dashboard, keeping the collapsible **Visual Insights** section (`#section-insights`) focused on the 2-column grid of **PY vs YoY % Bubble Scatter** (`BubbleScatterChart.tsx`) and **CY Value Treemap** (`CyTreemap.tsx`).
- **Outside-End Data Labels (`src/components/GrowthChart.tsx`, `src/components/MonthChart.tsx`)**:
  - Added Recharts `<LabelList>` outside the end of each horizontal bar in `GrowthChart.tsx` showing `fmtGrowth(d.growth)` with positive/negative positioning and 15% X-axis headroom.
  - Added `<LabelList position="top">` on `PY` and `CY` bars in `MonthChart.tsx` showing compact values (`fmtCompact(val)`) with 16% Y-axis headroom.

### 1.9 Product-Focused Filter Bar & Level Table Excel Export (2026-10-27)
- **Product-Focused Filter Bar (`src/components/Filters.tsx`)**:
  - Simplified `Filters.tsx` into a clean 2-step **Product Filters** bar (**1. Brand** → **2. Item**) with searchable multi-select dropdowns and active filter count/reset, while keeping channel/market/entity cross-filtering (`SubType`, `Chain`, `Distributor`, `Territory`, `Brick`, `Customer`, `Item`) in `DrillChips.tsx`.
- **Excel Export (`src/lib/exportExcel.ts`, `src/lib/exportExcel.test.ts`, `src/components/LevelTable.tsx`)**:
  - Built `exportLevelTableToExcel` and `saveWorkbook` in `src/lib/exportExcel.ts` (using SheetJS `xlsx`) and added an **`Export to Excel`** button on every `LevelTable` header (accessible even when the table is collapsed).
  - Exports visible rows, any expanded `Chain` and `Item` child rows with indentation and `Type`/`Brand` columns, Excel number/percentage formats (`#,##0`, `+#,##0;-#,##0;0`, `+0.0%;-0.0%;0.0%`, `+0.00"%";-0.00"%";0.00"%"`), auto-computed column widths, and a summary Total row.

### 1.10 Dedicated `Chains` Level Table & `EXPANDABLE_SUBTYPES` Refinement (2026-10-28)
- **5th Stacked Level Table — `Chains` (`src/lib/aggregate.ts`, `src/components/LevelTable.tsx`, `src/components/TableJumpBar.tsx`, `src/pages/Dashboard.tsx`)**:
  - Added `chain` (`Chains`) to `LEVELS` and `TABLE_LEVELS = ['subtype', 'distributor', 'chain', 'territory', 'customer']` so 5 stacked level tables are rendered on the dashboard.
  - Filtered empty, `(Unassigned)`, and `(Unassigned / Independent)` chain labels out of `levels.chain` so the `Chains` table lists only named pharmacy chains, with full inline **Item** breakdown expansion and a purple/pink visual theme.
  - Added the `Chains` quick-jump pill to `TableJumpBar.tsx` (`Visual insights + 5 levels stacked`).
- **`EXPANDABLE_SUBTYPES = ['Chain']` (`src/lib/config.ts`, `src/lib/acceptance.test.ts`)**:
  - Updated `EXPANDABLE_SUBTYPES` from `['Chain', 'Private']` to `['Chain']` so only the `Chain` row on the `SubType` table expands into per-chain children (`Private` no longer expands into chains).

### 1.11 Growth Drivers Story Section, LevelTable `Contrib. %` Column & Concentration Chips (2026-10-28 / 2026-10-29)
- **Sortable `Contrib. %` Column on Every `LevelTable` (`src/components/LevelTable.tsx`, `src/lib/aggregate.ts`, `src/lib/exportExcel.ts`, `src/lib/format.ts`)**:
  - Updated `byLevel.distributor` in `src/lib/aggregate.ts` so `contributionPp` across all levels uses the portfolio report total (`totals.pyV` / `totals.pyQ`) as denominator.
  - Added a sortable `'Contrib. %'` (`sortBy: 'contribPp'`, formatted via `fmtPp` with `%` suffix) column to `LevelTable.tsx` with a diverging inline magnitude bar anchored at center (`left: 50%`, colored via `--color-up` / `--color-down`), pinned footer reconciliation (`sumRows(rowList)`), and `'Contrib. %'` column in `exportLevelTableToExcel`.
- **Growth Drivers Narrative, Bridge Waterfall & Top-5 Strip (`src/lib/insights.ts`, `src/components/GrowthDrivers.tsx`)**:
  - Created pure narrative and waterfall engine `src/lib/insights.ts` implementing `buildHeadline` (6 deterministic edge cases), `buildWaterfall` (with `WATERFALL_TOP_N = 8`, residual absorption for excluded distributors so `PY_total + ΣΔ === CY_total` always holds, and `console.assert` invariant check), `rankDrivers`, and `growthConcentration`.
  - Built lazy-loaded `src/components/GrowthDrivers.tsx` (`#section-drivers`, placed directly below `KpiCards`) featuring a segmented level selector (`SubType`, `Distributor`, `Territory`, `Item` persisted in hash `dlv=`), Chart/Table toggle, `sr-only` narrative summary, horizontal Recharts bridge waterfall (`[0, base]` transparent spacer + `[base, top]` colored delta bar), and clickable Top-5 Contributors / Top-5 Detractors strips.
- **Growth Concentration & Single-Entity Dominance Chips (`src/components/GrowthDrivers.tsx`, `src/lib/insights.ts`)**:
  - Computed `topPosShare1`, `topPosShare5`, `topNegShare1`, `topNegShare5`, and `dominance` (`max(Δ_i) / ΣposΔ > 0.5`) in `growthConcentration` and rendered compact stat chips + dominance warning pill below the headline banner.

### 1.12 Customer Dynamics — Retention KPI Strip with Interactive Formula Tooltips, Cohort Bridge & Defector Watchlist (2026-10-28 / 2026-10-29)
- **Customer Lifecycle & Retention Engine (`src/lib/metrics.ts`, `src/lib/aggregate.ts`)**:
  - Added `classifyCustomerSegment` (`GROWTH_BAND = 0.05`: `new`, `growing`, `stable`, `declining`, `lost`) and `computeCustomerInsights` in `src/lib/metrics.ts`, precomputing both `value` and `units` views in `result.customerInsights` (`active`, `nrr`, `grr`, `churnRate`, `contractionRate`, `expansionRate`, `newRate`, `avgPerActive`, `segments`).
  - Guaranteed exact retention identity `GRR + ContractionRate + ChurnRate === 1` (`|1 - (grr + contractionRate + churnRate)| < 1e-9`) and `Σ segment.delta === totals.cy - totals.py`.
- **Customer Dynamics Panel & KPI Info Tooltips (`src/components/CustomerDynamics.tsx`)**:
  - Placed `#section-customer-dynamics` directly above the Customer `LevelTable` (and added `Drivers` and `Customer Dynamics` pills to `TableJumpBar.tsx`).
  - Rendered a 6-card retention KPI strip (`Active Customers`, `Avg / Active (Value / Units)`, `Net Retention (NRR)`, `Gross Retention (GRR)`, `Lost Churn Rate`, and `New-Business Rate`), where each card includes an accessible **`KpiInfoTooltip`** (`i` icon button + hover/focus popover) displaying its plain-English definition and exact calculation formula (`How it's calculated`).
  - Built an interactive 5-row lifecycle breakdown table (`New`, `Growing (>+5%)`, `Stable (±5%)`, `Declining (<-5%)`, `Lost`) with `Contrib. %` that filters the Customer `LevelTable` and scrolls smoothly to `#table-customer`.
  - Built a Top-10 Lost Customers **Defector Watchlist** with inline `analyzeItems` PY product expansion, one-click customer drill filter button, and `.xlsx` export (`exportDefectorWatchlistToExcel`).

### 1.13 Returns-Rate Tracking & Flags + HPG Brand Logo in Header (2026-10-28 / 2026-10-29)
- **Single-Pass Gross & Returns Tracking (`src/lib/aggregate.ts`, `src/lib/metrics.ts`, `src/components/LevelTable.tsx`, `src/lib/exportExcel.ts`)**:
  - Extended `analyze()` and `analyzeItems()` in `src/lib/aggregate.ts` to accumulate `gross: Sums` (`TransactionType === 'Sales'`) on every `GroupRow` and `grossTotals: Sums` on `AnalysisResult` in the same typed-array pass without adding extra loops.
  - Added `deriveReturnsSums`, `returnsRatePct`, and `isReturnsFlagged` (`RETURNS_FLAG_FACTOR = 1.5`, `RETURNS_MIN_GROSS = 10_000`) in `src/lib/metrics.ts`.
  - Added a portfolio returns-rate chip (`Returns rate: X.X% (PY Y.Y%)`, highlighted when `> 1.25×` PY rate) to `GrowthDrivers.tsx`.
  - Added a `"Show returns"` toolbar checkbox (`ret=1` in URL hash) on every `LevelTable` that reveals a sortable `'Returns %'` column with a warning badge when a row's returns rate exceeds `1.5×` the portfolio rate and `CY Gross ≥ 10,000 EGP`, plus `CY Gross`, `CY Returns`, and `Returns %` columns in `exportLevelTableToExcel`.
- **HPG Brand Logo in Header (`public/hpg-logo.jpg`, `src/components/TopBar.tsx`)**:
  - Copied the official **HPG (Hefny Pharma Group)** logo into `public/hpg-logo.jpg` and integrated it into the left brand section of `TopBar.tsx`.

### 1.14 Product × Customer-Segment Exposure Matrix & Customer-Behavior Growth Decomposition (2026-11-05)
- **Single-Pass Item × Customer Accumulation & Product-Side Math (`src/lib/metrics.ts`, `src/lib/aggregate.ts`)**:
  - Extended the single-pass `analyze()` loop in `src/lib/aggregate.ts` to populate a sparse `itemCustMap` (`item * nCust + cust → Sums`), followed by a post-loop finalisation step (`buildProductExposure`) over that map (for both `value` and `units` metrics) that rolls Item breakdowns up to `Brand` (`p.itemBrand`) and `Line` (`p.itemLine`).
  - Added pure helpers `buildProductSegmentBreakdown`, `decomposeCustomerBehavior`, `mergeCustomerBehaviorRows`, and `buildProductBehaviorWaterfall` in `src/lib/metrics.ts`.
  - **Enhancement 1 (Exposure Matrix)**: For each `Item`, `Brand`, and `Line`, buckets each `(product, customer)` pair into the customer's overall lifecycle segment (`New`, `Growing`, `Stable`, `Declining`, `Lost`) and computes signed percentage-point contributions (`segment Δ ÷ |product PY| × 100`), guaranteeing `Σ segments.delta === product.totals.delta` and `Σ signed segment pp === product YoY %`.
  - **Enhancement 2 (Customer-Behavior Decomposition)**: Decomposes each item's YoY Δ across its own customers into `newCustomerEffect + expansionEffect + contractionEffect + lostCustomerEffect === totalDelta` (`PY → +New → +Expansion → −Contraction → −Lost → CY`), and sums item-level effects up to Brand and Line.
- **Interactive `ProductCustomerExposure` Component & Shared `KpiInfoTooltip` (`src/components/ProductCustomerExposure.tsx`, `src/components/KpiInfoTooltip.tsx`, `src/pages/Dashboard.tsx`)**:
  - Extracted `KpiInfoTooltip` into `src/components/KpiInfoTooltip.tsx` and reused it across `CustomerDynamics.tsx` and `ProductCustomerExposure.tsx`.
  - Lazy-loaded `ProductCustomerExposure.tsx` inside `#section-customer-dynamics` directly below `CustomerDynamics.tsx` with `Item` / `Brand` / `Line` level selector (`pel=`), quick-view chips (`All`, `Top 10 churn-exposed`, `Top 10 new-customer-driven` persisted via `pev=`), `Chart / Table` toggle, sortable columns with `aria-sort`, proportional 5-segment Δ bars, inline expandable 6-step Recharts bridge waterfall, and `.xlsx` export (`exportProductExposureToExcel`).

---

## 2. Codebase Inventory & Review Status

| File | Role | Status |
| :--- | :--- | :--- |
| `src/lib/config.ts` | Constants (`EXPANDABLE_SUBTYPES = ['Chain']`, `EXCLUDED_DISTRIBUTORS`, `GROWTH_BAND`, `WATERFALL_TOP_N`, `RETURNS_FLAG_FACTOR`, `RETURNS_MIN_GROSS`) | Updated & Verified |
| `src/lib/columnar.ts` | Dictionary-encoded `StrColumn` & `Float64Array` `NumColumn` dataset codec + validation | Clean |
| `src/lib/parse.ts` | Streaming `.xlsx` parser (`fflate` + chunked XML scanner) | Clean |
| `src/lib/periods.ts` | Quarter/Month multi-select (`CY ∪ PY` options, cascading `Qs → Months`), run-grouped labels & like-for-like resolution | Updated & Verified |
| `src/lib/palette.ts` | Shared color-blind-safe palette tokens, `growthScaleStyle`, `contribPpScaleStyle`, and `treemapFillColor` | Updated & Verified |
| `src/lib/metrics.ts` | `Units` & `Value` metric helpers, YoY Growth, `Contrib. %`, PVM, Customer retention/segments, and metric-aware Returns helpers (`returnsRateForMetric`, `isRowReturnsFlagged`) | Updated & Verified |
| `src/lib/kpi.ts` | Pure KPI card helpers (`computePortfolioShare`, `computeLatestMonthPace`, `computeMonthlyAvgDelta`, `computeReturnsSummary`) | New & Verified |
| `src/lib/kpi.test.ts` | 9 Vitest unit tests covering `returnsRateForMetric`, `isRowReturnsFlagged`, portfolio share, latest-month pace, monthly avg Δ, and returns summary | New & Verified (9/9 Passing) |
| `src/lib/insights.ts` | Deterministic headline builder (0-decimal percentages), waterfall builder, driver ranker, and growth concentration metrics | Updated & Verified |
| `src/lib/format.ts` | Number, currency (`EGP`), unit price (`fmtPrice`), signed delta, and 0-decimal percentage/`Contrib. %` (`fmtPct`, `fmtGrowth`, `fmtPp`) formatters | Updated & Verified |
| `src/lib/aggregate.ts` | Single-pass 5-level aggregator (`subtype`, `distributor`, `chain`, `territory`, `customer`), CY item-to-line reallocation, `excludeDistributors`, `gross`/`grossTotals`, `customerInsights`, `insights`, `analyzeItems` | Updated & Verified |
| `src/lib/checkboxFilter.ts` | Pure state engine for Excel-style checkbox filters (`ALL_CHECKED`, `resolveCheckboxFilter`, `toggleCheckboxOption`, `selectOnlyCheckboxOption`, `toggleAllCheckboxOptions`, `pruneCheckboxFilter`) | New & Verified |
| `src/lib/checkboxFilter.test.ts` | 8 Vitest unit tests covering checkbox toggling, `Only`, draft-empty handling, smart `exclude`/`include` display mode, and sticky scope pruning | 8/8 Passing |
| `src/lib/hashState.ts` | URL hash serialization (`q`, `excludeQ`, `m`, `excludeM`, `dlv`, `ret`, `hmm`, `excludeDistributors`), parsing, `DatasetMeta` validation, and `useSyncExternalStore` subscription | Updated & Verified |
| `src/lib/exportExcel.ts` | Excel (`.xlsx`) export for `LevelTable` and Defector Watchlist (`exportDefectorWatchlistToExcel`) with 0-decimal percentage display formats and metric-synced `Returns %` | Updated & Verified |
| `src/lib/acceptance.test.ts` | 30 Vitest acceptance, invariant, Territory×Month, Contribution, PVM, Item reallocation, Chains level, Waterfall, Customer Dynamics, SubType/Chain normalization, multi-select Quarters/Months & 0-decimal percentage tests | 30/30 Passing |
| `src/lib/exportExcel.test.ts` | 6 Vitest tests verifying `.xlsx` export headers, row calculations, 0-decimal percentage `.z` formats, optional metric-synced returns columns, and all-levels export | 6/6 Passing |
| `src/workers/data.worker.ts` | Web Worker hosting dataset, `analyze`, `analyzeItems`, and request cancellation | Verified |
| `src/workers/workerClient.ts` | Promise RPC wrapper for `data.worker.ts` with abort/cancellation tracking | Verified |
| `src/store/useDashboardStore.ts` | Zustand store (`setQuarterFilter`, `setMonthFilter`, `driverLevel`, `showReturns`, `heatmapMode`, `customerStatusFilter`, `excludedDistributors`, filters, URL hash sync) | Updated & Verified |
| `src/components/TopBar.tsx` | Header with HPG logo (`public/hpg-logo.jpg`), period banner, Units/Value toggle, cascading multi-select Quarters/Months `CheckboxMultiSelect` controls, progress bar | Updated & Verified |
| `src/components/CheckboxMultiSelect.tsx` | Shared Excel-style searchable checkbox dropdown with tri-state `Select all`, per-row `Only`, draft-empty handling, and smart `Except`/`N of M` summary | New & Verified |
| `src/components/Filters.tsx` | Guide Report banner (`Line → Brand → Product` multi-select + Excel-style `Distributor` checkbox filter with smart `Excluding:` / `Distributor:` chips) | Updated & Verified |
| `src/components/DrillChips.tsx` | Active cross-filter chip bar (`SubType`, `Chain`, `Distributor`, `Territory`, `Brick`, `Customer`, `Item`) | Verified |
| `src/components/KpiCards.tsx` | 5 auto-fit horizontal KPI cards (`grid-cols-5`) with `KpiInfoTooltip` popovers, companion metric, portfolio share, interactive sparkline + pace, Top Driver/Detractor, Active Customers, and metric-synced Returns Rate | Updated & Verified |
| `src/components/KpiInfoTooltip.tsx` | Accessible hover/focus formula & definition popover shared across KPI cards and table headers | New & Verified |
| `src/components/GrowthDrivers.tsx` | Narrative headline banner, concentration/returns chips, horizontal bridge waterfall, Top-5 contributors/detractors | New & Verified |
| `src/components/MonthChart.tsx` | Upgraded `ComposedChart`: PY/CY bars with outside-end labels + YoY % line on secondary axis, Chart/Table toggle | Verified |
| `src/components/GrowthChart.tsx` | Top-10 horizontal YoY bar chart with shared palette, outside-end labels, Chart/Table toggle | Verified |
| `src/components/BubbleScatterChart.tsx` | Bubble scatter (`x=PY, y=YoY%, size=CY, color=status`) with click-to-drill & Chart/Table toggle | Updated & Verified |
| `src/components/CyTreemap.tsx` | CY Value Treemap colored by YoY growth from shared palette with click-to-drill & Treemap/Table toggle | Verified |
| `src/components/CustomerDynamics.tsx` | 4-card retention KPI strip with interactive `KpiInfoTooltip` formula popovers, Excel-style `SubType` checkbox filter, clickable 5-segment cohort bridge table, and Top-10 Lost Defector Watchlist | Updated & Verified |
| `src/components/TableJumpBar.tsx` | Sticky in-page navigation bar (`Filters / Top · Drivers · SubType · Chains · Territory · Customer Dynamics · Customer`) + 4-level `Export All Levels` | Updated & Verified |
| `src/components/ErrorBoundary.tsx` | React error boundary component with retry support for charts and tables | Verified |
| `src/components/LevelTable.tsx` | Virtualized 4-level table (`SubType`, `Chains`, `Territory`, `Customer`) with `Contrib. %` diverging bars, `.xlsx` export, optional `Returns %` column & flags, 5-segment customer filter, and filtered subtotal `<tfoot>` | Updated & Verified |
| `src/pages/Dashboard.tsx` | Main page layout assembling header, product filters, KPIs, `#section-drivers`, primary charts, `#section-insights`, `#section-customer-dynamics` (`CustomerDynamics`), and 4 stacked level tables | Updated & Verified |
| `scripts/convert.ts` | Streaming `.xlsx` converter with `round4` and `optimizeDataset` (`REQUIRED_COLUMNS`, active `Sales`/`Return Sales` filtering, dictionary compaction, Item-first sort) | Updated & Verified |
| `scripts/convert.test.ts` | 4 Vitest unit & parity tests covering `round4`, `optimizeDataset`, dictionary compaction, sort order, and fixture parity | New & Verified (4/4 Passing) |

### 1.12 Inclusive Product Allocation (Counting All Products Regardless of CY Activity) (2026-11-12)
- **Universal Product Inclusion (`src/lib/aggregate.ts`)**:
  - Updated `computeItemAllocations` in `prepare(ds)`: Products with sales in PY that do not have invoices in CY are no longer excluded (`tx[i] = 0`). Instead, they fall back to their latest period in PY to attribute their effective `Line` and `Brand`.
  - Products with PY sales and zero CY sales are now fully counted across all views, tables, charts, customer dynamics, defector watchlists, PVM waterfalls, and Excel exports, categorized with status `'lost'` (YoY % = `-100.0%`, Δ = `−PY`).
  - Updated test suite (`src/lib/acceptance.test.ts`) to verify that discontinued / PY-only products are included, attributed to their latest PY line, and reflected across all summary totals. All 43 test assertions pass.

### 1.15 Guide Report Multi-Select Line Filter & Latest-Period Line Structure (2026-11-17)
- **Multi-Line Engine & Options (`src/lib/aggregate.ts`)**:
  - Added `lines?: string[]` to `AnalysisQuery` and `lines: string[]` to `CascadingFilterOptions`, with `buildContext` resolving `activeLines` from `query.lines` or legacy `query.line`.
  - Updated `brandOptions` and `itemOptions` via `normalizeLines` to accept single or multiple Lines based on `meta.products`, which reflects each item's globally resolved latest-period `Line` and `Brand` from `computeItemAllocations` (latest CY month first, falling back to latest PY month).
- **Store & URL Hash Sync (`src/store/useDashboardStore.ts`, `src/lib/hashState.ts`)**:
  - Added `lines: string[]` and cascading `setLines(lines)` action that narrows `brands` and `items` to the active `lines`, updates `line` (`lines[0] ?? null`), fixes `setBrands` to keep `items` scoped to `st.lines`, and syncs comma-separated `line=` in the URL hash.
- **Guide Report Banner & Exposure Drill (`src/components/Filters.tsx`, `src/components/ProductCustomerExposure.tsx`)**:
  - Added a searchable multi-select **Line** dropdown (`Latest Period` scope badge) first in the Guide Report filter bar (**Line → Brand → Product**), backed by `meta` so each dropdown always displays the full latest-period roster for the active upstream selection, with removable `Line:` summary chips.
  - Updated `ProductCustomerExposure` line-row drilling to append into `lines`.
- **Docs & Tests (`docs/DECISIONS.md`, `src/lib/acceptance.test.ts`)**:
  - Updated Decision #8 and added Decision #9 in `docs/DECISIONS.md`; added multi-line aggregation, cascading option, and URL hash round-trip assertions in `src/lib/acceptance.test.ts`.

### 1.16 Documentation Sync Rule (2026-11-18)
- Added `AGENTS.md` (in `app/`, plus a pointer at the workspace root) requiring `README.md` and `worklog.md` to be updated after every project change.
- README: no changes needed (no user-facing behavior change).

### 1.17 Guide Report SubType Multi-Select & Customer Dynamics SubType Multi-Select (2026-11-18)
- **SubType options narrowed by product (`src/lib/aggregate.ts`)**: `buildMeta` now emits `itemSubTypes` (unique `[item, subType]` pairs across the whole dataset), and `subTypeOptions(meta, mainTypes, scope?)` accepts an optional `ProductScope` (`lines` / `brands` / `items`) to keep only SubTypes with sales for the selected products. Narrowing is one-way (Line → Brand → Product → SubType).
- **Store & hash (`src/store/useDashboardStore.ts`, `src/lib/hashState.ts`)**: `setLines` / `setBrands` / `setItems` prune selected `subTypes` that no longer qualify (`pruneSubTypes`); `setMainTypes` and hash validation use the product-scoped options, and hash SubTypes are now validated after Lines/Brands/Items.
- **Guide Report banner (`src/components/Filters.tsx`)**: Added an emerald **SubType** multi-select group next to the Line → Brand → Product group. It drives the existing global `subTypes` filter (whole dashboard, `subTypes=` hash, Reset filters), shows removable `SubType:` chips, and counts toward the active-filter badge.
- **Shared component (`src/components/SearchableMultiSelect.tsx`)**: Moved the searchable multi-select out of `Filters.tsx` and added optional `optionCounts`, `placeholderCount`, `ariaLabel`, and a `fuchsia` accent.
- **Customer Dynamics (`src/components/CustomerDynamics.tsx`)**: Replaced the single-select SubType `<select>` with the shared multi-select (customer counts per SubType). It stays local to the section and matches on the customer's primary SubType; selecting every SubType counts as "All". The notice shows `A, B +N more` with one **Show all SubTypes** reset.
- **Tests (`src/lib/acceptance.test.ts`)**: Added test 17b covering product-scoped SubType options and the guarantee that no rows match for out-of-scope SubTypes.
- README: updated the Filtering and Customer Dynamics sections.

### 1.18 SubType/Chain Normalization, Distributor UI Removal & LevelTable Filtered Subtotals (2026-11-18)
- **Distributor Level Removed from UI (`src/lib/aggregate.ts`, `src/lib/insights.ts`, `src/lib/hashState.ts`, `src/components/TableJumpBar.tsx`, `src/components/GrowthChart.tsx`, `src/components/BubbleScatterChart.tsx`, `src/pages/Dashboard.tsx`)**:
  - Removed `'distributor'` from `TABLE_LEVELS` (`['subtype', 'chain', 'territory', 'customer']`), `INSIGHT_LEVELS`, `DRIVER_LEVELS` (`['subtype', 'chain', 'territory', 'item']`), `VALID_DRIVER_LEVELS`, and `CHART_LEVELS` (`['subtype', 'chain', 'territory', 'brick', 'customer']`), eliminating the Distributor stacked table, Jump Bar pill, `Export All Levels` tab, and Distributor chart/driver selector options while replacing Distributor with `Chains` in Growth Drivers.
  - Updated `TableJumpBar.tsx` badge/tooltip from `5 levels` to `4 levels`.
- **`Ezzaby` & `Chain` Normalization + Latest-Period `SubType` Unification (`src/lib/aggregate.ts`)**:
  - In `prepare(ds)`, rows with raw `SubType` `'Ezzaby'`/`'Ezaby'` are remapped to `SubType = 'Chain'` and `Chain = 'Ezzaby'`, removing `'Ezzaby'` from `SubType` completely and consolidating all Ezzaby sales under `Chain = 'Ezzaby'`.
  - Rows with any non-empty named `Chain` (e.g., `SubType = 'Private'` with a populated `Chain`) are remapped to `SubType = 'Chain'`, so `SubType = 'Chain'` and the dedicated `Chains` table reconcile 100%.
  - Extended `computeCustomers` to return `subTypeOf`, unifying non-chain customers' historical rows to their latest-period `SubType` (matching Brick/Territory behavior) so `#table-subtype` and `CustomerDynamics` local `SubType` totals match 100% across all 20 SubTypes.
- **`Stores + Private → Stores` Customer Rule (`src/lib/aggregate.ts`)**:
  - In `prepare(ds)`, any customer with both `Stores` (`Store`) and `Private` across active transactions (in PY, CY, or across years) has all of their `Private` rows normalized to `Stores` before `computeCustomers`, classifying them as `Stores` without a `+1 (Private)` badge on the Customer table.
- **`LevelTable` Filtered Subtotal Footer (`src/components/LevelTable.tsx`)**:
  - Updated `tableTotals` and `tableGrossTotals` to sum `topRows` when a table-local `Search`, `Status`, or `Top/Bottom N` filter is active, displaying `Filtered Subtotal (X of Y ...)` in `<tfoot>`.
- **Tests (`src/lib/acceptance.test.ts`, `src/lib/exportExcel.test.ts`)**:
  - Updated existing assertions for 4 `TABLE_LEVELS` and `Ezzaby` removal from `SubType`; added test 28 verifying `Ezzaby → Chain(Ezzaby)`, named `Chain → SubType=Chain`, and latest-period `SubType` unification across `levels.subtype`, `levels.chain`, and `levels.customer`.
- README: updated stacked tables, Jump Bar, Growth Drivers, normalization/attribution definitions, and test count.

### 1.19 Guide Report Distributor Multi-Select Filter (2026-11-18)
- **Distributor options narrowed by product (`src/lib/aggregate.ts`)**: Replaced `itemSubTypes` in `DatasetMeta` / `buildMeta` with `itemDistributors` (unique `[item, distributor]` pairs across the whole dataset excluding `EXCLUDED_DISTRIBUTORS`), restored `subTypeOptions(meta, mainTypes)` to cascade solely from `mainTypes`, and added `distributorOptions(meta, scope?)` to narrow Distributors one-way by the selected `Line` / `Brand` / `Product` (`ProductScope`).
- **Store & URL hash pruning (`src/store/useDashboardStore.ts`, `src/lib/hashState.ts`)**: Replaced `pruneSubTypes` with `pruneDistributors` so `setLines`, `setBrands`, and `setItems` drop selected `distributors` that no longer have sales for the active product scope; updated `validateHashAgainstMeta` to validate `distributors=` against product-scoped `distributorOptions` after `lines`/`brands`/`items`, and restored `setMainTypes` and hash `subTypes=` validation to `subTypeOptions(meta, mainTypes)`.
- **Guide Report banner (`src/components/Filters.tsx`)**: Replaced the emerald **SubType** multi-select group and `SubType:` chips with **Distributor** (`All Distributors`, `Distributor:` removable chips, `activeFilterCount` including `distributors.length`), wiring it to the global `distributors` filter while leaving the local **SubType** multi-select in `src/components/CustomerDynamics.tsx` and shared `src/components/SearchableMultiSelect.tsx` unchanged.
- **Tests (`src/lib/acceptance.test.ts`)**: Updated test `17b` to verify `itemDistributors`, product-scoped `distributorOptions`, and `matchedRows === 0` for out-of-scope Distributors.
- README: updated the Guide Report filter description in `README.md` to document the **Distributor** multi-select (`distributors=`, `distributorOptions`, `meta.itemDistributors`).

### 1.20 Checkbox Exclusion Filters for Guide Report Distributor & Customer Dynamics SubType (2026-11-19)
- **Checkbox Filter Engine & Shared UI (`src/lib/checkboxFilter.ts`, `src/components/CheckboxMultiSelect.tsx`)**:
  - Built pure state engine `src/lib/checkboxFilter.ts` supporting `exclude` vs `include` intent (`ALL_CHECKED`, `resolveCheckboxFilter`, `toggleCheckboxOption`, `selectOnlyCheckboxOption`, `toggleAllCheckboxOptions`, `reincludeCheckboxOption`, `removeIncludedCheckboxOption`, `pruneCheckboxFilter`, `isSameCheckboxFilterState`, `summarizeNames`).
  - Built `src/components/CheckboxMultiSelect.tsx` with all options checked by default, instant apply on click, a master tri-state `Select all` / `Unselect all` row, search box, per-row **Only** quick button, local **draft-empty** guard when unchecking all boxes (restores previous filter on close if none re-checked), and smart **Except ...** vs **N of M** trigger summaries (`displayMode`).
- **Include `Ezaby` & Transaction-Level Exclusion (`src/lib/aggregate.ts`, `src/lib/hashState.ts`, `src/store/useDashboardStore.ts`)**:
  - Updated `buildMeta` and `analyze` `filterOptions.distributors` in `src/lib/aggregate.ts` to include all dataset Distributors (including `Ezaby`), while keeping `EXCLUDED_DISTRIBUTORS` filtering on `levels.distributor` and `analyzeAllLevelsItems`.
  - Added `excludeDistributors?: string[]` and `excludeMask(...)` to `AnalysisQuery` / `buildContext`, `excludedDistributors` + `setDistributorFilter` + intent-preserving `pruneDistributorSelection` in `src/store/useDashboardStore.ts`, and `excludeDistributors=` serialization/validation in `src/lib/hashState.ts`.
- **Guide Report Distributor & Customer Dynamics SubType (`src/components/Filters.tsx`, `src/components/CustomerDynamics.tsx`)**:
  - Switched **Distributor** in `src/components/Filters.tsx` to `CheckboxMultiSelect` with smart `Excluding:` (re-include on click) vs `Distributor:` chips, leaving `Line`, `Brand`, and `Product` (`SearchableMultiSelect`) unchanged.
  - Switched local **SubType** in `src/components/CustomerDynamics.tsx` to `CheckboxMultiSelect` with intent-preserving pruning across global filter changes and smart `Excluding SubType:` vs `Filtered by SubType:` notice banners.
- **Tests (`src/lib/checkboxFilter.test.ts`, `src/lib/acceptance.test.ts`)**:
  - Added 8 unit tests in `src/lib/checkboxFilter.test.ts` and test `17c` + `Ezaby` metadata/exclusion assertions in test `28` of `src/lib/acceptance.test.ts`.
- README: updated Guide Report Distributor, Customer Dynamics SubType, URL hash parameter list, and test count in `README.md`.

### 1.21 Removal of Product × Customer-Segment Exposure Section (2026-11-19)
- **UI & Dashboard Removal (`src/pages/Dashboard.tsx`)**:
  - Deleted `src/components/ProductCustomerExposure.tsx` and removed its lazy mount from `#section-customer-dynamics` in `src/pages/Dashboard.tsx`, keeping `CustomerDynamics.tsx` and shared `KpiInfoTooltip.tsx` intact.
- **Aggregation, Metrics, Export & State Cleanup (`src/lib/aggregate.ts`, `src/lib/metrics.ts`, `src/lib/config.ts`, `src/lib/exportExcel.ts`, `src/lib/hashState.ts`, `src/store/useDashboardStore.ts`)**:
  - Removed the `Item × Customer` accumulator (`itemCustMap`), `buildProductExposure`, `buildProductExposureForMetric`, `emptySegmentMap`, and `AnalysisResult.productExposure` from `src/lib/aggregate.ts` so `analyze()` no longer computes unused exposure matrices on every filter change.
  - Removed `ProductExposureLevel`, `PRODUCT_EXPOSURE_LEVELS`, `PRODUCT_EXPOSURE_LEVEL_LABEL`, `CustomerBehaviorRow`, `decomposeCustomerBehavior`, `mergeCustomerBehaviorRows`, `ProductSegmentBreakdown`, `ProductExposureByMetric`, `ProductExposure`, `buildProductSegmentBreakdown`, `ProductBehaviorWaterfallStep`, and `buildProductBehaviorWaterfall` from `src/lib/metrics.ts`.
  - Removed unused `PARETO_TOP_N` and `PRODUCT_EXPOSURE_DEFAULT_LIMIT` from `src/lib/config.ts`, `ExportProductExposureOptions` and `exportProductExposureToExcel` from `src/lib/exportExcel.ts`, `pel`/`pev` hash parameters (`ProductExposureView`, `PRODUCT_EXPOSURE_VIEWS`) from `src/lib/hashState.ts`, and `productExposureLevel`/`productExposureView` state & setters from `src/store/useDashboardStore.ts`.
- **Tests (`src/lib/acceptance.test.ts`, `src/lib/exportExcel.test.ts`)**:
  - Removed Product Exposure / Customer-Behavior Decomposition tests `24` and `25` and `pel`/`pev` round-trip assertions from `src/lib/acceptance.test.ts`, and removed the `exportProductExposureToExcel` test from `src/lib/exportExcel.test.ts`.
- README: updated Metrics, Customer Dynamics, Lazy Loading, URL hash parameters, and test count in `README.md`.

### 1.22 Converter Size Optimization — Required Columns, Active Rows, 4-Decimal Rounding & Item-First Sort (2026-11-19)
- **Column & Row Filtering (`scripts/convert.ts`)**:
  - Updated `scripts/convert.ts` to read strictly the 15 `REQUIRED_COLUMNS` (dropping all 14 unused columns such as `CustomerAddress`, `CustomerIDName`, and constant flag columns) while keeping the existing `sga-columnar` v1 `.json.gz` schema and leaving `src/lib/aggregate.ts` and `src/workers/data.worker.ts` untouched.
  - Added `round4` and `optimizeDataset` in `scripts/convert.ts` to drop unsupported `Bonus` / `Return Bonus` rows (23,266 of 924,963 rows) while preserving all 901,697 active `Sales` + `Return Sales` rows intact (preserving exact `matchedRows`), compact unused dictionary entries while preserving `dict[0] === ''`, round `Quantity` and `Value` to 4 decimal places, and sort rows Item-first (`Date` → `TransactionType` → `Line` → `Brand` → `Item` → ... → `Quantity`) for gzip compression locality.
- **Measured Size & Payload Reduction (`public/data/sales.json.gz`)**:
  - Reduced `public/data/sales.json.gz` from **20.42 MiB (21,408,993 bytes)** down to **5.64 MiB (5,908,753 bytes)** (−72.4%) and uncompressed JSON from **93.30 MiB** down to **48.04 MiB (50,368,563 bytes)** (−48.5%), trimming Worker JSON parse work and memory footprint with negligible rounding drift (< 0.6 units and < 0.8 EGP across 632.75M EGP net sales).
- **Tests (`scripts/convert.test.ts`)**:
  - Added 4 Vitest unit & fixture-parity tests in `scripts/convert.test.ts` verifying `round4`, column stripping, active-row filtering, dictionary compaction, Item-first deterministic sort order, `DataError('empty')` guard, and `edge-cases.json` / `sample.json` round-trip parity.
- **Files Touched**: `scripts/convert.ts`, `scripts/convert.test.ts`, `README.md`, `worklog.md`.

### 1.23 SubType Normalization — Retail → Private (2026-11-19)
- **Runtime `Retail → Private` Normalization (`src/lib/aggregate.ts`)**:
  - Added rule 3 in `prepare(ds)` mapping non-chain `SubType = 'Retail'` (exact case-insensitive trimmed match, across all `MainType` values) to canonical `'Private'` before `Stores + Private → Stores` and `computeCustomers`, while keeping `Ezzaby` and named `Chain` precedence intact.
  - Removes `'Retail'` completely from `meta.subTypes`, `levels.subtype`, Customer Dynamics filters, charts, Growth Drivers, Excel exports, and the Customer table's `+N` historical tooltip badge (`subTypeOthers`), and causes `Stores + Retail` customers to normalize cleanly to `Stores`.
- **Tests & Live Verification (`src/lib/acceptance.test.ts`, `public/data/sales.json.gz`)**:
  - Updated test `1` and added test `29` in `src/lib/acceptance.test.ts` verifying no-raw-`Private` datasets, `Private + Retail` badge elimination, `MainType` independence, named `Chain` precedence, `Stores + Retail → Stores`, and full `SubType`/`Customer` reconciliation.
  - Verified against `public/data/sales.json.gz`: `'Retail'` is absent from `meta.subTypes` and `levels.subtype` (19 SubTypes), and all 3 previously-`Retail` customers normalize to `Private` with `subTypeOthers = []`.
- **Files Touched**: `src/lib/aggregate.ts`, `src/lib/acceptance.test.ts`, `README.md`, `worklog.md`.

### 1.24 Multi-Select Quarters & Months Filters + 0-Decimal Percentage Formatting (2026-11-23)
- **Cascading Multi-Select Period Controls (`src/lib/periods.ts`, `src/lib/hashState.ts`, `src/store/useDashboardStore.ts`, `src/components/TopBar.tsx`)**:
  - Replaced the single-select `All Qs` and `All months` `<select>` controls in `TopBar.tsx` with shared Excel-style `CheckboxMultiSelect` dropdowns (matching the Distributor filter), independent of Guide Report's `Reset filters`.
  - Added `CY ∪ PY` availability helpers (`availableMonthsForYears`, `availableQuartersForYears`, `availableMonthsForQuarters`) and cascading `applyQuarterFilterToPeriod`, `applyMonthFilterToPeriod`, and `prunePeriodSelection` helpers in `src/lib/periods.ts` so Quarters narrow Months while keeping/pruning existing Month include/exclude intent (`pruneCheckboxFilter`).
  - Extended `PeriodSelection` with optional `quarters`, `excludedQuarters`, `months`, and `excludedMonths` (omitted when empty to preserve `defaultSelection()` compatibility), updated `resolvePeriod` and run-grouped period labels (`Jul, Sep–Oct-26`, `Q1, Q3-26`), added store actions `setQuarterFilter` and `setMonthFilter`, and synced `q`, `excludeQ`, `m`, and `excludeM` in `src/lib/hashState.ts`.
- **0-Decimal Percentage Formatting Across UI, Charts & Excel Exports (`src/lib/format.ts`, `src/lib/insights.ts`, `src/components/CustomerDynamics.tsx`, `src/lib/exportExcel.ts`)**:
  - Updated `fmtPct`, `fmtPp`, `fmtGrowth` (`−100%`), `buildHeadline` (`−100%`, `0%`), and `CustomerDynamics.tsx` (`Stable band: ±5%`) so all percentages (YoY Growth %, Contrib. %, Returns %, NRR, Retained/New Growth Shares, concentration shares, and chart axes) round to 0 decimals via symmetric half-up `round0` (normalizing `±0%` to `0%`).
  - Updated Excel cell display formats in `src/lib/exportExcel.ts` to `+0%;-0%;0%`, `+0"%";-0"%";0"%"`, and `0%` while preserving raw unrounded float cell values for Excel formulas, and sanitized non-contiguous period labels in `.xlsx` filenames (`sanitizeFilenamePart`).
- **Tests (`src/lib/acceptance.test.ts`, `src/lib/exportExcel.test.ts`)**:
  - Updated Tests `5`, `12`, and `19` for 0-decimal percentage formatting and multi-quarter/multi-month hash validation & pruning; added Test `30` covering `CY ∪ PY` options, cascading `Qs → Months` intent pruning, non-contiguous/partial-quarter resolution, and multi-month aggregation; updated `src/lib/exportExcel.test.ts` to assert 0-decimal `.z` number formats alongside unrounded `.v` float values.
- **Files Touched**: `src/lib/periods.ts`, `src/lib/hashState.ts`, `src/store/useDashboardStore.ts`, `src/components/TopBar.tsx`, `src/lib/format.ts`, `src/lib/insights.ts`, `src/components/CustomerDynamics.tsx`, `src/lib/exportExcel.ts`, `src/lib/acceptance.test.ts`, `src/lib/exportExcel.test.ts`, `README.md`, `worklog.md`.

### 1.25 Compact TopBar Alignment & Badge / Like-for-Like Toggle Removal (2026-11-23)
- **Header Space & Height Alignment (`src/components/TopBar.tsx`)**:
  - Removed the dataset source pill badge (`HPG Sales (2025, 2026)`) and unused `Database` / `sourceName` selector references to reclaim horizontal header space.
  - Removed the `Like-for-like months` checkbox from the TopBar (`likeForLike: true` remains enabled by default in `defaultSelection` and `useDashboardStore.ts`) so the Metric toggle and Period Selector fit cleanly on a single slim row.
  - Tightened header padding (`py-1.5`), flex gaps (`gap-2` / `gap-2.5`), logo sizing (`-my-1 h-10 sm:h-11`), and Period Selector vertical padding (`py-0.5`) so the nested `Quarters` and `Months` `CheckboxMultiSelect` pills sit flush with surrounding controls.
- **Files Touched**: `src/components/TopBar.tsx`, `README.md`, `worklog.md`.

### 1.26 5-Card Horizontal KPI Strip & Metric-Synced Returns Rate (2026-11-23)
- **Pure KPI & Metric-Aware Returns Helpers (`src/lib/kpi.ts`, `src/lib/metrics.ts`)**:
  - Added `returnsRateForMetric` and `isRowReturnsFlagged` in `src/lib/metrics.ts` so Returns % computes cleanly on either `Units` or `Value (EGP)` while preserving the `10,000 EGP` gross materiality floor and existing `returnsRatePct` / `isReturnsFlagged` exports.
  - Created `src/lib/kpi.ts` exporting `computePortfolioShare` (using `linesTotal` when `Line` / `Brand` / `Product` filters are active), `computeLatestMonthPace` (`Accelerating` / `Slowing` / `On pace` with a `±2pp` deadband aligned to 0-decimal rounding), `computeMonthlyAvgDelta`, and `computeReturnsSummary` (`> 1.25×` PY and `≥ 1%` elevated alert).
- **5-Card Single-Row KPI Strip (`src/components/KpiCards.tsx`)**:
  - Expanded the top KPI strip to 5 side-by-side cards in a single horizontal row (`grid-cols-5`, `min-w-0`, responsive auto-fit typography, and `KpiInfoTooltip` `(i)` formula popovers on all 5 cards without `overflow-hidden` clipping):
    1. **Current Period**: CY + Prior totals, conditional **Portfolio Share** pill (when Product-filtered), and **companion metric** (`Units` ↔ `Value` + YoY %).
    2. **YoY Growth %**: Headline YoY %, status pill, **latest-month pace**, and an **interactive `MonthlySparkline`** with accessible per-month hover/focus CY-vs-PY readouts.
    3. **YoY Growth (Δ)**: Signed delta, **Monthly Avg Δ** pill (for 2+ active months, replacing the `tx rows` pill), **Top Driver / Top Detractor** preview synced to `driverLevel`, and a **`Drivers →`** expand-and-scroll button.
    4. **Active Customers**: CY active accounts + YoY %, **Avg / Active** (+ YoY %), customer movement (`PY · +new · −lost`), and a **`Dynamics →`** expand-and-scroll button.
    5. **Returns Rate**: Metric-synced CY Returns %, `Elevated` alert badge (`> 1.25×` PY and `≥ 1%`), PY rate + pp shift, `Ret` vs. `Gross` summary, and an inline **`Show in tables`** toggle wired to `showReturns`.
- **Metric-Synced Returns % Across Dashboard & Excel Exports (`src/components/GrowthDrivers.tsx`, `src/components/LevelTable.tsx`, `src/lib/exportExcel.ts`)**:
  - Updated `GrowthDrivers.tsx`, `LevelTable.tsx` (sorting, row display, flagging, portfolio header rate, and footer subtotal), and `exportExcel.ts` (`exportLevelTableToExcel` and `exportAllLevelsToExcel`) to calculate `Returns %` on the active metric (`Units` vs `Value`).
- **Tests (`src/lib/kpi.test.ts`, `src/lib/exportExcel.test.ts`)**:
  - Added 9 unit tests in `src/lib/kpi.test.ts` and 1 metric-aware `Units` returns export test in `src/lib/exportExcel.test.ts`.
- **Files Touched**: `src/lib/metrics.ts`, `src/lib/kpi.ts`, `src/lib/kpi.test.ts`, `src/components/KpiCards.tsx`, `src/components/GrowthDrivers.tsx`, `src/components/LevelTable.tsx`, `src/lib/exportExcel.ts`, `src/lib/exportExcel.test.ts`, `README.md`, `worklog.md`.

### 1.27 Automatic Totals Reconciliation After Data Refresh (2026-11-25)
- **Shared Workbook Reader & Totals Reconciliation Engine (`scripts/workbooks.ts`, `scripts/totals-check.ts`)**:
  - Extracted `DEFAULT_INPUTS`, `DEFAULT_OUTPUT`, and streaming `readWorkbooks` from `scripts/convert.ts` into `scripts/workbooks.ts`, and moved `totalsByYearAndType` into `scripts/totals-check.ts` (re-exported from `scripts/convert.ts`).
  - Implemented `loadJsonDataset`, `checkTotals`, and `printReport` in `scripts/totals-check.ts` verifying the full chain: **Source `.xlsx` → `sales.json.gz` → dashboard engine (`totals` & `grossTotals`) → every level's `Σ`** (`SubType`, `SubType → Chain` children, `Chains`, `Distributor + excluded`, `Territory`, `Brick`, `Customer`, `Line`, `Item`, `Month`) for both **Full year (LFL off)** and **Dashboard default (LFL on)** scenarios, with `INFO` lines reporting expected structural gaps (`Bonus` / `Return Bonus`, no-`Line` engine-excluded rows, `Ezaby` excluded from `Distributor`, and unassigned/independent `Chain` rows).
- **CLI & Post-Convert Enforcement (`scripts/convert.ts`, `scripts/check-totals.ts`, `package.json`, `AGENTS.md`)**:
  - Wired `checkTotals` + `printReport` to run automatically at the end of `npm run convert` (setting `process.exitCode = 1` on any `FAIL`) and added standalone `npm run check-totals` (`scripts/check-totals.ts`).
  - Added the permanent **"Totals check after every data refresh (`npm run convert`)"** rule to `AGENTS.md` requiring full reconciliation verification and summary reporting after every workbook or JSON refresh.
- **Tests & Real-Data Verification (`scripts/totals-check.test.ts`, `public/data/sales.json.gz`)**:
  - Added 3 Vitest tests in `scripts/totals-check.test.ts` covering fixture reconciliation (`Chain` & `Ezaby`), engine-excluded no-`Line` row accounting, and tampered-JSON detection.
  - Verified `npm run check-totals` against the live workbooks (`924,963` raw rows → `901,697` active rows): **`RESULT: PASS (28 checks)`** with `0.00` discrepancy across all engine and level totals.
- **Files Touched**: `scripts/workbooks.ts`, `scripts/totals-check.ts`, `scripts/check-totals.ts`, `scripts/totals-check.test.ts`, `scripts/convert.ts`, `package.json`, `AGENTS.md`, `README.md`, `worklog.md`.

### 1.28 Growth Chart CY Share Labels (2026-11-25)
- **1-Decimal Percentage Formatter (`src/lib/format.ts`, `src/lib/acceptance.test.ts`)**:
  - Added `fmtPct1` (using `Intl.NumberFormat` with 1 fixed decimal and `−` minus sign handling, returning `–` for null/non-finite values) so small entity shares remain legible instead of rounding to `0%`.
  - Added `fmtPct1` unit assertions in `src/lib/acceptance.test.ts`.
- **Bracketed CY Share in Top-10 Growth Chart (`src/components/GrowthChart.tsx`)**:
  - Computed each row's metric-synced CY share of the filtered total (`shareOfTotal(cyQ/cyV, result.totals.cyQ/cyV)`) across both `YoY Δ` and `YoY %` modes.
  - Appended a muted bracketed share `({shareText})` via `<tspan>` next to the existing outside-end `YoY %` bar label, widened `BarChart` right margin (`100`) and `XAxis` domain padding (`1.35×`) to prevent clipping, added `CY Share` to the tooltip and `sr-only` summary, and added a `CY Share` column to the Table view.
- **Verification & Docs**:
  - `npx tsc --noEmit`, `npx vitest run` (`60/60`), and `npm run build` (`5.57s`) all passed cleanly.
- **Files Touched**: `src/lib/format.ts`, `src/components/GrowthChart.tsx`, `src/lib/acceptance.test.ts`, `README.md`, `worklog.md`.

### 1.29 Growth Chart "CY Share" Ranking Mode (2026-11-25)
- **Store Mode Union (`src/store/useDashboardStore.ts`)**:
  - Widened `chartMode` and `setChartMode` from `'delta' | 'growth'` to `'delta' | 'growth' | 'share'` (keeping `'delta'` as default).
- **"CY Share" Ranking Mode (`src/components/GrowthChart.tsx`)**:
  - Added a third **`CY Share`** button to the chart mode toggle (`YoY Δ | YoY % | CY Share`) via `CHART_MODE_OPTIONS` and `MODE_META`.
  - In `share` mode, keeps entries with positive CY share (`share !== null && share > 0`), ranks descending by metric-synced CY share, plots `YoY Growth %` bars, and includes `New` (4px blue marker via `minPointSize`) and flat `0%` entries with their outside-end labels (`New (8.4%)`, `0% (5.2%)`) and safe X-axis `[0, 1]` domain fallback when no non-zero bars exist.
- **Verification & Docs**:
  - `npx tsc --noEmit`, `npx vitest run` (`60/60`), and `npm run build` (`5.82s`) all passed cleanly.
- **Files Touched**: `src/store/useDashboardStore.ts`, `src/components/GrowthChart.tsx`, `README.md`, `worklog.md`.

### 1.30 Growth Chart Compact Single-Row Header (2026-11-25)
- **Single-Row Header Layout (`src/components/GrowthChart.tsx`)**:
  - Removed the visible subtitle line and moved `modeMeta.subtitle(chartLevel)` to a `title` tooltip on the `<h2>`.
  - Placed the `<h2>` (`truncate whitespace-nowrap` inside a `flex min-w-0` group), level `<select>` (`shrink-0`), `YoY Δ | YoY % | CY Share` toggle, and `Chart / Table` button on one non-wrapping row so the controls have full horizontal room.
- **Documentation**:
  - README: no changes needed (does not describe the chart subtitle).
- **Files Touched**: `src/components/GrowthChart.tsx`, `worklog.md`.

### 1.31 Growth Chart Opposite-Side Labels for Declining Bars (2026-11-25)
- **Opposite-Side Negative Label Placement (`src/components/GrowthChart.tsx`)**:
  - Updated `LabelList` custom `content` positioning so negative bars (`numW < 0`) place their data label at `numX + 6` with `textAnchor="start"` (just to the right of the `0` reference line, extending rightward into empty space) instead of to the left of the bar where it overlapped Y-axis item names.
  - Reduced the negative X-axis domain padding from `dataMin * 1.35` to `dataMin * 1.08` since negative labels no longer sit on the left side of bars.
- **Verification & Docs**:
  - `npx tsc --noEmit`, `npx vitest run` (`60/60`), and `npm run build` (`5.53s`) all passed cleanly.
  - README: no changes needed.
- **Files Touched**: `src/components/GrowthChart.tsx`, `worklog.md`.

### 1.32 Header Title Rename & Brown Styling (2026-11-25)
- **TopBar Header Title & Period Banner (`src/components/TopBar.tsx`, `index.html`)**:
  - Renamed the header title from `Sales Growth Analyzer` to `Sales Growth Overview` (and updated `<title>` in `index.html` to match).
  - Replaced the indigo/violet/cyan gradient title styling and indigo/cyan period banner styling with brown colors (`text-[#6B3A1E] dark:text-[#D6A77A]` on the title and `text-[#7C4A28] dark:text-[#C69568]` on the live period comparison banner).
- **Files Touched**: `src/components/TopBar.tsx`, `index.html`, `README.md`, `worklog.md`.

### 1.33 Collapsible Guide Report Filter Bar (2026-11-29)
- **Collapsible Chevron & Filter Group Wrapper (`src/components/Filters.tsx`)**:
  - Added local `open` state (`true` by default) and an accessible indigo chevron toggle button (`type="button"`, `aria-expanded`, `aria-controls="guide-report-body"`, `title`/`aria-label`) before the Compass icon and `Guide Report` title, matching the toggle pattern in `LevelTable.tsx` and `CustomerDynamics.tsx`.
  - Wrapped the **Line, Brand & Product** and **Distributor** filter groups in `#guide-report-body` (`hidden={!open}`, `className={open ? 'contents' : 'hidden'}`) so the container remains in the DOM when collapsed, preserves desktop/mobile flex wrapping, avoids `overflow-hidden` dropdown clipping, and keeps the active filter count badge, active filter chips, and **Reset filters** visible without clearing selections.
- **Jump Bar Auto-Expand (`src/components/TableJumpBar.tsx`)**:
  - Updated **Filters / Top** to dispatch an `expand-filters` window event before smooth-scrolling to `#section-filters`; `Filters.tsx` listens for `expand-filters` to reopen the section and cleans up the listener on unmount.
- **Verification**: `npm run typecheck`, `npm test` (`60/60`), and `npm run build` (`6.03s`) all passed. Live browser check started at `http://localhost:5173/` and was paused by user takeover in the browser panel.
- **Files Touched**: `src/components/Filters.tsx`, `src/components/TableJumpBar.tsx`, `README.md`, `worklog.md`.

### 1.34 Single-Line Guide Report Filter Bar Alignment (2026-11-29)
- **Removed Group Label Pills & Single-Line Desktop Autofit (`src/components/Filters.tsx`)**:
  - Removed the `"Line, Brand & Product"` (indigo) and `"Distributor"` (emerald) badge labels inside the two tinted filter containers while preserving both tinted border boxes.
  - Updated the title and filter-group flex containers with `lg:flex-nowrap`, `min-w-0`, and `shrink-0` on the title and arrow separators so **Guide Report** and all four filter triggers (`Line`, `Brand`, `Product`, `Distributor`) autofit on a single horizontal row on desktop (`1280px` and `1024px`), while wrapping cleanly below `lg` (e.g., `390px` mobile) and allowing active filter chips + **Reset filters** to sit inline or wrap cleanly onto a second row.
- **Graceful Multi-Select Trigger Truncation (`src/components/SearchableMultiSelect.tsx`, `src/components/CheckboxMultiSelect.tsx`)**:
  - Added `min-w-0` on the trigger wrapper/text and `max-w-full whitespace-nowrap` + `shrink-0` on labels, clear buttons, and chevron icons so tight desktop widths truncate long filter labels cleanly without multi-line button wrapping.
- **Verification**: `npm run typecheck`, `npm test` (`60/60`), and `npm run build` (`5.31s`) passed; browser checks on `http://localhost:5173/` verified single-line desktop alignment (`1280px` and `1024px`), unclipped dropdowns, preserved selections across collapse/expand and **Filters / Top**, dark mode, and `390px` mobile wrapping.
- **Files Touched**: `src/components/Filters.tsx`, `src/components/SearchableMultiSelect.tsx`, `src/components/CheckboxMultiSelect.tsx`, `README.md`, `worklog.md`.

### 1.35 Data Refresh (Oct 2026) & Production Build (2026-12-09)
- **Dataset Conversion (`npm run convert`)**:
  - Re-ran `npm run convert` against `HPG Sales_SalesPerDistributor Py 2025.xlsx` (`453,533` rows) and `HPG Sales_SalesPerDistributor Cy 2026.xlsx` (`582,945` rows; including Oct 2026 / `202610`), parsing `1,036,478` raw rows total.
  - Dropped `26,795` unsupported `Bonus` / `Return Bonus` rows (`14,483` in 2025, `12,312` in 2026) and exported `1,009,683` active `Sales` + `Return Sales` rows (`439,050` in 2025, `570,633` in 2026) to `public/data/sales.json.gz` (`6.23 MiB` / `6,528,349` bytes).
- **Totals Reconciliation (`checkTotals`)**:
  - Automatic post-convert totals check passed: **`RESULT: PASS (28 checks)`** across Source `.xlsx` → `sales.json.gz` → Engine (`PY Net Value 275,132,689.86`, `CY Net Value 418,125,513.57`, `PY Net Qty 3,732,547.61`, `CY Net Qty 4,979,452.70`) → all 10 level checks under both Full-year (LFL off, `1,009,683` matched rows) and Default (LFL on, `Jul–Oct-25 vs Jul–Oct-26`, `928,882` matched rows, `PY Net Value 214,741,586.40`).
  - Expected `INFO` structural gaps verified: `26,795` converter-dropped `Bonus`/`Return Bonus` rows, `0` engine-excluded no-`Line` rows, `Ezaby` excluded from the `Distributor` table (`CY V = 15,330,203.80`), and `0` unassigned/independent `Chain` rows.
- **Verification & Build**: `npm test` (`60/60`) and `npm run build` (`tsc --noEmit && vite build`, `6.01s`) passed cleanly, refreshing `dist/data/sales.json.gz` (`6,528,349` bytes).
- **Files Touched**: `README.md`, `worklog.md` (`public/data/sales.json.gz` and `dist/` regenerated, git-ignored).

### 1.36 Primary Charts Layout & 6-Month Monthly Trend Refinement (2026-12-13)
- **Asymmetric Aligned Grid (`src/pages/Dashboard.tsx`)**:
  - Switched the Primary Charts Row from `lg:grid-cols-2` (50/50) to `lg:grid-cols-12`, allocating `min-w-0 lg:col-span-7` (~58%) to `MonthChart` and `min-w-0 lg:col-span-5` (~42%) to `GrowthChart` while keeping both cards flush in height (`h-full`) and aligned side-by-side on desktop (`lg+`).
- **Monthly Trend 6-Month Optimization & Table Toggle Removal (`src/components/MonthChart.tsx`)**:
  - Removed the `Chart / Table` toggle button and HTML table view, moved the subtitle (`{pyYear} vs {cyYear} bars with YoY % line`) into the `<h2>` `title` tooltip, and kept the compact per-month `YoY %` pills on a single header row.
  - Widened the bars (`maxBarSize={44}`, `barGap={4}`, `barCategoryGap="16%"`), tightened left/right Y-axis widths (`46px`) and horizontal chart margins (`top: 20, right: 4, left: 0, bottom: 0`), and raised the top-of-bar `<LabelList>` threshold to `data.length <= 6` while keeping `h-[280px]`.
- **Streamlined Top-10 YoY Δ Chart (`src/components/GrowthChart.tsx`, `src/store/useDashboardStore.ts`)**:
  - Removed the `Chart / Table` toggle and HTML table view as well as the `YoY Δ | YoY % | CY Share` mode toggle (removing unused `chartMode` and `setChartMode` from `useDashboardStore.ts`), locking the chart to `YoY Δ` with only the title and Level `<select>` in a single-row header.
  - Tightened `YAxis` width (`115px`, 18-char name truncation) and margins (`right: 88, left: 4`) for the 5/12 column while preserving outside-end `YoY % (CY Share)` labels (with opposite-side placement for declining bars) and full tooltips.
- **Verification**: `npm run typecheck`, `npm test` (`60/60`), and `npm run build` (`6.44s`) passed with zero errors.
- **Files Touched**: `src/pages/Dashboard.tsx`, `src/components/MonthChart.tsx`, `src/components/GrowthChart.tsx`, `src/store/useDashboardStore.ts`, `README.md`, `worklog.md`.

### 1.37 Data Refresh (Nov 2026) & Production Build (2026-12-16)
- **Dataset Conversion (`npm run convert`)**:
  - Re-ran `npm run convert` against `HPG Sales_SalesPerDistributor Py 2025.xlsx` (`547,900` rows) and `HPG Sales_SalesPerDistributor Cy 2026.xlsx` (`767,623` rows; including Nov 2026), parsing `1,315,523` raw rows total.
  - Dropped `33,469` unsupported `Bonus` / `Return Bonus` rows (`17,075` in 2025, `16,394` in 2026) and exported `1,282,054` active `Sales` + `Return Sales` rows (`530,825` in 2025, `751,229` in 2026) to `public/data/sales.json.gz` (`7.67 MiB` / `8,040,214` bytes).
- **Totals Reconciliation (`checkTotals`)**:
  - Automatic post-convert totals check passed: **`RESULT: PASS (28 checks)`** across Source `.xlsx` → `sales.json.gz` → Engine (`PY Net Value 345,577,931.60`, `CY Net Value 548,095,871.12`, `PY Net Qty 4,860,413.15`, `CY Net Qty 6,362,925.47`) → all 10 level checks under both Full-year (LFL off, `1,282,054` matched rows) and Default (LFL on, `Jul–Nov-25 vs Jul–Nov-26`, `1,190,279` matched rows, `PY Net Value 275,132,689.86`).
  - Expected `INFO` structural gaps verified: `33,469` converter-dropped `Bonus`/`Return Bonus` rows, `0` engine-excluded no-`Line` rows, `Ezaby` excluded from the `Distributor` table (`CY V = 18,244,206.43`, `CY Q = 155,230.18`), and `0` unassigned/independent `Chain` rows (`122` named chains).
- **Verification & Build**: `npm test` (`60/60`) and `npm run build` (`tsc --noEmit && vite build`, `5.65s`) passed cleanly, refreshing `dist/data/sales.json.gz` (`8,040,214` bytes).
- **Files Touched**: `README.md`, `worklog.md` (`public/data/sales.json.gz` and `dist/` regenerated, git-ignored).

### 1.38 GrowthChart CY Share 0-Decimal Rounding & Bold Blue Styling (2026-12-16)
- **0-Decimal CY Share Formatting (`src/components/GrowthChart.tsx`)**:
  - Replaced `fmtPct1(share)` with `fmtPct(share)` for `shareText` so CY share renders rounded to 0 decimals across the bar labels, hover tooltips, and `sr-only` summary.
- **Bold Blue Bar Label Styling (`src/components/GrowthChart.tsx`)**:
  - Updated the `<tspan>` displaying `(${entry.shareText})` inside `<LabelList>` from slate (`#64748b` / `#94a3b8`, `fontWeight={600}`) to bold blue (`#2563eb` in light mode, `#60a5fa` in dark mode, `fontWeight={700}`).
- **Verification**: `npm run typecheck` (`0` errors), `npm test` (`60/60`), and `npm run build` (`5.45s`) all passed cleanly.
- **Files Touched**: `src/components/GrowthChart.tsx`, `README.md`, `worklog.md`.

### 1.39 Add Auto-Commit Rule to AGENTS.md (2026-12-16)
- **Project Rules Update (`AGENTS.md`)**:
  - Added `## Commit all changes after EVERY change` to `AGENTS.md` requiring staging and committing all changes in `app/` (without pushing unless requested) after verification and doc sync, and reporting the commit hash/message with a clean working tree.
  - README: no changes needed.
- **Files Touched**: `AGENTS.md`, `worklog.md`.

### 1.40 Codebase Health Audit & Stability Fixes (2026-12-20)
- **Branch**: `fix/codebase-audit` (small focused commits; `main` untouched; `package.json`, `package-lock.json`, and `README.md` left untouched per audit ground rules).
- **Excel Export Mojibake & Blob Lifecycle (`src/lib/exportExcel.ts`, `src/lib/exportExcel.test.ts`, commit `0cdd7ab`)**:
  - Replaced all 6 mojibake `'â€“'` cell values (and corrupted JSDoc symbols) with clean en-dash `'–'`, deferred `URL.revokeObjectURL` by `1000ms` so large downloads are not cancelled early, and added a regression test.
- **Web Worker Resilience & Leak Fix (`src/workers/workerClient.ts`, `src/workers/data.worker.ts`, commit `50dda7a`)**:
  - Replaced `resolve: (val: any) => void` with `unknown`, added `onerror` / `onmessageerror` failure handlers and `terminate()` to reject pending calls and reset the worker cleanly, and tracked `activeIds` / `highestSeenId` in `data.worker.ts` so `cancelledIds` cannot leak unboundedly.
- **URL Hash Encoding, Validation & Sync Races (`src/lib/hashState.ts`, `src/lib/hashState.test.ts`, `src/lib/aggregate.ts`, `src/store/useDashboardStore.ts`, commit `1c243ce`)**:
  - Added backwards-compatible escaped comma list encoding (`encodeListParam` / `decodeListParam`), strict integer parsing, deduplicated `txTypes`, removed invalid `'Customer'` from `VALID_DRILL_FIELDS` (with defensive guard in `buildContext`), capped drill chips at 20, validated drill fields against metadata, prevented duplicate `loadSampleData()` / `syncFromHash()` runs via `loadVersion` and `lastSyncedHash`, and reset omitted params against `defaultSelection`.
- **Non-Finite Sanitization & Metric Edge-Case Tests (`src/lib/columnar.ts`, `src/lib/aggregate.ts`, `src/lib/acceptance.test.ts`, commit `a6a6903`)**:
  - Sanitized `Infinity` / `-Infinity` / `NaN` numeric inputs to `0` in `prepare()` and flagged non-finite numeric values in `parseNumber()`.
  - Added tests for non-finite inputs, negative-net-sales customer retention identities (preserving existing `py !== 0` / `cy !== 0` behavior without altering numbers), and empty-match queries.
- **React Side Effects, Sort Stability & Accessibility (`src/components/LevelTable.tsx`, `src/components/CustomerDynamics.tsx`, `src/components/GrowthDrivers.tsx`, `src/components/MonthChart.tsx`, `src/components/CheckboxMultiSelect.tsx`, `src/components/SearchableMultiSelect.tsx`, `src/components/TopBar.tsx`, commit `66031eb`)**:
  - Moved `fetchItems` calls out of `setState` updaters and gated re-fetches to active slice IDs; stabilized `sortList` with `NaN` handling and label tie-breaking; enabled negative chart domains in `GrowthDrivers` and `MonthChart`; fixed numeric year sorting in `TopBar`; removed nested interactive `<span role="button">` inside `<button>` in both multi-select dropdowns and added `Escape` close to `SearchableMultiSelect`; added keyboard `Enter`/`Space` handling and valid ARIA attributes on `CustomerDynamics` segment rows; fixed dangling/collapsed `aria-controls` attributes.
- **Verification**: `npm run typecheck` (`0` errors), `npm test` (`68/68` across 7 files), `npm run build` (`5.91s`), read-only `npm run check-totals` (`RESULT: PASS (28 checks)`), and live `npm run dev` browser verification on `http://localhost:5173` (no console errors).
- **README**: no changes made per user instruction — doc drift and `metrics.ts` vs README discrepancies listed in the audit report.

### 1.41 Audit Follow-Ups: Cleanup, Hygiene, Refactor & Docs Sync (2026-12-20)
- **Dependency Cleanup (`package.json`, `package-lock.json`, commit `40844f3`)**:
  - Uninstalled unused runtime dependency `@tanstack/react-table` and ran non-breaking `npm audit fix` (resolving `semver`; 6 dev-only `vite`/`vitest` advisories deferred to a separate major-upgrade PR).
- **Dead Code Removal (commit `df555ab`)**:
  - Deleted orphaned `src/components/BubbleScatterChart.tsx` and `src/components/CyTreemap.tsx`.
  - Removed unused `heatmapMode` / `hmm` state from `src/lib/hashState.ts` and `src/store/useDashboardStore.ts`, updated comment in `src/lib/aggregate.ts`, and pruned unused helper exports from `src/lib/palette.ts` (keeping `SHARED_PALETTE`).
- **Hygiene & Safety (commit `ac772d0`)**:
  - Added `.env` / `.env.*` (except `.env.example`) to `.gitignore`, guarded `console.assert` in `src/lib/insights.ts` behind `import.meta.env?.DEV`, and replaced the stale `Q3-2026.xlsx` fallback path in `scripts/make-fixture.ts` with `DEFAULT_INPUTS[1]`.
- **Helper Deduplication & Component Split (commit `379f55b`)**:
  - Exported `round0` from `src/lib/format.ts` (reused in `src/lib/kpi.ts`), extracted `isReturnsRateElevated` in `src/lib/kpi.ts` (reused in `src/components/GrowthDrivers.tsx`), and extracted `LevelTableRow` plus table sort/row helpers into `src/components/LevelTableRow.tsx` (re-exported from `src/components/LevelTable.tsx`).
- **Unit Test Expansion (commit `dcd776b`)**:
  - Added `src/workers/workerClient.test.ts` (5 tests: streaming progress, superseded cancel, `onerror` recovery, `onmessageerror`, `terminate`) and `src/lib/periods.test.ts` (4 tests: availability sanitization, `CY ∪ PY` subsets, cascading quarter/month pruning, LFL & non-consecutive label resolution).
- **Documentation Sync (`README.md`, `worklog.md`)**:
  - Updated `README.md` to document actual `!isZero`/`|PY|` retention & segment rules, `avgPerActive` definition, Emerald/Rose palette, flat database-style Excel export, active chart/lazy-load list, comma-safe URL hash params (without `hmm`), and `77 tests across 9 files`.

### 1.42 Data Refresh (Revised Nov 2026) & Production Build (2026-12-20)
- **Dataset Conversion (`npm run convert`)**:
  - Re-ran `npm run convert` against `HPG Sales_SalesPerDistributor Py 2025.xlsx` (`547,900` rows) and the updated `HPG Sales_SalesPerDistributor Cy 2026.xlsx` (`767,621` rows; revised Nov 2026 data, −2 raw rows vs. prior refresh), parsing `1,315,521` raw rows total.
  - Dropped `33,469` unsupported `Bonus` / `Return Bonus` rows (`17,075` in 2025, `16,394` in 2026) and exported `1,282,052` active `Sales` + `Return Sales` rows (`530,825` in 2025, `751,227` in 2026) to `public/data/sales.json.gz` (`7.67 MiB` / `8,040,157` bytes).
- **Totals Reconciliation (`checkTotals`)**:
  - Automatic post-convert totals check passed: **`RESULT: PASS (28 checks)`** across Source `.xlsx` → `sales.json.gz` → Engine (`PY Net Value 345,577,931.60`, `CY Net Value 548,205,012.46`, `PY Net Qty 4,860,413.15`, `CY Net Qty 6,362,925.48`, `PY Gross Value 369,642,817.64`, `CY Gross Value 585,788,770.35`) → all 10 level checks under both Full-year (LFL off, `1,282,052` matched rows) and Default (LFL on, `Jul–Nov-25 vs Jul–Nov-26`, `1,190,277` matched rows, `PY Net Value 275,132,689.86`).
  - Expected `INFO` structural gaps verified: `33,469` converter-dropped `Bonus`/`Return Bonus` rows, `0` engine-excluded no-`Line` rows, `Ezaby` excluded from the `Distributor` table (`CY V = 18,244,206.43`, `CY Q = 155,230.18`), and `0` unassigned/independent `Chain` rows (`122` named chains).
- **Verification & Build**: `npm test` (`77/77` across 9 files) and `npm run build` (`tsc --noEmit && vite build`, `5.49s`) passed cleanly, refreshing `dist/data/sales.json.gz` (`8,040,157` bytes, matching `public/data/sales.json.gz`).
- **Files Touched**: `README.md`, `worklog.md` (`public/data/sales.json.gz` and `dist/` regenerated, git-ignored).

### 1.43 Interactive Vector Sales Map ("See in Maps") (2026-12-22)
- **Header Entry & Code-Split Routing (`src/components/TopBar.tsx`, `src/App.tsx`, `src/lib/hashState.ts`, `src/store/useDashboardStore.ts`)**:
  - Added a **"See in Maps"** button in `TopBar.tsx` that opens `./?view=map#<current-hash>&theme=<theme>` in a new browser tab, lazy-loading `MapPage` (`MapPage-*.js` / `MapPage-*.css`) with zero bundle impact on the main dashboard.
  - Added `theme` parsing in `hashState.ts` (without changing default `serializeHashState` output), `setTheme` in `useDashboardStore.ts`, and cross-tab `localStorage` (`sga-theme`) sync.
- **Bricks Coordinates Pipeline (`src/lib/bricks.ts`, `scripts/convert-bricks.ts`, `scripts/convert.ts`, `package.json`)**:
  - Added `npm run convert-bricks` (also invoked automatically at the end of `npm run convert`) to convert `../bricks_mapped.xlsx` → `public/data/bricks.json`, keeping true coordinates intact and flagging exact co-located overlaps (`12` groups / `25` bricks) with `coLocated` / `coordGroupSize` for click-to-spiderfy. Verified `704` bricks (`685/685` matched sales bricks).
- **CARTO Hosted Vector Styles & Self-Hosted RTL (`src/lib/carto.ts`, `public/map/mapbox-gl-rtl-text.js`, `.env.example`, `package.json`)**:
  - Installed `maplibre-gl@^5.24.2` and self-hosted `@mapbox/mapbox-gl-rtl-text@0.3.0` at `public/map/mapbox-gl-rtl-text.js` (lazy-loaded via `document.baseURI` for `base: './'`).
  - Made `VITE_CARTO_API_KEY` mandatory (no keyless CARTO fallback), added `.env.example` (real key stored locally in git-ignored `.env.local`), loaded CARTO's hosted style URLs with `transformRequest` key injection, and discovered label insert layer / symbol fonts dynamically without hardcoding internal layer names.
- **Map Domain Engine & UI (`src/lib/mapData.ts`, `src/pages/MapPage.tsx`, `src/components/map/MapControlPanel.tsx`, `src/components/map/MapLegend.tsx`, `src/components/map/BrickPopupCard.tsx`)**:
  - Dual **YoY Growth** (default, Emerald/Rose/Slate with `+` amber-ringed New and `×` hollow-ringed Lost badges) and **CY Sales** (blue sequential ramp with `−` red Net Negative badge) modes, square-root bubble scaling (area ∝ magnitude) with 3-circle proportional legend, and weighted cluster YoY % computed from summed CY & PY (never averaged percentages).
  - Full multi-select parity (`CY/PY`, `Quarters`, `Months`, `Line → Brand → Product`, `SubType`, `Distributor` exclusions, `DrillChips`) plus cascading `Region → Governorate` geo filters, unmapped-brick reconciliation notice, brick search autocomplete, Top-10 leaderboard, CSV export, `2D` map (no 2D/3D toggle in v1), desktop side panel / mobile bottom sheet, click-to-spiderfy overlapping pins marked as approximate, and React-portal brick popups with `Brands | Items` tabs + **"Open in Growth Report ↗"**.
- **Automated Tests (`src/lib/mapData.test.ts`, `scripts/convert-bricks.test.ts`)**:
  - Added 19 new tests (96 total across 11 files) verifying `mapped + unmapped === Report KPIs` on both fixture and real production `sales.json.gz` + `bricks.json` across LFL-on, LFL-off, `excludeDistributors` (Ezaby & non-Ezaby), single distributor inclusion, and Line + Territory drill, plus square-root scaling, weighted cluster YoY %, color-blind badges, spiderfy geometry, brand rollup, CSV export, CARTO helpers, and `parseBricksRows`.

### 1.44 Map Auto-Fit & Controls Panel Streamlining (2026-12-23)
- **Automatic Panel-Aware Viewport Fitting (`src/lib/mapData.ts`, `src/pages/MapPage.tsx`)**:
  - Added pure helpers `getVisibleBricksKey` (order-independent deterministic brick-set key) and `computeMapFitPadding` (`right: 372` open / `44` hidden on desktop `>= 640px`; `bottom: 110` open / `72` hidden on mobile `< 640px`).
  - Replaced one-shot `didInitialFitRef` with a dedicated auto-fit effect gated on `mapReady && !analyzing && visibleBricksKey` that smoothly fits bounds on initial load, whenever the visible set of mapped bricks changes (any filter/period/drill change), on **Reset** (via `pendingResetFitRef` / `resetFitTick` after worker analysis finishes), and when toggling Hide/Controls on desktop — while keeping the camera steady on display-only toggles (Mode, Metric, Layers, Basemap, Theme) and mobile sheet toggles.
  - Added popup/spiderfy sync when `reconciled` updates so filtered-out brick popups close and active popups reflect updated metrics.
- **Controls Panel Streamlining (`src/components/map/MapControlPanel.tsx`, `src/pages/MapPage.tsx`)**:
  - Removed the **Geo filter active** indigo badge (preserving the amber unmapped-bricks reconciliation notice), the **Brick Search** bar, the collapsible **Top 10 Bricks** leaderboard, and the manual **Fit** footer button (switching the footer to a 2-button `Reset | CSV` row).
  - Removed dead `handleSelectBrick`, `onSelectBrick`, `onFitToData`, search/leaderboard state and memos, and unused imports.
- **Tests (`src/lib/mapData.test.ts`)**:
  - Added 2 unit tests covering `getVisibleBricksKey` and `computeMapFitPadding` (`98/98` tests across 11 files).
- **Docs Cleanup (`worklog.md`, `README.md`)**:
  - Resolved leftover merge conflict markers in `worklog.md` (preserving both `1.42` and `1.43` history entries) and updated `README.md` with auto-fit behavior and the `98`-test suite count.
- **Files Touched**: `src/lib/mapData.ts`, `src/lib/mapData.test.ts`, `src/pages/MapPage.tsx`, `src/components/map/MapControlPanel.tsx`, `README.md`, `worklog.md`.

### 1.45 Map Control Panel Stacked Filters & Default Street Basemap (2026-12-24)
- **Opt-In Full-Width Multi-Selects with Auto-Scroll (`src/components/SearchableMultiSelect.tsx`, `src/components/CheckboxMultiSelect.tsx`)**:
  - Added optional `fullWidth?: boolean` prop (default `false`, preserving existing layouts in `Filters.tsx`, `TopBar.tsx`, and `CustomerDynamics.tsx`).
  - When `fullWidth` is enabled, stretches root wrapper and trigger value to full container width (lifting the `140px`/`155px` truncation cap), expands the dropdown popover to `left-0 w-full`, adds `title` tooltips on triggers and options, and scrolls the opened popover smoothly into view via `requestAnimationFrame` + optional-chained `scrollIntoView({ block: 'nearest', behavior: 'smooth' })`.
- **Stacked Geography & Filters Sections (`src/components/map/MapControlPanel.tsx`)**:
  - Changed both **Geography** (`Region`, `Gov`) and **Filters** (`Line`, `Brand`, `Product`, `SubType`, `Distributor`) containers from `flex flex-wrap gap-1.5` to `flex flex-col gap-1.5` and enabled `fullWidth` on all seven controls so `Gov`, `Brand`, and every other filter open unclipped across the panel width.
  - Kept the **Period** section (`Quarters`, `Months`) side-by-side (`flex flex-wrap gap-1.5`).
- **Default Street Basemap (`src/pages/MapPage.tsx`)**:
  - Replaced `manualBasemap` theme-derived basemap state with `const [basemap, setBasemap] = useState<BasemapKey>('street')` so the map opens on **Street** (CARTO Voyager) in both light and dark UI themes while keeping manual switching to `Light` or `Dark`.
  - Keyed `buildMapFeatureCollections` bubble contrast off `isDarkBasemap = basemap === 'dark'` (keeping UI `isDark` for `<html class="dark">` and popup tip border styling) so markers maintain crisp contrast on the light-toned `Street` basemap even in dark UI mode.
- **Documentation Sync (`README.md`, `worklog.md`)**: Documented the stacked full-width map filters, auto-scrolling dropdowns, and default `Street` basemap.
- **Files Touched**: `src/components/SearchableMultiSelect.tsx`, `src/components/CheckboxMultiSelect.tsx`, `src/components/map/MapControlPanel.tsx`, `src/pages/MapPage.tsx`, `README.md`, `worklog.md`.

### 1.46 Cascading Map Geography Checkbox Filters (Region → Gov → Territory) (2026-12-24)
- **Cascading Geography Helpers (`src/lib/bricks.ts`)**: Added `govOptionsForRegions(catalog, activeRegions)` and `territoryOptionsForGeo(catalog, activeRegions, activeGovs)` (case-insensitive sorted, derived from `catalog.bricks` without changing `bricks.json` schema).
- **Strict-Intersection Territory Filtering (`src/lib/mapData.ts`)**: Added optional `territories?: string[]` to `GeoFilter` and applied `Region AND Gov AND Territory` intersection in `reconcileBricks` (so multi-governorate territories like `Faisal 1` respect the active `Gov` filter), keeping `allMappedSums + unmappedSums === result.totals` unchanged.
- **Unified Excel-Style Checkbox Geography UI (`src/pages/MapPage.tsx`, `src/components/map/MapControlPanel.tsx`)**:
  - Replaced map-local `selectedRegions` / `selectedGovs` string arrays with `regionFilter`, `govFilter`, and `territoryFilter` (`CheckboxFilterState`, defaulting to `ALL_CHECKED`) and reset all three in `handleResetAll`.
  - Converted `Region` and `Gov` to `CheckboxMultiSelect` and added `Territory` (`CheckboxMultiSelect`, `accent="emerald"`, `fullWidth`) directly under `Gov` so all three controls share identical Excel-style behavior (all checked by default, uncheck to exclude, `"Only"` button, tri-state Select All / Unselect All, search, `X` clear).
  - Wired cascading pruning via `pruneCheckboxFilter` when `Region` or `Gov` changes (preserving include/exclude intent and resetting to `ALL_CHECKED` when none or all remain valid).
- **Tests (`src/lib/mapData.test.ts`)**: Added 3 tests covering `govOptionsForRegions` / `territoryOptionsForGeo` (including excluding `region: 'unknown'` bricks), strict multi-gov intersection reconciliation, and cascading `CheckboxFilterState` pruning (`101/101` tests across 11 files).
- **Documentation Sync (`README.md`, `worklog.md`)**: Updated the Sales Map controls description and test count.
- **Files Touched**: `src/lib/bricks.ts`, `src/lib/mapData.ts`, `src/pages/MapPage.tsx`, `src/components/map/MapControlPanel.tsx`, `src/lib/mapData.test.ts`, `README.md`, `worklog.md`.

### 1.47 Map Control Panel Cleanup — Bubbles-Only View & KPI/Layers Removal (2026-12-28)
- **Control Panel Streamlining (`src/components/map/MapControlPanel.tsx`)**:
  - Removed the 4-card KPI strip (`Bricks`, `CY`, `YoY Δ`, `YoY %`), the mobile collapsed KPI peek in the header subtitle (always showing `result.period.banner`), and the **Layers** toggle section (`Bubbles`, `Clusters`, `Heatmap`) along with their props and unused imports/memos (`activeCells`, `fmtCompact`, `fmtGrowth`, `fmtSigned`).
  - Placed **Mode** (`YoY | CY`) and **Metric** (`Units | Value`) at the very top of the panel body, moving the conditional amber unmapped-bricks notice immediately beneath them (above **Period**).
- **Bubbles-Only Map Layers (`src/pages/MapPage.tsx`)**:
  - Removed the unused Clusters and Heatmap MapLibre sources, layers, expressions, state (`showBubbles`, `showClusters`, `showHeat`), event handlers, and `MapControlPanel` layer props, keeping Bubbles + badge glyphs and click-to-spiderfy active at all times (`findFirstLabelLayerId` and `fmtCompact` imports removed; `pickClusterTextFont` and `computeClusterMetrics` kept for badges and hover tooltips).
  - Left reusable helpers and unit tests in `src/lib/mapData.ts`, `src/lib/carto.ts`, and `src/lib/mapData.test.ts` intact.
- **Documentation Sync (`README.md`, `worklog.md`)**: Updated the Sales Map Modes/Visuals and Controls descriptions and logged updated build metrics.
- **Files Touched**: `src/components/map/MapControlPanel.tsx`, `src/pages/MapPage.tsx`, `README.md`, `worklog.md`.

### 1.48 Data Refresh & Build (2026-12-28)
- **Sales Data Conversion (`npm run convert`)**:
  - Re-converted `HPG Sales_SalesPerDistributor Py 2025.xlsx` (`547,900` rows) and `HPG Sales_SalesPerDistributor Cy 2026.xlsx` (`766,230` rows) → `1,314,130` raw rows (`33,469` unsupported `Bonus` / `Return Bonus` rows dropped → `1,280,661` active rows exported to `public/data/sales.json.gz`, `7.67 MiB / 8.04 MB`, `28.9s`).
  - `checkTotals` passed all checks (`RESULT: PASS (28 checks)`): Source `.xlsx` → JSON (4-dp rounding diff `≤ 1.07` Value / `≤ 0.84` Qty), JSON → Engine (`max |diff| = 0.00`, `0` no-`Line` rows excluded), and all 10 level checks under both **Full year (LFL off)** (`1,280,661` matched rows) and **Dashboard default (LFL on, Jul–Nov-25 vs Jul–Nov-26)** (`1,188,886` matched rows) with `max |diff| = 0.00`.
- **Bricks Conversion (`npm run convert-bricks`)**: Regenerated `public/data/bricks.json` (`704` bricks across `6` regions / `27` governorates; `9` co-located groups / `19` overlapping bricks; `683/683` sales bricks matched).
- **Production Build (`npm run build`)**: Passed cleanly in `7.85s` (`tsc --noEmit && vite build`).
- **Documentation Sync (`README.md`, `worklog.md`)**: Updated raw/active row counts in `README.md` (`1,314,130` raw / `1,280,661` active) and logged the refresh metrics here.
- **Files Touched**: `README.md`, `worklog.md` (`public/data/sales.json.gz`, `public/data/bricks.json`, and `dist/` are git-ignored build/data outputs).

### 1.49 Sales Map YoY Tooltip CY Metric & Zoom-In Inside-Bubble Labels (2026-12-28)
- **Active-Metric CY in Hover Tooltips (`src/lib/mapData.ts`, `src/pages/MapPage.tsx`)**:
  - Added pure helper `formatBubbleHoverHtml` displaying the active metric's CY figure (`CY: EGP ...` or `CY: ... units`) on its own line beneath `YoY: % (Δ)` in **YoY** mode, and aligned **CY** mode tooltips to use the same unit formatting (`EGP ...` / `... units`) with HTML escaping preserved.
- **Zoom-Responsive Bubbles & Mode-Matched Inside-Circle Labels (`src/lib/mapData.ts`, `src/pages/MapPage.tsx`)**:
  - Exported shared zoom/label constants (`LABEL_ZOOM_STOPS`, `BUBBLE_ZOOM_START/MID/END`, `BUBBLE_LABEL_FONT_SIZE`, `SPIDER_PIN_RADIUS`) and pure helpers `computeZoomedBubbleRadius`, `requiredBubbleLabelRadius`, `computeLabelMinZoom`, and `formatBubbleInsideLabel`.
  - Smoothly interpolated `LYR_BUBBLES` `circle-radius` from zoom `8.5 → 11 → 14` (`[5, 28]` → `[15, 39]` → `[23.5, 50]`), keeping the Egypt overview uncluttered below zoom `8.5`.
  - Added `LYR_BUBBLES_LABEL` showing mode-matched labels from zoom `9+` (`YoY %` / `New` / `−100%` / compact `≥1,000%` like `+1.2K%` in YoY mode; compact CY with Unicode minus in CY mode) using top-level `step` on `['zoom']` for per-bubble fit checks (`labelMinZoom`), collision avoidance (`text-allow-overlap: false`, `symbol-sort-key: ['get', 'sortKey']` prioritizing larger bubbles), and clean mutual exclusion with `+`/`×`/`−` glyphs on `LYR_BUBBLES_BADGE`.
- **Expanded Labeled Spiderfied Pins (`src/lib/mapData.ts`, `src/pages/MapPage.tsx`)**:
  - Increased `LYR_SPIDER_PTS` radius to `SPIDER_PIN_RADIUS` (`22px`), updated `computeSpiderfyOffsets` spacing so adjacent pins never overlap, and rendered each spiderfied pin's inside-circle `label` (falling back to `badge`) centered inside the circle.
- **Tests (`src/lib/mapData.test.ts`)**:
  - Added 5 unit tests covering `formatBubbleHoverHtml`, `formatBubbleInsideLabel`, `computeZoomedBubbleRadius`/`computeLabelMinZoom`, label metadata in `buildMapFeatureCollections`, and non-overlapping expanded spiderfy spacing (`106/106` tests across 11 files).
- **Documentation Sync (`README.md`, `worklog.md`)**: Documented YoY tooltip CY display, zoom-in inside-bubble labels, expanded spiderfied pins, and the updated `106`-test suite count.
- **Files Touched**: `src/lib/mapData.ts`, `src/pages/MapPage.tsx`, `src/lib/mapData.test.ts`, `README.md`, `worklog.md`.

### 1.50 CY 2026 Semester 1 Ingestion, Multi-Workbook Overlap Warning & Asymmetric LFL Period Resolution (2026-12-28)
- **Workbook Config & Overlap Warning (`scripts/workbooks.ts`, `scripts/convert.test.ts`)**:
  - Added `'../HPG Sales_SalesPerDistributor Cy 2026 Sem 1.xlsx'` explicitly to `DEFAULT_INPUTS` in chronological order (`Py 2025`, `Cy 2026 Sem 1`, `Cy 2026`).
  - Exported `findOverlappingPeriods(ds, fileSpans)` and invoked it in `readWorkbooks()` to log a prominent warning listing any `YYYYMM` month appearing in more than one input workbook without failing conversion. Added unit test coverage in `scripts/convert.test.ts`.
- **Asymmetric LFL Period Resolution (`src/lib/periods.ts`, `src/lib/periods.test.ts`)**:
  - Added `monthsRangeText()` helper and updated `resolvePeriod()` so the default unfiltered view (`All Qs` + `All months`, `likeForLike: true`) intersects `CY ∩ PY` available months (`Jul–Nov-26 vs Jul–Nov-25`, automatically widening if `Py 2025 Sem 1` is added later).
  - Kept explicit Quarter/Month selections (e.g. `Q1`, `Q1+Q2`, `Q1+Q3`, `Q1+Q4`, `Jan`) including every selected CY month while marking `complete = false` and naming months missing PY data in the banner (e.g. `no 2025 data for Jan–Mar`). Preserved all existing banners when PY coverage is complete or `likeForLike` is off. Added unit test coverage in `src/lib/periods.test.ts`.
- **Data Conversion & Reconciliation (`npm run convert`)**:
  - Converted 3 workbooks with **0 overlap warnings**: `Py 2025.xlsx` (`547,900` rows, `10.1s`), `Cy 2026 Sem 1.xlsx` (`737,360` rows, `13.5s`), and `Cy 2026.xlsx` (`766,158` rows, `13.7s`) → `2,051,418` raw rows (`72,062` unsupported `Bonus` / `Return Bonus` rows dropped → `1,979,356` active rows exported to `public/data/sales.json.gz`, `11.42 MiB`, `43.8s`).
  - `checkTotals` passed all checks (`RESULT: PASS (28 checks)`): Source `.xlsx` → JSON (4-dp rounding diff `≤ 1.88` Qty / `≤ 1.73` Value), JSON → Engine (`max |diff| = 0.00`, `0` no-`Line` rows excluded), and all 10 level checks under both **Full year (LFL off)** (`FY-25 (full year) vs FY-26 (Jan–Nov-26 only)`, `1,979,356` matched rows) and **Dashboard default (LFL on)** (`Jul–Nov-25 vs Jul–Nov-26`, `1,188,814` matched rows) with `max |diff| = 0.00`.
  - `convert-bricks` regenerated `public/data/bricks.json` (`704` bricks across `6` regions / `27` governorates; `8` co-located groups / `17` overlapping bricks; `684/684` sales bricks matched).
- **Documentation Sync (`README.md`, `worklog.md`)**: Updated production workbook list, row counts, `sales.json.gz` size, overlap warning, asymmetric LFL period behavior, and `108`-test count.
- **Files Touched**: `scripts/workbooks.ts`, `scripts/convert.test.ts`, `src/lib/periods.ts`, `src/lib/periods.test.ts`, `README.md`, `worklog.md` (`public/data/sales.json.gz`, `public/data/bricks.json`, and `dist/` are git-ignored outputs).

### 1.51 Lost Customer "Active in Another Period" Marker (2026-12-28)
- **Metric Helpers (`src/lib/metrics.ts`)**: Added `ACTIVE_OTHER_PERIOD_LABEL`, `activeOtherPeriodMonths(row, metric)` (returning outside-CY `YYYYMM[]` only when `growth(py, cy).kind === 'lost'`, i.e. `PY > 0` and `CY = 0`), `formatOtherPeriodMonths`, `formatActiveOtherPeriodMarker`, and `formatActiveOtherPeriodTooltip`.
- **Isolated Engine Tracking (`src/lib/aggregate.ts`)**:
  - Extended `GroupRow` with optional `outsideCyMonthsUnits` / `outsideCyMonthsValue`, populated only for flagged lost customers.
  - Marked outside-selection CY rows as `pflag = 3` (tracked only when `hasOutsideCy` is true) and handled them in an isolated branch checking solely the non-period filter masks — never touching `totals`, `grossTotals`, `months`, `levels` sums, `lines`, `matchedRows`, `customerInsights`, or cascading `filterOptions`.
  - Tightened `analyzeItems` and `analyzeAllLevelsItems` guards from `if (!f)` to `if (f !== 1 && f !== 2)` so outside-CY rows never enter item breakdowns.
  - Left `src/lib/periods.ts`, segment counts, retention metrics, status filter options, and Customer table search unchanged.
- **UI Badges (`src/components/LevelTableRow.tsx`, `src/components/CustomerDynamics.tsx`)**: Added an amber `"Active in another period"` pill with a tooltip listing positive-net outside-CY months (inline next to the customer name in the Customer table, and on a compact indented sub-line beneath the customer name in the narrower Defector Watchlist).
- **Excel Exports (`src/lib/exportExcel.ts`)**: Appended a rightmost `"Marker"` column (only when ≥ 1 exported customer is flagged, without shifting existing columns) with value `"Active in another period (<months>)"` to the Customer Level export (repeated per `Customer × Item` row), the All-Levels export (Customer sheet only, driven by active UI metric), and the Defector Watchlist export (Customer rows only; blank on indented Item rows). Updated `buildFlatLevelRows` to pass `(row, parent)` to its tail builder.
- **Tests (`src/lib/acceptance.test.ts`, `src/lib/exportExcel.test.ts`)**: Added acceptance test 34 covering default LFL view with H1-only CY months, isolated `filterOptions`/`totals`/Lost counts, mixed positive/negative outside-CY months, zero-net outside-CY months, `PY < 0` exclusion, PY-only other purchases, item-filter scoping, Units vs Value independence, `analyzeItems`/`analyzeAllLevelsItems` isolation, and full-year LFL-off; added Excel export test covering conditional rightmost `"Marker"` column across all three exports (`110/110` tests across 11 files).
- **Documentation Sync (`README.md`, `worklog.md`)**: Documented the marker in Customer Dynamics, Customer Level, and Excel Export sections and updated the test count.
- **Files Touched**: `src/lib/metrics.ts`, `src/lib/aggregate.ts`, `src/components/LevelTableRow.tsx`, `src/components/CustomerDynamics.tsx`, `src/lib/exportExcel.ts`, `src/lib/acceptance.test.ts`, `src/lib/exportExcel.test.ts`, `README.md`, `worklog.md`.

### 1.52 Eye-Catching Stop-Light Glow on "See in Maps" TopBar Button (2026-12-28)
- **Stop-Light CSS Animation (`src/index.css`)**: Added synchronized `2.2s ease-in-out infinite` keyframes (`map-stoplight-btn`, `map-stoplight-pin`, `map-stoplight-aura`, ~0.45 Hz) cycling cleanly between unlit OFF dwells (`0%–22%`, `78%–100%`) and brightly lit rose/red ON dwells (`35%–65%`) with theme-aware light/dark custom properties, steady glow on `:hover` / `:focus-visible`, and `prefers-reduced-motion` support (static highlight, zero blinking).
- **Glowing Map Pin Wrapper (`src/components/TopBar.tsx`)**: Applied `.map-stoplight-btn` to the **"See in Maps"** button (retaining `onClick`, `title`, and label) with a subtle rose-tinted surface in light/dark themes and wrapped `<MapPin />` in a fixed `h-4 w-4` container with a pulsing blur halo (`.map-stoplight-aura`) behind `.map-stoplight-pin` to prevent layout shift during scaling.
- **Documentation Sync (`README.md`, `worklog.md`)**: Updated the Sales Map header button description in `README.md` and recorded the new build metrics here.
- **Files Touched**: `src/index.css`, `src/components/TopBar.tsx`, `README.md`, `worklog.md`.

### 1.53 Light Purple Palette for "See in Maps" Stop-Light Glow (2026-12-28)
- **Palette Refinement (`src/index.css`, `src/components/TopBar.tsx`)**: Switched the **"See in Maps"** stop-light glow from rose to light purple (`purple-300`/`purple-400`/`purple-500`) across light/dark CSS variables, pin drop-shadow keyframes, pulsing aura halo, button gradient/focus ring, hover/focus steady glow, and `prefers-reduced-motion` fallback.
- **Documentation Sync (`README.md`, `worklog.md`)**: Updated the Sales Map header button description in `README.md` to note the light-purple glow and logged the fresh build metrics here.
- **Files Touched**: `src/index.css`, `src/components/TopBar.tsx`, `README.md`, `worklog.md`.

---

## 3. Verification Results & Bundle Size Deltas

- **TypeScript Check (`npm run typecheck`)**: Passed (`0` errors).
- **Automated Tests (`npm test`)**: Passed (`110/110` tests across 11 files: `checkboxFilter.test.ts` (8), `kpi.test.ts` (9), `workerClient.test.ts` (5), `hashState.test.ts` (4), `periods.test.ts` (5), `exportExcel.test.ts` (8), `scripts/convert.test.ts` (5), `scripts/convert-bricks.test.ts` (2), `scripts/totals-check.test.ts` (3), `acceptance.test.ts` (34), and `mapData.test.ts` (27)).
- **Production Build (`npm run build`)**: Passed cleanly in `8.67s`.
  - Main bundle `index-*.js`: `679.47 kB` (`212.60 kB` gzip) + `index-*.css`: `98.77 kB` (`14.31 kB` gzip)
  - Lazy `MapPage-*.js`: `1,110.35 kB` (`301.54 kB` gzip) + `MapPage-*.css`: `69.96 kB` (`10.06 kB` gzip)
  - `GrowthChart-*.js`: `4.90 kB` (`2.33 kB` gzip), `GrowthDrivers-*.js`: `18.50 kB` (`5.26 kB` gzip), `CustomerDynamics-*.js`: `25.07 kB` (`6.49 kB` gzip), `MonthChart-*.js`: `40.19 kB` (`10.41 kB` gzip), `data.worker-*.js`: `45.12 kB`.
- **Live Totals Check (`npm run convert` / `checkTotals`)**: Passed (`RESULT: PASS (28 checks)` across Source `.xlsx` → `sales.json.gz` → Engine → all 10 level checks under both LFL-off [`1,979,356` rows] and LFL-on [`1,188,814` rows] scenarios).
- **Bricks Conversion (`npm run convert-bricks`)**: Passed (`704` bricks across `6` regions / `27` governorates; `8` co-located groups / `17` overlapping bricks; `684/684` sales bricks matched).
