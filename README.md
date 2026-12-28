# Sales Growth Overview (React + TypeScript)

Client-side analytical dashboard for **HPG (Hefny Pharma Group)** that measures quarterly sales growth versus the same quarter prior year (YoY) from the pre-converted columnar dataset (`public/data/sales.json.gz`).

## Architecture & Data Loading

The production workbooks (`HPG Sales_SalesPerDistributor Py 2025.xlsx`, `HPG Sales_SalesPerDistributor Cy 2026 Sem 1.xlsx`, and `HPG Sales_SalesPerDistributor Cy 2026.xlsx`) contain **2,051,418 raw rows** across PY 2025 (`Jul–Dec 2025`) and CY 2026 (`Jan–Nov 2026`, **1,979,356 active `Sales` + `Return Sales` rows**). To keep the payload small and interactive slicing instantaneous:

1. **Node Streaming Converter (`npm run convert`)**:
   - Reads each `.xlsx` central directory via random access, inflates `xl/sharedStrings.xml` and the first worksheet incrementally with `fflate`, and scans rows chunk-by-chunk without loading the full XML into memory. Warns (`findOverlappingPeriods` in `scripts/workbooks.ts`) if any `YYYYMM` month appears in more than one input workbook without failing conversion.
   - Filters columns to the 15 `REQUIRED_COLUMNS` (dropping the 14 unused columns), prints raw per-year/type validation totals, then runs `optimizeDataset` to exclude unsupported transaction types (`Bonus` / `Return Bonus`), round `Quantity` and `Value` to 4 decimal places (`round4`), sort rows Item-first for gzip locality, and compact unused dictionary entries while preserving `dict[0] === ''`.
   - Dictionary-encodes string columns (`dict` + `Int32Array` codes) and stores numeric columns (`Date`, `Quantity`, `Value`) as `Float64Array`, writing `public/data/sales.json.gz` (**11.42 MiB**, git-ignored).
   - Automatically runs a post-conversion totals reconciliation (`scripts/totals-check.ts`) verifying **Source `.xlsx` → `sales.json.gz` → dashboard engine KPI total → every level's total** (across `SubType`, `SubType` children, `Chains`, `Distributor + excluded`, `Territory`, `Brick`, `Customer`, `Line`, `Item`, and `Month` under both Full-year LFL-off and Default LFL-on scenarios, with tolerances `rows * 5e-5 + 0.005` for 4-dp JSON rounding and `max(0.005, |expected| * 1e-9)` for engine/level sums), exiting non-zero on any `FAIL`.
2. **In-Browser Web Worker (`src/workers/data.worker.ts`)**:
   - Automatically fetches `./data/sales.json.gz` on startup, decompresses via `DecompressionStream` (with `fflate` fallback), and builds typed-array indexes in memory.
   - **Single-Pass Multi-Level Aggregation (`src/lib/aggregate.ts`)**: computes net and gross totals, monthly trends, Territory × Month matrix, 4 dashboard table levels (`SubType`, `Chains`, `Territory`, `Customer`), Customer Dynamics cohorts/retention, and Contribution-to-Growth & Price/Volume/Mix decomposition simultaneously in a single typed-array pass across the ~1.28M active rows.
   - **Superseded Request Cancellation**: Aborts superseded analysis requests on rapid filter changes, skipping worker execution and discarding outdated calculations.
   - **On-Demand Item Breakdown (`analyzeItems`)**: lazily computes per-item breakdowns (including gross sales and returns) inside the Web Worker whenever any table row, `Chain` child row, or Defector Watchlist row is expanded.

## Metrics & YoY Growth Definitions

- **Supported Transaction Types**: Only `Sales` and `Return Sales` are included (default: both selected = Net Sales). `npm run convert` strips `Bonus` and `Return Bonus` rows before writing `public/data/sales.json.gz`, while `aggregate.ts` still defensively excludes them for raw or test datasets.
- **Primary Metrics** (selectable in the top header alongside the HPG logo and period controls):
  - **Units**: $\sum \text{Quantity}$ (formatted with 0–1 decimals).
  - **Value**: $\sum \text{Value}$ in EGP (formatted with thousands separators).
- **YoY Growth ($\Delta$)**:
  $$\Delta = \text{CY} - \text{PY}$$
