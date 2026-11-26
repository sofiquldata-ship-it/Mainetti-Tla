---
name: Mainetti TLA Enterprise Operations
colors:
  surface: '#faf8ff'
  surface-dim: '#d2d9f4'
  surface-bright: '#faf8ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f3ff'
  surface-container: '#eaedff'
  surface-container-high: '#e2e7ff'
  surface-container-highest: '#dae2fd'
  on-surface: '#131b2e'
  on-surface-variant: '#594141'
  inverse-surface: '#283044'
  inverse-on-surface: '#eef0ff'
  outline: '#8c7071'
  outline-variant: '#e0bfbf'
  surface-tint: '#b02a3e'
  primary: '#7b001f'
  on-primary: '#ffffff'
  primary-container: '#9e1b32'
  on-primary-container: '#ffb0b3'
  inverse-primary: '#ffb3b5'
  secondary: '#006c49'
  on-secondary: '#ffffff'
  secondary-container: '#6cf8bb'
  on-secondary-container: '#00714d'
  tertiary: '#1f1ab3'
  on-tertiary: '#ffffff'
  tertiary-container: '#3b3bc9'
  on-tertiary-container: '#bebfff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdada'
  primary-fixed-dim: '#ffb3b5'
  on-primary-fixed: '#40000c'
  on-primary-fixed-variant: '#8f0c28'
  secondary-fixed: '#6ffbbe'
  secondary-fixed-dim: '#4edea3'
  on-secondary-fixed: '#002113'
  on-secondary-fixed-variant: '#005236'
  tertiary-fixed: '#e1e0ff'
  tertiary-fixed-dim: '#c0c1ff'
  on-tertiary-fixed: '#07006c'
  on-tertiary-fixed-variant: '#2f2ebe'
  background: '#faf8ff'
  on-background: '#131b2e'
  surface-variant: '#dae2fd'
typography:
  headline-xl:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 22px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 22px
  body-md:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
  kpi-metric:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 30px
    letterSpacing: -0.02em
  kpi-metric-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 38px
    letterSpacing: -0.03em
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.02em
  data-mono:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: -0.01em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1.25rem
  space-xl: 1.75rem
---

## Brand & Style
The design system establishes a high-density, mission-critical workspace built for manufacturing line managers, supply chain operators, and enterprise auditors. The visual identity embodies precision, structured rigor, and operational clarity. It avoids decorative fluff in favor of immediate data legibility, swift triage, and dependable ergonomic workflows under prolonged screen exposure.

