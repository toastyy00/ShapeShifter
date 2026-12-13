# Auto Reshape DLMM — Design System

Register: **product** (operator instrument). Visual lane: monochrome terminal — square, dense, no radius, no shadow, no gradients. Accent is absence of color; state is carried by fill/border contrast plus a dot.

## Tokens (source: `packages/dashboard/tailwind.config.ts`)

| Token | Value | Use |
|---|---|---|
| `bg` | `#0a0a0a` | page canvas |
| `panel` | `#111111` | cards, tables |
| `panel2` | `#171717` | hover / selected row |
| `line` | `#262626` | borders, dividers |
| `line2` | `#333333` | hover border, focus border |
| `fg` | `#fafafa` | primary text, primary button fill |
| `muted` | `#a3a3a3` | secondary text |
| `dim` | `#737373` | labels, meta |
| `faint` | `#404040` | tertiary meta, placeholder |

Font: monospace stack (`ui-monospace, SFMono-Regular, JetBrains Mono, Menlo, Consolas`).
Radius: `0` everywhere (square is the identity). Shadow: none.

## Type scale (px)

`9` micro meta · `10` uppercase labels · `11` controls/body-small · `12` table/body · `13` names/emphasis · `18` page title & metric value.
Tracking: section labels `0.14em`; table headers `0.12em`; controls default.

## Spacing rhythm

4 / 8 / 20 (`gap-1`, `gap-2`, `gap-5`). Control padding `px-2 py-1`. Container padding `px-3 py-2`.

## Components (`packages/dashboard/src/components/ui.tsx`)

- **Button** — 24px high, `px-2 py-1`, `text-[11px]`, 1px border. Variants: default (muted→fg on hover), primary (inverted fill), danger (muted, hover to fg), ghost.
- **Toggle** — dot + label; ON = inverted fill, OFF = outline. Used for Auto/TP/SL and safety switches.
- **Badge** — dot + text, monochrome (no pill).
- **Card / CardHeader** — 1px `line` border, `panel` fill; header `text-[10px]` label + optional right slot.
- **PageHeader** — `text-lg` title, `text-[11px]` muted sub, right-aligned actions.
- **Metric strip** — 4 cells, `divide-x divide-line`, one border.
- **Input** — `inputClass` constant: `border-line`, `bg-bg`, `text-[12px]`, `focus:border-line2`.

## States

hover (`hover:border-line2`, `hover:bg-panel2`), focus (`focus:border-line2`), disabled (`opacity-40 cursor-not-allowed`), loading (`Opening…`, `Searching…`), empty (dashed `line` border), error (`border-fg` strip).

## Accessibility

Native `<button>`, `<select>`, `<input>`. Every unlabeled input carries `aria-label`. Focus is a visible border (`line2`), never removed. Toggle/button labels are visible text, not icon-only.

## Icons (`src/components/icons.tsx`)

Local inline SVG set. No icon library, no emoji. Stroke-only, `strokeWidth 1.5`, square caps, miter joins, `fill="none"`, `currentColor`. Sizes: 16 default, 14 dense rows, 20 mobile tabs. Status is shape + text: filled square (active), outlined square (paused), outlined circle (closed/off), check (success), x (failure), triangle (warn/error).

Set: `Grid`, `Layers`, `Wallet`, `Sliders`, `ArrowLeftRight` (flip), `RefreshCw` (auto), `Pause`, `Play`, `X` (close), `MoreHorizontal` (overflow), `Copy`, `Plus`, `Lock`, `AlertTriangle`, `Power` (e-stop), `ChevronDown`, `ChevronRight`, `Check`, `Info`, `ExternalLink`.

## Navigation & header

- Desktop `>=1024`: top header = brand + nav links + status cluster (mode pill LIVE/DRY with square shape, cluster, total SOL, E-STOP). E-STOP active = inverted fill + alert icon + `STOP`.
- Mobile `<1024`: single-line brand + mode pill (opens status sheet) + E-STOP icon button; fixed bottom tab bar (icon 20px above 9px uppercase label, active inverted), safe-area padded.
- Dry-run and emergency stop live only in the header (removed from Settings/Overview).

## Position card (`src/components/position-card.tsx`)

Header (pair, short id + copy, status shape, overflow) · price + PnL · RangeBar (active marker, entry tick, flip-trigger tick at `entryBinId - flipBins`) · CompositionBar (SOL-equivalent split via active price) · TP/SL toggle chips · actions (FLIP primary + AUTO). Overflow holds Pause and Close (Close confirms). Extended mode collapses Details (flips, pool + copy, opened date). Used by Overview and Positions (mobile); Positions uses a table at `>=1024`.

## Overlays

`Overlay` (portal, focus trap, Escape/backdrop, body scroll lock): right drawer on desktop, bottom sheet on mobile/tablet; `variant="dialog"` for confirmations. `Menu` (overflow): bottom-sheet on mobile, portal-fixed dropdown on desktop so table scroll cannot clip it. No rounding, 1px `line` border, `bg-panel`.