- **YoY Growth %**:
  $$\text{YoY Growth \%} = \frac{\text{CY} - \text{PY}}{|\text{PY}|}$$
  - $\text{PY} = 0 \text{ and } \text{CY} \neq 0 \rightarrow \text{New}$
  - $\text{CY} = 0 \text{ and } \text{PY} > 0 \rightarrow -100\% \text{ (Lost)}$
  - $\text{PY} = 0 \text{ and } \text{CY} = 0 \rightarrow \text{–}$
- **0-Decimal Percentage Display**: All percentages across the dashboard (`YoY Growth %`, `Contrib. %`, `Returns %`, NRR, Retained/New Growth Shares, concentration shares, headlines, and chart axes) are rounded to **0 decimal places** (with `±0%` normalized to `0%`). Excel exports apply 0-decimal display formats (`+0%;-0%;0%`, `+0"%";-0"%";0"%"`, `0%`) while preserving exact raw numeric precision in workbook cells for formulas.
- **Contribution-to-Growth % & Price / Volume / Mix Decomposition (`src/lib/metrics.ts`)**:
  - **Contribution to Growth (`Contrib. %`)**: $\text{Contrib}_{\%} = \frac{\Delta_i}{|\text{PY}_{\text{total}}|} \times 100$, summing across all rows at any non-excluded level to the total YoY Growth %.
  - **Continuing Business ($\text{PY}_Q \neq 0, \text{CY}_Q \neq 0$)**:
    $$\Delta V_i = \underbrace{(\text{CY}_{Q,i} - \text{PY}_{Q,i}) \times P_{\text{PY},i}}_{\text{Volume Effect}} + \underbrace{\text{CY}_{Q,i} \times (P_{\text{CY},i} - P_{\text{PY},i})}_{\text{Price Effect}}$$
  - **Pure Volume vs. Mix**: Volume Effect decomposes into $\text{Pure Volume Effect} = (\text{CY}_{Q,i} - \text{PY}_{Q,i}) \times \bar{P}_{\text{PY}}$ and $\text{Mix Effect} = \text{Volume Effect} - \text{Pure Volume Effect}$.
  - **New & Lost Business**: Rows with $\text{PY}_Q = 0$ allocate $\Delta V_i$ to `newEffect`; rows with $\text{CY}_Q = 0$ allocate $\Delta V_i$ to `lostEffect`, guaranteeing exact additivity: $\text{Volume} + \text{Price} + \text{New} + \text{Lost} = \Delta V_{\text{total}}$.
- **Gross Sales, Returns & Returns Rate (`src/lib/metrics.ts`)**:
  - **Gross Sales**: $\text{Gross} = \sum \text{Sales}$ (evaluated in the active metric: `Value` or `Units`).
  - **Returns**: $\text{Returns} = \text{Gross} - \text{Net}$ (algebraically equal to $|\sum \text{Return Sales}|$ when both transaction types are active; `0` when `Return Sales` is deselected).
  - **Returns Rate**: $\text{Returns Rate} = \frac{\text{Returns}}{\text{Gross}} \times 100$ computed on the active metric (`Units` or `Value` via `returnsRateForMetric`, shown as `–` if $\text{Gross} \le 0$). A row is flagged when $\text{Returns Rate}_i > 1.5 \times \text{Portfolio Returns Rate}$ and its CY Gross Value materiality floor holds ($\text{CY Gross}_i \ge 10{,}000\text{ EGP}$).
- **Growth Concentration & Dominance Flag (`src/lib/insights.ts`)**:
  - **Top-$N$ Positive Share**: $\frac{\sum_{i=1}^{N} \Delta_i^+}{\sum_{\Delta_i > 0} \Delta_i}$ across rows with $\Delta_i > 0$.
  - **Top-$N$ Negative Share**: $\frac{\sum_{i=1}^{N} |\Delta_i^-|}{\sum_{\Delta_i < 0} |\Delta_i|}$ across rows with $\Delta_i < 0$.
  - **Dominance Flag**: Raised when $\frac{\max_i(\Delta_i^+)}{\sum_{\Delta_i > 0} \Delta_i} > 0.5$.
