# Supabase Design System — Reference for Redesign

Source: https://supabase.com/design-system (fetched 2026-08-29). This is a token/pattern reference distilled from Supabase's public design-system docs, meant to guide a redesign of this project's UI. Supabase's system is "inspired by Radix, shadcn/ui and Geist" and is built on Tailwind CSS with CSS-variable-based theming (Radix Colors under the hood).

## 1. Philosophy

- **Semantic tokens over raw colors.** Never hardcode hex/Tailwind color numbers in components — use semantic classes (`bg-surface-100`, `text-foreground-light`, `border-control`) so themes (light/dark/deep-dark) update globally from one place.
- **Layered surfaces, not borders-everywhere.** Depth is communicated through a small stack of surface levels (`bg-surface-100/200/300`) rather than heavy shadows or many nested borders.
- **Muted by default, color with intent.** Most UI is neutral gray; brand green and semantic colors (destructive/warning) are reserved for specific meaning, not decoration.
- **Accessibility is load-bearing.** Every interactive control gets a consistent focus ring, keyboard reachability, and `:focus-visible`-only indicators (never remove focus outlines without a replacement).

## 2. Color System

Built on `@radix-ui/colors`, extended with a custom Brand scale. Six primitive tokens anchor everything: `background`, `foreground`, `border`, `brand`, `warning`, `destructive`.

### Backgrounds (surface stack — use ascending levels for stacked/overlapping UI)
| Token | Use |
|---|---|
| `bg` / `bg-200` | Page base background |
| `bg-surface-75/100/200/300/400` | Panels; each level up = one layer higher (card → dropdown → popover over dropdown, etc.) |
| `bg-alternative` / `bg-alternative-200` | Inverted background (e.g. code blocks, contrast blocks) |
| `bg-control` | Form inputs & controls |
| `bg-overlay` / `bg-overlay-hover` | Menus, dropdowns, popovers |
| `bg-dialog` | Modal/dialog surface |
| `bg-muted` | De-emphasized fills |
| `bg-selection` | Selected row/item highlight |
| `bg-button` | Button fill (paired with `border-button`) |

### Text
| Token | Use |
|---|---|
| `text-foreground` | Primary text |
| `text-foreground-light` | Secondary text |
| `text-foreground-lighter` | Tertiary/placeholder-adjacent text |
| `text-foreground-muted` | Disabled/very low emphasis |
| `text-contrast` | Max-contrast text (e.g. on colored fills) |
| `text-brand` | Supabase-green text, AA-contrast checked in both themes |
| `text-destructive` / `text-warning` | Semantic status text |

### Borders
`border` (default) → `border-secondary` (subtler) → `border-strong` (hover/focus emphasis) → `border-stronger` (max emphasis) → `border-control` (inputs) → `border-overlay` (menus/dialogs) → `border-button` / `border-button-hover`.

### Semantic scales
`brand`, `destructive`, `warning` each ship as a **200–600 shade ramp plus a `DEFAULT`**, e.g. `bg-destructive-200` (subtle fill) … `bg-destructive-600` (strong fill), `text-destructive`, `border-destructive`. Use the low numbers (200–300) for subtle backgrounds/badges, mid (400–500) for borders/icons, high (600) for solid fills like primary destructive buttons.

### Opacity
Every color token supports Tailwind's slash-opacity modifier: `bg-surface-300/50`, `bg-overlay/90`, etc. — prefer this over separate "muted" variants when you just need a translucent version of an existing token.

### Themes
Light, Dark ("Classic dark"), **Deep dark**, and System (follows OS). All theme swaps happen by changing CSS variable values, not by branching Tailwind classes in components.

## 3. Typography

- Exact font stack/scale lives in Supabase's `typography.scss` (not fully exposed via public docs), but the documented conventions to follow:
  - **`text-code-inline`** — utility class for inline `<code>`/code-like content (monospace, subtly padded/bg).
  - **`text-brand-link`** — Supabase-green link text, contrast-checked for both themes.
  - Recommended stack for this kind of system: a clean geometric/humanist sans (Supabase uses **Custom sans + Söhne-like grot**, safe equivalent: **Inter** or **system-ui**) for UI text, and a monospace (Supabase uses **Office Code Pro / Source Code Pro style**, safe equivalent: **JetBrains Mono** or `ui-monospace`) for code/technical values.
  - Keep a small, disciplined type scale (e.g. 12/13/14/16/18/21/24/32px) rather than many ad hoc sizes; use `font-medium`/`font-semibold` sparingly for emphasis instead of introducing new sizes.

## 4. Components (Atoms) — key conventions