The aesthetic follows an elevated Corporate/Modern standard engineered for complex enterprise resource planning (ERP):
- **Structured Precision:** Crisp delineation of workspace zones, clear grid discipline, and strict visual weights that allow operators to parse high-density production status cards, order balances, and floor inventories without cognitive exhaustion.
- **Controlled Accents:** The deep corporate crimson (#9E1B32) anchors primary authority and primary system triggers, while standardized operational status accents (emerald, amber, indigo) convey unambiguous system state signals.
- **Operational Ergonomics:** A light, high-contrast palette calibrated to reduce glare in industrial back-offices and operations command centers.

## Colors
The palette organizes high-density ERP modules into instantly decipherable visual tiers.

### Functional Palette Hierarchy
- **Primary Brand Crimson (`#9E1B32`):** Primary command actions, active navigation anchors, top-level system identity, and structural keyline headers. Darker tone (`#7D1527`) supports pressed states and critical summary metrics. Soft tint (`#F9EBEE`) serves as interactive row hover feedback and low-impact operational alerts.
- **Success & Floor Progress (`#10B981`, `#059669`):** Direct indication of completed operations, running lines, passed quality inspections, and on-target shipments.
- **Alert & Balance Delays (`#F59E0B`, `#D97706`):** Applied exclusively to bottleneck alerts, holds, pending PO deliveries, and audit discrepancies.
- **Supply Tracking & Indigo Accent (`#6366F1`):** Supplier procurement orders, external transit vectors, and material inbound tracking indicators.
- **Surface & Canvas Architecture:**
  - Base Application Canvas: `#F8FAFC` to `#F1F5F9`.
  - Elevated Container & Data Surfaces: Pure `#FFFFFF`.
  - Gridlines & Dividing Keylines: Structural `#E2E8F0` with subtle state borders in `#CBD5E1`.
- **Typographic Slate Scale:**
  - High-emphasis Headings & Values: `#0F172A`
  - Body Text & Column Descriptions: `#334155`
  - Field Metadata & Sub-labels: `#64748B`
  - Inactive / Placeholder Data: `#94A3B8`

## Typography
Inter delivers uncompromised legibility across complex multi-column layouts, deep ledger views, and real-time inventory trees.

- **Tabular Numerics:** All numeric values, batch numbers, PO identifiers, and inventory stock tallies must enforce CSS `font-variant-numeric: tabular-nums` to guarantee strict vertical alignment across rows.
- **Vertical Density:** Line heights are calibrated tight (between 1.25x and 1.4x) to maximize above-the-fold operational context without causing line collisions.
- **Information Hierarchies:** Critical operational counters utilize `kpi-metric` or `kpi-metric-lg` paired directly with a high-contrast uppercase `label-sm` metadata tracker for unambiguous status identification at a distance.

## Layout & Spacing
The layout model employs a compact, high-efficiency 12-column responsive fluid grid structured for full-viewport enterprise management dashboards.

- **Screen Canvas Architecture:** 
  - Fixed left utility rail/sidebar (64px collapsed, 240px expanded) for factory location, module switching, and production line selection.
  - Sub-header sticky operational bar for global time filters, batch search, and export actions.
  - Multi-tier dynamic viewport layout with 16px (`gutter`) column gaps and 24px (`margin`) outer edge boundaries.
- **Density Guidelines:**
  - `space-xs` (4px): Inline indicator spacing, pill tag padding, icon-to-label separation.
  - `space-sm` (8px): Table cell vertical padding, compact input interior padding, stacked metric tags.
  - `space-md` (12px): Standard form element gap, filter toolbar spacing, card internal content stack.
  - `space-lg` (20px): Card padding, KPI container separation, panel sections.
  - `space-xl` (28px): Main operational zone dividers, major section breaks.
- **Breakpoints:**
  - Desktop (>1440px): 12 columns, 4-up KPI stat clusters, side-by-side data table with detail inspection drawer.
  - Laptop / Compact Station (1024px - 1439px): 12 columns, 2-up KPI cards, tabbed data table and inspector.
  - Tablet Field Terminal (<1023px): 6 columns, stacked metrics, horizontal scrolling data matrices with fixed frozen primary columns.

## Elevation & Depth
In alignment with mission-critical manufacturing workflows, the system minimizes soft blur shadows in favor of structural tonal layering and crisp containment lines.

- **Surface Layering:**
  - Base Level (Canvas): `#F8FAFC`
  - Component Container: `#FFFFFF` encased in a crisp 1px `#E2E8F0` border.
  - Popover / Dropdown Menus: Solid `#FFFFFF` with a 1px border (`#CBD5E1`) and an ultra-subtle directional shadow (`0 4px 12px rgba(15, 23, 42, 0.08)`).
- **Crisp Structural Accents:**
  - High-priority status indicators and active panel states utilize a solid 3px structural accent border (e.g., `#9E1B32` for focused operations, `#10B981` for active healthy batch runs, `#F59E0B` for critical holds). These borders are placed on the left or top perimeter of cards to give instant peripheral signals without increasing drop-shadow clutter.
- **Interactive Modals:** Flat backdrop scrim (`rgba(15, 23, 42, 0.45)`) combined with elevated white panels using `#0F172A` keyed containment lines to maintain visual anchor points.

## Shapes
A controlled, uniform corner radius structure ensures consistent visual cohesion throughout all forms, surfaces, and badges.

- **Base Radius (0.5rem / 8px):** Applied to standard interactive controls, buttons, text fields, operational status cards, and table row groupings.
- **Large Radius (`rounded-lg` / 1rem / 16px):** Reserved for elevated analytics dashboards, master summary envelopes, and slide-over execution sheets.
- **Extra-Large Radius (`rounded-xl` / 1.5rem / 24px):** Reserved strictly for modal wrappers and primary floating workspace shells.
- **Pills / Round:** Restricted strictly to operational status badges, count tags, and discrete system health chips to create strong geometric contrast against rectilinear data tables.

## Components

### Buttons
- **Primary:** Filled crimson (`#9E1B32`) with white text, font weight 600, height 36px (dense) or 40px (default), `border-radius: 8px`. Hover: `#7D1527`. Active: `#630E1D`.
- **Secondary / Action Outlined:** White background, 1px border (`#CBD5E1`), text `#334155`. Hover: `#F1F5F9` background, border `#94A3B8`.
- **Operational Trigger (Emerald / Warning):** Solid background matching the semantic state (`#10B981` or `#F59E0B`) with pure white text, strictly used for "Release Batch", "Clear Line", or "Hold Shipment".

### KPI & Metric Cards
- White background (`#FFFFFF`) with a 1px perimeter border in `#E2E8F0` and `rounded-xl` (16px) contour.
- Optional 3px solid accent border on the left edge denoting status (Crimson for volume, Emerald for yield efficiency, Amber for delayed deliveries, Indigo for open POs).
- Metric text displayed using `kpi-metric-lg` with `font-variant-numeric: tabular-nums`, coupled with an uppercase muted tracking subtitle (`label-sm`).

### Data Tables & Workbenches
- **Header Row:** Background `#F8FAFC`, height 36px, bottom border 1px solid `#CBD5E1`. Header text uses `label-sm` in `#64748B`.
- **Body Rows:** Height 40px for dense view, 48px for standard. Bottom border 1px solid `#F1F5F9`. Hover background `#F9EBEE` at 40% opacity or `#F8FAFC`.
- **Active / Selected Row:** Border-left 3px solid `#9E1B32`, background `#F9EBEE`.
- **Cell Content:** Text uses `body-md` in `#0F172A`. Identifiers (SKUs, PO numbers, Batch lot tags) utilize `data-mono` styling with tabular numbers.

### Chips & Badges
- Pill-shaped (`border-radius: 9999px`), padding 2px 8px, font size 11px, weight 600.
- **Active / Running:** Background `#ECFDF5`, text `#065F46`, border 1px solid `#A7F3D0`.
- **Pending / Balance Hold:** Background `#FFFBEB`, text `#92400E`, border 1px solid `#FDE68A`.
- **Inbound Supplier PO:** Background `#EEF2FF`, text `#3730A3`, border 1px solid `#C7D2FE`.
- **Critical Deviation:** Background `#F9EBEE`, text `#7D1527`, border 1px solid `#F3C5CD`.

### Input Fields & Selectors
- Height 36px (compact operational default). Background `#FFFFFF`, border 1px solid `#CBD5E1`, border-radius 8px, font size 13px.
- Focus: Border color `#9E1B32`, outline 2px solid rgba(158, 27, 50, 0.15).
- Inline search bars in table headers feature an integrated shortcut tag (e.g., `⌘K`) and clear hit-states.

### Checkboxes & Selection Controls
- Checkbox dimensions 16x16px, border 1.5px solid `#94A3B8`, border-radius 4px.
- Selected state: Background `#9E1B32`, border-color `#9E1B32`, with an internal white vector checkmark. Indeterminate state uses a solid white horizontal bar.