- **Customer Lifecycle Segments & Retention Metrics (`src/lib/metrics.ts`)**:
  - **Segments** (`GROWTH_BAND = 0.05`, evaluated using `!isZero` and `|PY|` so every non-zero customer is partitioned cleanly):
    - `New`: $\text{PY} = 0 \land \text{CY} \neq 0$
    - `Lost`: $\text{PY} \neq 0 \land \text{CY} = 0$
    - `Growing (>+5%)`: $\text{PY} \neq 0 \land \text{CY} \neq 0 \land \frac{\text{CY} - \text{PY}}{|\text{PY}|} > +5\%$
    - `Declining (<-5%)`: $\text{PY} \neq 0 \land \text{CY} \neq 0 \land \frac{\text{CY} - \text{PY}}{|\text{PY}|} < -5\%$
    - `Stable (±5%)`: $\text{PY} \neq 0 \land \text{CY} \neq 0 \land \left|\frac{\text{CY} - \text{PY}}{|\text{PY}|}\right| \le 5\%$ (including $0 \rightarrow 0$)
  - **Active Customers & Avg / Active**: `Active Customers` counts strictly positive net accounts ($\text{Count}(\text{CY} > 0)$ / $\text{Count}(\text{PY} > 0)$); `Avg / Active` divides total net sales (all rows, including negative-net-return accounts) by that active count.
  - **Retention & Cohort Ratios** (using all non-zero accounts with $\text{PY}_{\text{active}} = \sum_{\text{PY}_i \neq 0} \text{PY}_i$, so inclusion rules match between numerators and denominator):
    - **Net Retention (NRR)**: $\frac{\sum_{\text{PY}_i \neq 0 \land \text{CY}_i \neq 0} \text{CY}_i}{|\text{PY}_{\text{active}}|}$
    - **Gross Retention (GRR)**: $\frac{\sum_{\text{PY}_i \neq 0 \land \text{CY}_i \neq 0} \min(\text{CY}_i, \text{PY}_i)}{|\text{PY}_{\text{active}}|}$ (in $[0, 1]$ for positive-net cohorts; can fall below `0` on isolated negative-net-sales slices where net returns exceed sales)
    - **Lost Churn Rate**: $\frac{\sum_{\text{Lost}} \text{PY}_i}{|\text{PY}_{\text{active}}|}$ and **Contraction Rate**: $\frac{\sum_{\text{Retained, }\Delta_i < 0} |\Delta_i|}{|\text{PY}_{\text{active}}|}$ (satisfying $\text{GRR} + \text{Contraction Rate} + \text{Churn Rate} = 1$ when $\text{PY}_{\text{active}} > 0$)
    - **New-Business Rate**: $\frac{\sum_{\text{New}} \text{CY}_i}{|\text{PY}_{\text{active}}|}$ (satisfying $\text{NRR} + \text{New-Business Rate} = 1 + g$ when $\text{PY}_{\text{active}} > 0$)
- **KPI Cards (`src/components/KpiCards.tsx`, `src/lib/kpi.ts`)**:
  - Displays 5 auto-fit KPI cards side-by-side in a single horizontal row (`grid-cols-5`), each with an interactive `KpiInfoTooltip` (`i` formula popover):
    1. **Current Period**: CY total, Prior Period figure, conditional **Portfolio Share** pill (when `Line` / `Brand` / `Product` filters are active), and the **companion metric** (`Units` ↔ `Value` with YoY %).
    2. **YoY Growth %**: Headline YoY %, status pill, **latest-month pace** vs. period average (`Accelerating` / `Slowing` / `On pace` with a `±2pp` deadband), and an interactive monthly CY-vs-PY **`MonthlySparkline`** with per-month hover/focus tooltips.
    3. **YoY Growth ($\Delta$)**: Signed `CY − PY`, **Monthly Avg $\Delta$** pill (when 2+ months are active), **Top Driver / Top Detractor** preview synced to `driverLevel`, and a quick **`Drivers →`** button to expand and scroll to `#section-drivers`.
    4. **Active Customers**: CY active customer count with YoY %, **Avg / Active** (with YoY %), customer movement (`PY · +new · −lost`), and a quick **`Dynamics →`** button to expand and scroll to `#section-customer-dynamics`.
    5. **Returns Rate**: Metric-synced CY Returns Rate (`Units` or `Value`), `Elevated` alert badge (`> 1.25×` PY and `≥ 1%`), PY rate with percentage-point shift, `Returns` vs. `Gross` figures, and an inline **`Show in tables`** toggle synced with `showReturns`.