**Button**
- Variants: `primary` (data insertion, confirm purchase, strong positive action), `default` (dialogs/nav, most common), `secondary` (non-critical changes), `warning` (actions with side effects), `destructive` (irreversible/deletion only), `outline` (secondary emphasis), `ghost`/`text` (minimal emphasis), `link` (text-styled).
- Sizes: `tiny → small → medium → large → huge`.
- States: rest, hover, loading (inline spinner replaces/accompanies label), disabled (`tabIndex={-1}`, removed from tab order), icon-left/icon-right slots.
- Split-button pattern: primary action + adjoining dropdown trigger, shared border radius, no double border at the seam, one shared focus-ring behavior.
- Rule of thumb: **reserve `destructive` for genuinely destructive, hard-to-undo actions** — don't use it for generic "cancel"/negative actions.

**Card**: `CardHeader` (title + description) → `CardContent` → `CardFooter` (actions). Keep one card = one concern; don't nest cards.

**Input**: supports default, disabled, file, label-paired, and input+button composite (e.g. input with trailing copy/action button) patterns. Use `border-control` / `bg-control`, and the shared `focus-ring` utility (never a custom one-off focus style).

**Badge / Alert**: use the semantic 200-level background with matching text/border tone (e.g. `bg-warning-200` + `text-warning` + `border-warning-400`) rather than solid 600-level fills, which are reserved for buttons.

**Dialog / Dropdown Menu / Select / Tabs / Accordion / Tooltip / Checkbox / Table**: all documented as Radix-based atoms — behavior (keyboard nav, focus trap, portal rendering) comes from Radix primitives; only visual tokens are Supabase-specific. When rebuilding any of these, start from Radix Primitives + these color/spacing tokens rather than hand-rolling behavior.

## 5. UI Patterns (Fragments)

Documented pattern categories worth mirroring:
- **Forms** — consistent label/help-text/error placement, inline validation.
- **Tables** — dense data display with sticky headers, row hover using `bg-selection`/`focus-inset`.
- **Charts** — consistent semantic coloring (don't reuse brand green for every series — reserve it for the "primary"/highlighted series).
- **Navigation** — persistent sidebar + header, with a "Skip to Content" as the very first focusable element.
- **Modality** (dialogs/sheets/popovers) — use the overlay + dialog surface tokens, trap focus, restore focus on close.
- **Empty states** — icon/illustration + short explanation + primary action, using `text-foreground-lighter` for the supporting copy.
- **Connect interstitials** — pattern for "connect this feature to X" prompts; useful if this project has integration/setup gating flows.

## 6. Accessibility rules to carry over

- Use `:focus-visible`, never bare `:focus`, so focus rings only appear for keyboard users.
- Every interactive element must be keyboard-reachable (`tabIndex={0}`), disabled ones excluded (`tabIndex={-1}`).
- Use one shared `focus-ring` utility (offset ring) for buttons/inputs/controls, and `focus-inset` (inset outline) for dense rows like table rows — don't invent per-component focus styles.
- Don't animate focus ring appearance/disappearance — use `transition-colors` if anything.
- Radio groups: only the first item is Tab-stoppable; arrow keys move selection, Space/Enter activates.
- Provide skip-links for persistent header/sidebar layouts.

## 7. How to apply this to the current project

1. Audit current CSS/Tailwind config for hardcoded colors (`#hex`, `gray-500`, etc.) and replace with semantic CSS variables following the `background/foreground/border/brand/warning/destructive` primitive model above.
2. Introduce a `bg-surface-{75,100,200,300}` style layering scale instead of ad hoc shadows for panel-over-panel depth.
3. Standardize buttons into the variant set above (primary/default/secondary/warning/destructive/outline/ghost/link) and audit existing buttons for destructive-color misuse.
4. Add a single shared `focus-ring` / `focus-inset` utility and apply it uniformly; remove one-off `outline: none` without replacement.
5. Pick one sans (Inter or system-ui) and one mono (JetBrains Mono) font, define a small type scale, and stop introducing new font-sizes ad hoc.
6. If light/dark theming isn't centralized yet, move colors to CSS custom properties (`--color-*`) so theme switching doesn't require touching component markup.

## 8. Gaps / not publicly exposed

Supabase's public docs (as fetched) don't expose exact hex values, the precise pixel type scale, or exact border-radius/shadow tokens — those live in their private `typography.scss` and Tailwind config in the `supabase/supabase` monorepo. Treat section 3's font suggestions and section 6.5's radius/shadow guidance as reasonable stand-ins inspired by the same shadcn/ui + Radix lineage Supabase cites, not verbatim Supabase values. If exact fidelity matters, inspect supabase.com's shipped CSS via browser devtools (computed `--colors-*` variables) rather than relying on docs text.