- **Table Value Columns**:
  - `PY`, `CY`, `YoY Growth` ($\Delta$), `YoY Growth %`, `Contrib. %` (with diverging inline magnitude bars), and optional `Returns %` (behind the `"Show returns"` toggle, with warning flags).

## Filtering & Cross-Filtering

- **TopBar Multi-Select Period Controls (`src/components/TopBar.tsx`, `src/lib/periods.ts`)**:
  - Displays the **Sales Growth Overview** header title and live period comparison banner in brown (`#6B3A1E` / `#7C4A28` in light mode; `#D6A77A` / `#C69568` in dark mode).
  - Alongside the **CY / PY** year selectors (with like-for-like comparison always enabled by default and a compact header without the dataset source badge), **Quarters** (`All Qs`) and **Months** (`All months`) use shared Excel-style searchable checkbox dropdowns (`src/components/CheckboxMultiSelect.tsx`).
  - Options are restricted strictly to Quarters and Months present in `CY ∪ PY`, cascading **Quarters → Months** while preserving and pruning existing Month include/exclude intent (`pruneCheckboxFilter`). Each period dropdown includes its own inline reset (`×`) and remains independent of Guide Report's **Reset filters**. With like-for-like enabled, the default unfiltered view (`All Qs` + `All months`) intersects overlapping **`CY ∩ PY`** months (e.g. `Jul–Nov-26 vs Jul–Nov-25` while PY lacks `Jan–Jun`), while explicit Quarter/Month selections always include every selected CY month and surface a banner warning for any months missing PY data (e.g. `no 2025 data for Jan–Mar`).
- **Guide Report Filters Bar (`src/components/Filters.tsx`)**:
  - Includes a collapsible chevron toggle (`ChevronUp` / `ChevronDown`, expanded by default) that hides only the tinted **Line → Brand → Product** and **Distributor** filter groups inside `#guide-report-body` while keeping the title, active filter count badge, active filter chips, and **Reset filters** visible, without resetting selections or clipping dropdown popovers.
  - Streamlined inline filter groups (omitting redundant group text badges) keep the title and all 4 filter triggers aligned on a single horizontal row on desktop (`lg:flex-nowrap`) with graceful truncation, while wrapping cleanly on tablet and mobile viewports.
  - Cascading product filter group (**Line** → **Brand** → **Product**) with searchable multi-select dropdowns (shared `src/components/SearchableMultiSelect.tsx`), removable summary chips, and a quick reset trigger. Selecting Lines scopes Brands; selecting Brands scopes Products.
  - Separate **Distributor** checkbox filter group (`src/components/CheckboxMultiSelect.tsx`, backed by `src/lib/checkboxFilter.ts`) next to the product group. All Distributors in the dataset (including `Ezaby`, while `levels.distributor` keeps `EXCLUDED_DISTRIBUTORS` filtered internally) start **checked by default**; unchecking boxes excludes them immediately at transaction level (`excludeDistributors` / `distributors` in the store and `excludeDistributors=` / `distributors=` in the URL hash, cleared by **Reset filters**). Includes a master tri-state `Select all` checkbox, search box, per-row **Only** shortcut, local draft-empty handling when unchecking all items, smart **Excluding:** / **Distributor:** summary chips, and one-way product scoping (`distributorOptions(meta, { lines, brands, items })`, backed by `meta.itemDistributors`) that preserves exclude/include intent across product selection changes.
- **Interactive Cross-Filter Chips (`src/components/DrillChips.tsx`)**:
  - Clicking bars, bubbles, treemap tiles, Growth Drivers rows, Defector Watchlist customers, or table filter buttons adds global cross-filter chips across `SubType`, `Chain`, `Distributor`, `Territory`, `Brick`, `Customer`, and `Item`.

## Growth Drivers, Customer Dynamics & Visual Insights

Every visual on the dashboard includes: (1) an `sr-only` text summary alternative (`GrowthDrivers` also includes an interactive **Chart / Table** toggle button), (2) full **dark-mode** support, (3) formatted tooltips via [`src/lib/format.ts`](src/lib/format.ts), and (4) a meaningful **empty state** with a filter reset button.

1. **Growth Drivers — Contribution Bridge & Narrative (`src/components/GrowthDrivers.tsx`, `#section-drivers`)**:
   - Deterministic plain-English headline banner (`buildHeadline`) covering 6 portfolio edge cases, accompanied by concentration chips (`Top 5` share of gains & `Top 1` detractor share of decline), a single-entity dominance warning badge (`>50%` of positive growth), and a metric-synced portfolio Returns Rate chip (`Returns rate %` vs `PY %`, highlighted when elevated `> 1.25×` PY and `≥ 1%`).
   - Interactive horizontal contribution waterfall (`buildWaterfall`) bridging `PY` → Top positive drivers → Top negative detractors → `Other growth / decline` → `CY` across `SubType`, `Chains`, `Territory`, or `Item`, alongside clickable Top-5 Contributors and Top-5 Detractors strips.
2. **Upgraded Monthly PY vs CY & YoY % (`src/components/MonthChart.tsx`)**:
   - Occupies the wider left column (`lg:col-span-7` in a 12-column desktop grid, aligned top-and-bottom with the Top-10 chart) as a chart-only Recharts `ComposedChart` pairing `PY` and `CY` bars (`maxBarSize={44}`, tightened Y-axis widths and horizontal margins) on the primary left Y-axis with a `YoY Growth %` line overlay on a secondary right Y-axis.
   - Displays a compact single-row header with the subtitle moved to a title tooltip and inline per-month `YoY %` pills, and keeps compact outside-end `PY`/`CY` bar value labels visible for up to 6 active months.
3. **Top-10 Growth Leaders / Decliners (`src/components/GrowthChart.tsx`)**:
   - Sits directly alongside Monthly Trend (`lg:col-span-5`) as a chart-only horizontal bar chart locked to **`YoY Δ`** ranking across any selectable level (`SubType`, `Chains`, `Territory`, `Brick`, `Customer`).
   - Uses tightened horizontal margins and Y-axis width (`115px`) to fit the narrower 5/12 column while keeping outside-end `YoY %` labels plus a bracketed 0-decimal bold blue **CY Share** of the filtered total (metric-synced: Units or Value), opposite-side label placement for declining bars, full hover tooltips, and colors from the shared Emerald / Rose palette (`src/lib/palette.ts`).
4. **Customer Dynamics — Retention, Cohort Bridge & Defector Watchlist (`src/components/CustomerDynamics.tsx`, `#section-customer-dynamics`)**:
   - **Local SubType Checkbox Filter**: An Excel-style checkbox dropdown (`src/components/CheckboxMultiSelect.tsx`, with customer counts per SubType) in the section header starts with all SubTypes **checked by default**, narrowing Customer Dynamics only by each customer's **primary** SubType. Its options come from the customers already shown (respecting the global Guide Report filters) and preserve exclude/include intent when global filters change. Includes a per-row **Only** shortcut, local draft-empty handling when unchecking all items, and a smart `Excluding SubType: ...` / `Filtered by SubType: ...` banner notice with a single **Show all SubTypes** reset.
   - **4-Card Retention KPI Strip**: `Active Customers`, `Avg / Active (Value / Units)`, `Retained Growth Share`, and `New Customer Growth Share`. Every card includes an interactive **`KpiInfoTooltip`** (`i` icon popover) explaining its plain-English business meaning and exact calculation formula.
   - **Clickable 5-Segment Lifecycle Table**: Breaks down `New`, `Growing (>+5%)`, `Stable (±5%)`, `Declining (<-5%)`, and `Lost` customer cohorts with `PY`, `CY`, `YoY Δ`, `YoY %`, and `Contrib. %`. Clicking any row filters the Customer table below and smooth-scrolls to `#table-customer`.
   - **Top-10 Lost Customers Defector Watchlist**: Ranks the largest lost accounts by `PY Lost` and `Contrib. %`, supports inline expansion to inspect the exact items each defector bought in PY, one-click customer drill filtering, a compact **`Active in another period`** sub-line badge (with month tooltip) when a lost customer had positive net purchases in outside-selection CY months, and `.xlsx` export (`Export watchlist` via `exportDefectorWatchlistToExcel`, appending a rightmost `Marker` column only when at least one exported customer is flagged).

## Multi-Level Stacked Tables, Item Drill-Down & Excel Export

Four dedicated stacked tables are rendered on the main dashboard page (`src/components/LevelTable.tsx`, `TABLE_LEVELS = ['subtype', 'chain', 'territory', 'customer']`):

1. **SubType Level (`subtype`)**:
   - Click any `SubType` row to expand its **Item** breakdown inline.
   - For the `Chain` row (`EXPANDABLE_SUBTYPES = ['Chain']`), click the **`N chains`** pill to expand the per-`Chain` breakdown inline; click any `Chain` child row to expand that chain's **Item** breakdown (3-level hierarchy: `SubType → Chain → Item`).
2. **Chains Level (`chain`)**: Dedicated table listing all named pharmacy chains directly (excluding blank and unassigned chain rows, and matching `SubType = Chain` 100%); click any chain row to expand its **Item** breakdown.
3. **Territory Level (`territory`)**: Click any territory row to expand its **Item** breakdown.
4. **Customer Level (`customer`)**: Shows `Customer Name`, `Brick (CY)`, and `SubType` (`+N` badges for historical values), plus an inline **`Active in another period`** badge (tooltip listing positive-net outside-selection CY months, e.g. `Feb, May 2026`) for Lost customers (`PY > 0, CY = 0`) whose total net purchases across outside-CY months passing all non-period filters are strictly positive (marker only — segment counts, retention metrics, status filter options, and search stay unchanged); click any customer row to expand its **Item** breakdown.

Each level table includes:
- **Export to Excel (`src/lib/exportExcel.ts`)**: One-click `.xlsx` export button in the table header (accessible even when collapsed) that exports a flat database-style sheet (one row per visible `level × Item` with repeated parent columns, frozen header row, Excel AutoFilter, no parent subtotal or Total row), raw numeric precision with 0-decimal percentage display formats, `Contrib. %`, optional `CY Gross` / `CY Returns` / `Returns %` columns, and (on the Customer sheet only when at least one exported customer is flagged) a rightmost `Marker` column formatted as `Active in another period (Feb, May 2026)` (`Export All Levels` in the Jump Bar exports all 4 stacked levels as separate tabs with side-by-side Units and Value columns, with the Customer sheet `Marker` column following the active UI metric).
- **Keyboard accessibility**: real `<button aria-expanded aria-controls>` chevron toggle, `aria-sort` on sortable headers, and `aria-rowcount`/`aria-rowindex`.
- **Search with `useDeferredValue`**: instant typing responsiveness without blocking table filtering.
- **Growth status filter** (`All`, `Growing`, `Declining`, `New`, `Lost`, plus `Stable (±5%)` on the Customer table).
- **Optional Returns Rate Column (`"Show returns"`)**: toggles a sortable `Returns %` column with automatic warning flags (`> 1.5×` portfolio returns rate and `CY Gross ≥ 10,000 EGP`).
- **Top / Bottom N** filter and **Section collapse toggle**.
- **Memoized virtualized scrolling** (`@tanstack/react-virtual` + `React.memo` row component).
- **Row-level cross-filter button** adding global drill-down chips.
- **Pinned Totals / Filtered Subtotal footer** with `Contrib. %` and `Returns %` reconciliation (automatically switches to `Filtered Subtotal` over visible rows whenever Search, Status, or Top/Bottom N is active).

## Sticky In-Page Navigation

- **Table Jump Bar (`src/components/TableJumpBar.tsx`)**: A sticky jump bar (`Filters / Top · Drivers · SubType · Chains · Territory · Customer Dynamics · Customer`) enables one-click smooth scrolling directly to any analytical section or level table (`4 levels stacked`), auto-expanding Guide Report (`expand-filters`), Growth Drivers (`expand-drivers`), Customer Dynamics (`expand-customer-dynamics`), or target tables (`expand-level`), plus one-click `Export All Levels`.

## Performance & State Architecture

1. **Granular Selectors (`useShallow`)**: Isolated Zustand store subscriptions prevent table re-renders when typing in the search boxes, switching chart levels, or switching driver levels.
2. **Concurrent Transitions (`useTransition`)**: Filter, period, and view switches are scheduled as low-priority transitions, keeping the user interface completely responsive.
3. **Code-Splitting & Lazy Loading**: All chart and analytical sections (`GrowthDrivers`, `MonthChart`, `GrowthChart`, `CustomerDynamics`) are lazily loaded with `Suspense` skeletons and isolated by an `ErrorBoundary`.
4. **URL Hash Synchronization (`useSyncExternalStore`)**:
   - Automatically synchronizes filter and view parameters in the URL hash (`metric`, `line`, `year`, `q`, `excludeQ`, `m`, `excludeM`, `lfl`, `brands`, `items`, `mainTypes`, `subTypes`, `distributors`, `excludeDistributors`, `territories`, `txTypes`, `drill`, plus optional `dlv` and `ret`), using backwards-compatible escaped comma encoding (`encodeListParam` / `decodeListParam`) so names with commas or special characters round-trip losslessly.
   - Uses `useSyncExternalStore` for browser navigation (Back/Forward) and validates all URL parameters against dataset metadata on load.
5. **Emerald / Rose Growth Palette (`src/lib/palette.ts`)**:
   - High-contrast `up` (`#059669`) and `down` (`#E11D48`) palette defined centrally in `tailwind.config.js` and exposed via CSS variables (`--color-up`, `--color-up-light`, `--color-up-vivid`, `--color-down`, `--color-down-light`, `--color-down-vivid`).
   - Exposed via `SHARED_PALETTE` in `src/lib/palette.ts` for consistent growth colors across charts in light and dark modes.

## Customer Identity, SubType/Chain Normalization & CY Brick / Territory Attribution

- **Unified Customer Identity**: Customers are keyed jointly by `CustomerID + CustomerName` so that a customer with the same ID and Name in PY and CY is always treated as **one single customer** even if their brick changed between PY and CY.
- **SubType & Chain Normalization**:
  - Rows with `SubType = 'Ezzaby'` / `'Ezaby'` are normalized to `SubType = 'Chain'` and `Chain = 'Ezzaby'`, removing `'Ezzaby'` from `SubType` altogether and consolidating all Ezzaby sales under `Chain = 'Ezzaby'`.
  - Any row with a non-empty named `Chain` is normalized to `SubType = 'Chain'`, guaranteeing that `SubType = 'Chain'` and the `Chains` table reconcile 100%.
  - Non-chain rows with `SubType = 'Retail'` (case-insensitive, trimmed, across any `MainType`) are normalized to `SubType = 'Private'`, removing `'Retail'` completely everywhere (including the Customer table's `+N` badge) and running before the `Stores + Private` rule.
  - Any customer having both `Stores` and `Private` (including normalized `Retail`) across their transactions (in PY or CY) is normalized to `SubType = 'Stores'` across all rows.
- **Updated True Brick, Territory & SubType (CY)**: Each customer's `Brick`, `Territory`, and (for non-chain customers) `SubType` from their most recent sales period (CY first) are treated as their updated true attributes across all historical (PY) and current (CY) transactions, ensuring like-for-like comparisons and 100% reconciliation between the `SubType` table and `Customer Dynamics`. Prior bricks and prior subtypes are preserved in the `+N` tooltip badges on the Customer table.

## Changing `EXPANDABLE_SUBTYPES`

To change which `SubType` rows offer an inline per-`Chain` breakdown on the **SubType Level** table, edit [`src/lib/config.ts`](src/lib/config.ts):

```ts
export const EXPANDABLE_SUBTYPES: readonly string[] = ['Chain'];
```

Any row under an expandable `SubType` whose `Chain` is empty/null is grouped into `(Unassigned / Independent)` so that child rows always sum exactly to the parent `SubType` row. Named chains are also displayed directly in the dedicated **Chains Level** table.

## Interactive Vector Sales Map (`?view=map`)

Click **"See in Maps"** in the top header (`src/components/TopBar.tsx`, styled with a smooth light-purple stop-light on/off glow animation around the pin icon and button border that holds steadily lit on hover/focus and honors `prefers-reduced-motion`) to open `./?view=map#<current-filters>&theme=<theme>` in a new browser tab. The map is code-split via `React.lazy()` so the main dashboard pays zero bundle overhead.

- **Data & Reconciliation**: Reuses the Web Worker and cached `public/data/sales.json.gz` paired with `public/data/bricks.json` (generated from `../bricks_mapped.xlsx` by `npm run convert-bricks` and automatically during `npm run convert`). Mapped + unmapped bricks reconcile identically to the Growth Report KPIs, with an inline notice whenever unmapped bricks are present.
- **Modes & Visuals**: Renders a **Bubbles-only** view defaulting to **YoY Growth** (Emerald/Rose/Slate with distinct `+` amber-ringed **New** and `×` hollow-ringed **Lost** markers for color-blind accessibility) with a toggle to **CY Sales** (blue sequential ramp + `−` red Net Negative badge). Bubbles use **square-root scaling** (area ∝ magnitude) with a 3-circle proportional legend and smoothly expand across zoom `8.5–14` so mode-matched inside-circle labels appear from **zoom 9+** (`YoY %` / `New` / `−100%` / compact `≥1,000%` such as `+1.2K%` in YoY mode; compact CY in CY mode) whenever a bubble is large enough to fit the text, replacing `+`/`×`/`−` glyphs cleanly with collision avoidance prioritizing larger bubbles. Hover tooltips show the active metric's CY figure alongside `YoY %` and `Δ` in YoY mode (e.g., `EGP 64,200` or `64,200 units`, matching CY mode formatting). Overlapping pins (`coLocated`) keep exact true coordinates and spread on click (**spiderfy**) into expanded labeled circles (`r = 22`) marked with an `Approx. location` badge.
- **Controls & Popups**: Places **Mode** (`YoY | CY`) and **Metric** (`Units | Value`) at the top of the control panel (above the conditional amber unmapped-bricks notice; panel KPI cards, the mobile collapsed KPI peek, and the Clusters/Heatmap `Layers` toggles are omitted so the period banner stays visible in the header). Includes full multi-select filter parity (`CY/PY`, `Quarters`, `Months`, `Line → Brand → Product`, `SubType`, `Distributor` exclusions, `DrillChips`) plus map-local cascading `Region → Governorate → Territory` Excel-style checkbox filters (all checked by default, uncheck to exclude, `"Only"` button, cascading intent-preserving pruning, and strict intersection for multi-governorate territories), with `Geography` (`Region`, `Gov`, `Territory`) and `Filters` (`Line`, `Brand`, `Product`, `SubType`, `Distributor`) stacked vertically at full panel width using full-width auto-scrolling dropdowns (while keeping `Quarters` and `Months` side-by-side), automatic viewport fitting (on initial load, visible-brick filter changes, Reset, and desktop Hide/Controls panel toggle, keeping the camera steady on display-only toggles), UTF-8 CSV export, responsive desktop side panel / mobile bottom sheet (with 2-button `Reset | CSV` footer), and click popups with `Brands | Items` tabs + **"Open in Growth Report ↗"**.
- **Basemaps & Environment**: Uses MapLibre GL JS v5 with self-hosted `@mapbox/mapbox-gl-rtl-text@0.3.0` (`public/map/mapbox-gl-rtl-text.js`, lazy-loaded from `document.baseURI`) and CARTO hosted vector styles (`Light`, `Street`, `Dark`), defaulting to **`Street`** (CARTO Voyager) in both light and dark UI themes with manual switching to `Light` or `Dark`. **CARTO requires an API key** — set `VITE_CARTO_API_KEY` in `app/.env.local` (or your host's env vars; see `app/.env.example`, never commit `.env.local`).

## Scripts

```bash
npm install            # Install dependencies
npm run convert        # Stream-convert Py 2025 + Cy 2026 Sem 1 + Cy 2026 .xlsx -> sales.json.gz (+ bricks.json & totals check)
npm run convert-bricks # Convert ../bricks_mapped.xlsx -> public/data/bricks.json
npm run check-totals   # Re-parse source workbooks and reconcile Source -> JSON -> dashboard level totals
npm run dev            # Start Vite dev server
npm run test           # Run Vitest unit, acceptance, reconciliation & export test suite (110 tests across 11 files)
npm run typecheck      # Run TypeScript compiler check (tsc --noEmit)
npm run build          # Typecheck and build production bundle to dist/
```
