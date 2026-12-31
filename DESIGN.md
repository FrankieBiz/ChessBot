---
name: ChessBot
description: Private, offline chess game review with Stockfish 19 in the browser.
colors:
  bg: "#11100e"
  bg-elevated: "#181714"
  surface: "#1e1d1a"
  surface-2: "#262420"
  surface-hover: "#2f2c27"
  border: "rgba(255, 255, 255, 0.085)"
  border-strong: "rgba(255, 255, 255, 0.14)"
  border-subtle: "rgba(255, 255, 255, 0.05)"
  text: "#f3f1ec"
  text-secondary: "#c8c5be"
  text-muted: "#9c998f"
  accent: "#81b64c"
  accent-bright: "#97cf5e"
  accent-shadow: "#52782d"
  danger: "#e0524f"
  warning: "#eb9338"
  inaccuracy: "#f7c631"
  brilliant: "#26c6da"
  grade-brilliant: "#26c6da"
  grade-great: "#5c8bb0"
  grade-best: "#81b64c"
  grade-excellent: "#96bc4b"
  grade-good: "#a2b578"
  grade-book: "#a88865"
  grade-inaccuracy: "#f7c631"
  grade-mistake: "#e68a2e"
  grade-miss: "#f26b5e"
  grade-blunder: "#ca3431"
  board-tournament-light: "#f0ead6"
  board-tournament-dark: "#5f7d4e"
  board-tournament-last-move: "#e6c93c"
  board-edge: "#1a1916"
  played-move-amber: "#e0a43a"
  arrow-casing: "#14120f"
  arrow-best: "#81b64c"
  arrow-reply: "#e8823c"
  arrow-threat: "#e0524f"
  arrow-best-colorblind: "#56b4e9"
  arrow-reply-colorblind: "#e69f00"
  arrow-threat-colorblind: "#d55e00"
typography:
  figure:
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "24px"
    fontWeight: 700
    lineHeight: "32px"
    letterSpacing: "-0.02em"
    fontFeature: '"tnum"'
  title:
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "16px"
    fontWeight: 700
    lineHeight: "24px"
  body:
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
    fontFeature: '"tnum"'
  label:
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "13px"
    fontWeight: 600
    lineHeight: "20px"
  caption:
    fontFamily: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
  notation:
    fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    fontSize: "12px"
    fontWeight: 700
    lineHeight: "16px"
    fontFeature: '"tnum"'
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "8px"
spacing:
  s-1: "4px"
  s-2: "8px"
  s-3: "12px"
  s-4: "16px"
  s-5: "20px"
  s-6: "24px"
  s-8: "32px"
  gutter: "24px"
  control-h: "32px"
  content-max: "1320px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#0f1609"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.accent-bright}"
  button-secondary:
    backgroundColor: "rgba(255, 255, 255, 0.05)"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "32px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-hover}"
  button-icon:
    backgroundColor: "rgba(255, 255, 255, 0.05)"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.sm}"
    size: "32px"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.sm}"
    height: "32px"
  button-quiet-hover:
    backgroundColor: "{colors.surface-hover}"
    textColor: "{colors.text}"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.text-muted}"
    typography: "{typography.label}"
    height: "44px"
  panel:
    backgroundColor: "{colors.bg-elevated}"
    rounded: "{rounded.lg}"
    padding: "16px"
  modal:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    width: "520px"
  move-cell-active:
    backgroundColor: "rgba(129, 182, 76, 0.14)"
    textColor: "{colors.text}"
    typography: "{typography.label}"
  grade-badge:
    textColor: "{colors.bg}"
    rounded: "50%"
    size: "min(28px, 5.25%)"
  chesscom-review-button:
    backgroundColor: "#262421"
    textColor: "#f3f1ec"
    rounded: "8px"
    padding: "10px 16px"
    height: "44px"
  chesscom-review-button-hover:
    backgroundColor: "#302e2a"
---

# Design System: ChessBot

This is ChessBot's visual contract. Product facts, users, anti-goals and brand words are in [PRODUCT.md](PRODUCT.md). Together the two files replace the old `.impeccable.md`, because Impeccable 4.13.11 loads `PRODUCT.md` and `DESIGN.md` and does not read `.impeccable.md`.

It covers the review page (`review.html`, `review.css`, `review.js`), the Practice page (`practice.html`, `practice.css`, `practice.js`) and the Chess.com content script (`content.css`, `content.js`). The source of truth is the custom properties at the top of `review.css`; `practice.css` reuses them. The frontmatter above holds the tokens and is normative. Where this text and the code disagree, the code is right and this file is out of date.

`npm run ui:gate` (`scripts/ui-slop-gate.sh`) enforces the rules marked **Gate** below. Anything the owner has not confirmed is marked **Unconfirmed** and listed in [Unconfirmed](#unconfirmed).

## Overview

**Creative North Star: "Studio Dark"**

"Studio Dark UI" is the name `review.css` gives its own look. Picture a dark, quiet analysis room where the board is the brightest object. Classic Staunton pieces sit on a cream and olive tournament board, and the notation reads like a scoresheet. The chrome stays neutral and warm, and colour is spent on chess meaning: grades, arrows and the last move.

Quality shows in restraint and finish rather than effects. There are no gradients, no glows and no novelty motion. Numbers line up, coordinates align, spacing sits on one 4 px scale and radii stop at 8 px.

The room metaphor follows the brand words in PRODUCT.md (tournament, precise, calm), which are **Unconfirmed**.

**Key Characteristics:**

- Dark only: warm near-black surfaces with a warm off-white text.
- One accent, the Best-grade green, which is also the knight in the icon.
- Colour carries meaning. Grade colours are used only for grades.
- Depth comes from borders and tonal steps. One shadow, for floating layers only.
- One 4 px spacing scale, 32 px controls, radii from 4 to 8 px.
- Motion is brief, uses only transform and opacity, and settles at once under reduced motion.

## Colors

A warm charcoal ramp, a warm off-white text ramp, one green accent and a fixed set of semantic chess colours.

### Neutral

| Token | Value | Use |
| :- | :- | :- |
| `--bg` | `#11100e` | Page background, a warm near-black |
| `--bg-elevated` | `#181714` | Header band, board frame and inspector panels |
| `--surface` | `#1e1d1a` | Cards, modals, drawers, transport buttons |
| `--surface-2` | `#262420` | Nested controls and pressed fills |
| `--surface-hover` | `#2f2c27` | Hover fill |
| `--border` | `rgba(255, 255, 255, 0.085)` | Default hairline around panels and controls |
| `--border-strong` | `rgba(255, 255, 255, 0.14)` | Hovered or emphasised edges |
| `--border-subtle` | `rgba(255, 255, 255, 0.05)` | Dividers inside a panel |
| `--text` | `#f3f1ec` | Primary text, a warm off-white |
| `--text-secondary` | `#c8c5be` | Secondary text |
| `--text-muted` | `#9c998f` | Captions, meta and inactive tabs |

Small translucent white fills (`rgba(255, 255, 255, 0.03)` to `0.1`) step controls up from their panel on hover and press.

### Primary

- **Accent green** (`--accent`, `#81b64c`): the one brand accent. Primary buttons, the active tab underline, the selected chip border, the review progress fill and the "best move" arrow. It is the Best grade colour and the knight in the icon.
- **Accent bright** (`--accent-bright`, `#97cf5e`): the primary button's hover fill and every keyboard focus ring.
- **Accent shadow** (`--accent-shadow`, `#52782d`): the dark end of the accent.
- **Accent tint** (`rgba(129, 182, 76, 0.14)`): the selected state of move cells, theme and piece chips, and the practice focus badge.
- Text on the accent is a dark green-black, `#0f1609` (7.66:1 on `--accent`).

### Status

- **Danger** (`--danger`, `#e0524f`): bad-move arrows, the threat arrow and error borders. It is 4.41:1 on `--surface`, below AA for small text, so error text uses a lighter red: `#fca5a5` in panels and `#ec8a87` for the games-list error title.
- **Warning** (`--warning`, `#eb9338`): warnings and notices.

### Move grades

Grade colours are semantic. Use them only for grades, the advantage chart and arrows that carry a grade. The values live in `engine.js` (`CLASSIFICATIONS`), with Book in `review.js` (`BOOK_CLASSIFICATION`). `--inaccuracy` and `--brilliant` mirror two of them as CSS tokens.

| Grade | Symbol | Colour |
| :- | :- | :- |
| Brilliant | `!!` | `#26c6da` |
| Great | `!` | `#5c8bb0` |
| Best | `★` | `#81b64c` |
| Excellent | `✓` | `#96bc4b` |
| Good | `•` | `#a2b578` |
| Book | `📖` | `#a88865` |
| Inaccuracy | `?!` | `#f7c631` |
| Mistake | `?` | `#e68a2e` |
| Miss | `×` | `#f26b5e` |
| Blunder | `??` | `#ca3431` |

Text on a grade colour is `#11100e`, or white where dark text would fall below 4.5:1 (`review.js`, the contrast picker near line 248). Every grade also has a glyph (`grade-icons.js`) and a name, so colour is never the only signal.

### The board

The default theme is **Tournament**: the classic vinyl tournament board.

| Part | Value |
| :- | :- |
| Light squares | cream `#f0ead6` |
| Dark squares | olive `#5f7d4e` |
| Coordinates | the opposite square colour |
| Last move (`--last-move`) | `#e6c93c` at 50% opacity |
| Board edge | a single 1 px ring, `#1a1916` |
| Evaluation rail | ivory `#f0ead6` over charcoal `#2a2824` |

The other themes are options, picked in Settings under Board (see [Board settings](#board-settings)):

| Theme | Light | Dark | Last move |
| :- | :- | :- | :- |
| Emerald | `#ecebd0` | `#6f9654` | `#f2d94a` |
| Slate | `#dde2ea` | `#647891` | `#f0c84a` |
| Walnut | `#efdfc6` | `#9c7048` | `#f4d35a` |

Pieces: **Staunton** is the default, the Cburnett set from Wikimedia Commons shipped with cm-chessboard as `standard.svg` (CC BY-SA 3.0). **Staunty** is kept as an option (CC BY-NC-SA 4.0). A new piece set must be a classic tournament design (`board-setup.js`, `PIECE_SETS`).

Board markers and arrows carry meaning:

| Mark | Colour |
| :- | :- |
| Played move: wash on the origin square, corner marks on the destination | amber `#e0a43a` (28% and 95% opacity) |
| Best line, Stockfish's move in a variation, **Show better move**, Practice's answer | `--arrow-best`, accent green `#81b64c` |
| Opponent's reply (**Show reply**, and the replying side's moves in **Play reply line**; the other side's moves there draw as best-line arrows) | `--arrow-reply`, orange `#e8823c` |
| Threat (X) | `--arrow-threat`, danger red `#e0524f` |
| Drawn arrows and circles (`review.js`, `SHAPE_STROKE`) | green `#15781b`, red `#882020`, blue `#003088`, yellow `#e68f00` |

### Arrows

Every engine arrow is one component (`board-shapes.js`, `arrowParts`), drawn in the review's shape layer (`#shapeLayer`, an `<svg viewBox="0 0 8 8">` over the board, in square units) and in the same layer on Practice. cm-chessboard's Arrows extension stays registered but draws nothing. The tokens live in the `review.css` `:root` and are a deliberate extension of the board palette:

| Token | Value | Use |
| :- | :- | :- |
| `--arrow-casing` | `#14120f` | The dark casing under every engine arrow. It carries the 3:1 contrast against light and dark squares |
| `--arrow-best` | `#81b64c` (= `--accent`) | Best line and better move |
| `--arrow-reply` | `#e8823c` | Opponent's reply |
| `--arrow-threat` | `#e0524f` (= `--danger`) | Threat |
| `--arrow-core` / `--arrow-casing-w` | `0.17` / `0.25` square | Core and casing widths (Standard) |
| `--arrow-core-minor` / `--arrow-casing-w-minor` | `0.12` / `0.2` square | A minor threat |
| `--arrow-rim` | `0.08` square | The casing head's stroke, so it rims the core head by 0.04 |
| `--arrow-opacity` | `0.9` | On the group, so casing and core never blend into each other |

- **Casing and core.** A casing line and head under a core line and head. No single fill colour can reach 3:1 on both squares of a theme, so the casing does it: at 0.9 it is at least 3.68:1 on every dark square (Tournament olive) and above 11:1 on every light one. `tests/board-shapes.test.js` checks this for every theme in `review.css`, so a new theme can't drop below it.
- **Telling them apart without colour.** Best is solid. The reply adds an **origin dot** on its from-square (r 0.14 square inside a 0.05 casing ring). The threat has a **dashed core** (`0.22 0.14`, butt caps) over a solid casing, so it alternates red and near-black. A **minor threat is thinner, not fainter**.
- **Tip.** The tip stops 0.18 square short of the target's centre, so the piece there stays readable. The head is as long as it is wide: 0.62 square at Standard, 0.72 at Bold.
- **Layering, bottom to top:** squares, the played-move marks, pieces, the best or better arrow, the reply, the threat, the player's drawings, the drawing in progress, the grade badge.
- **Legend.** The same glyph at 16 by 6 px (`legendParts`) sits in the **Threat** pill and beside the variation label, so the board's key is in the words that name it.
- **Colours by class.** Fills and strokes come from CSS classes, never from per-element colour literals, so a preset repaints with no JavaScript and no style attribute.
- **Motion.** Arrows never animate: no draw-on, dash offset or fade. They appear and disappear in one frame.
- **Drawn shapes** keep their brushes and the Shift, Ctrl, Alt and Cmd modifiers. They have no casing yet; lifting their palette is a later pass.

**The Colour-blind Preset exception.** With **Arrow colours: Colour-blind friendly**, `[data-arrow-colors="colorblind"]` swaps the three arrow colours for Okabe-Ito values: best `#56b4e9`, reply `#e69f00`, threat `#d55e00` (8.10, 8.30 and 4.83:1 against the casing). Under deuteranopia the standard reply and best arrows look the same; these stay distinct. This is the one place a non-accent hue stands for "best". The Meaning Rule allows it only because the player chooses it, and it applies only to arrows.

### Board settings

Five keys in `storage.local` (Web Storage outside the extension), shared by Review and Practice (`board-prefs.js`). Each default is the original look, an unknown saved value falls back to the default, and both pages follow `storage.onChanged`, so an open tab updates live.

| Key | Values | Default | Applies as |
| :- | :- | :- | :- |
| `boardTheme` | `tournament`, `emerald`, `slate`, `walnut` | `tournament` | `.theme-*` on `#boardThemeWrap` |
| `pieceSet` | `staunton`, `staunty` | `staunton` | `PIECE_SETS` in `board-setup.js` |
| `arrowWidth` | `standard`, `bold` | `standard` | `data-arrow-width` on the root: Bold sets `--arrow-core` 0.22 and `--arrow-casing-w` 0.30 |
| `arrowColors` | `standard`, `colorblind` | `standard` | `data-arrow-colors` on the root (the preset above) |
| `showCoordinates` | `true`, `false` | `true` | `data-coords="hidden"` on the root hides the gutter coordinates and collapses their tracks |

The arrow and coordinate attributes sit on `<html>`, not on `#boardThemeWrap`, so the legend glyphs in the text follow the preset too. A default value removes its attribute.

Markers sit under the pieces and never cover them. Grade badges sit on the destination square's corner.

### Named Rules

**The One Accent Rule.** `--accent` is the only brand accent. Never add a second accent hue for chrome, and never let a grade colour stand in for it.

**The Meaning Rule.** Grade colours, arrows and the last-move highlight carry chess meaning. Chrome stays neutral.

**The No Pure Extremes Rule.** New code never uses pure black or white (`#000`, `#000000`, `#fff`, `#ffffff`). Use `--bg`, `--text` or another token. **Gate.**

## Typography

**Sans:** `--font-sans`, `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`, for all UI text.

**Mono:** `--font-mono`, `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`, for notation, evaluations, clocks, counts and keyboard hints.

No web fonts are bundled (there is no `@font-face`), so Inter and JetBrains Mono show only where they are installed. Elsewhere the system UI face and `ui-monospace` render.

### Hierarchy

Size and line height are set together on the 4 px grid (`--fs-*` and `--lh-*`). Weight carries hierarchy, not size jumps.

| Role | Size / line height | Weight | Use |
| :- | :- | :- | :- |
| Figure | 24 / 32 px, `-0.02em` | 700 | Game accuracy (`.accuracy-value`), tabular, at least 4ch wide |
| Title (`--fs-title`) | 16 / 24 px | 700 (600 in one place) | Panel and dialog titles, the turning point heading |
| Body (`--fs-body`) | 14 / 20 px | 400 | Running text, set on `html` |
| Label (`--fs-label`) | 13 / 20 px | 600 | Buttons, tabs, move cells, controls |
| Caption (`--fs-caption`) | 12 / 16 px | 400 to 600 | Meta, hints, chips, errors |
| Notation and numbers | 12 px (mono) | 600 to 700 | Moves, evals, tab counts, clocks, kbd |

Weights in use are 400, 500, 600 and 700, plus 800 on two small badges (`.pv-rank`, `.threat-pill`). Letter spacing stays at 0 apart from `-0.01em` on a few headings and `-0.02em` on figures.

### Numbers

`html` sets `font-variant-numeric: tabular-nums`, so every count, evaluation, accuracy, clock and move number lines up in its column. Keep it. Fixed-width numbers that can be empty hold their place with a dash (`.accuracy-value.is-empty`).

### Named Rules

**The Token Font Rule.** New code uses `var(--font-sans)` or `var(--font-mono)` and never names a font family. Inter, Roboto and Arial in a new font declaration fail the gate. **Gate.**

**The Scoresheet Rule.** Moves, evaluations and counts use the mono stack and tabular figures, so columns read like a scoresheet.

## Layout

- **Spacing scale:** `--s-1` 4, `--s-2` 8, `--s-3` 12, `--s-4` 16, `--s-5` 20, `--s-6` 24 and `--s-8` 32 px. There is no `--s-7`. Use the tokens; some older rules still carry literal values off the scale, such as a 14 px gap in the drills panel.
- **Page:** `--gutter` 24 px, `--content-max` 1320 px. Controls are `--control-h`, 32 px tall. At 600 px and below, or with a coarse pointer, buttons, chips and link buttons are at least 44 px tall, and icon and close buttons 44 by 44.
- **Board first.** The board is sized first and the panels fit around it. It is the largest element on the page, and nothing overlaps a piece.
- **The board's size never changes while a game is open.** `review-layout.css` gives everything around the board a fixed height (both player strips, the transport and one status slot under it), and the board is what is left of the window: `--board-fit` from the height, `--board-room` from the width, at most 1000 px. Progress, notices, the threat text and a variation's moves all share the status slot, so none of them moves the board. A bar that does take room above the page, such as the review queue's, sets `--bars-h`.
- **Desktop, 1200 px and wider:** three columns, notation, board and inspector. The page itself does not scroll; the two side panels do. The notation's title and buttons stay in place above the moves.
- **Two columns, 981 px and wider, or a window clearly wider than tall from 601 px:** board and inspector. The notation is the Moves tab. The second case covers a laptop at 200% zoom.
- **Side-column inspector:** Game accuracy lists one player per row, so a long name is never cut to an ellipsis.
- **Stacked, everything narrower:** the panels go under the board and the page scrolls. In the Moves tab the board stays pinned above the list when the window is at least 600 px tall. From 800 px down, the header keeps the game's title, Practice and **More**, which holds the rest.
- **Phones, 600 px and below:** the board runs to both edges of the screen. Back and forward sit under it, and the footer keeps only the key moments.
- **Practice page:** board and panel side by side from 981 px, with a 576 px board cap. From 1200 px it has its own height budget (only the frame and the board), so the board reaches the cap on a laptop.

## Elevation & Depth

Flat, with tonal layering. Panels sit on `--bg` as `--bg-elevated` or `--surface` with a 1 px `--border`. Nested controls step up to `--surface-2` and `--surface-hover`.

**Shadow Vocabulary:**

- `--shadow-float`: `0 4px 12px rgba(0, 0, 0, 0.4)`. Floating layers only: menus, drawers, modals, tooltips and pop-overs.
- Hairline rings, not shadows: the board edge (`0 0 0 1px #1a1916`) and the evaluation rail (`0 0 0 1px rgba(0, 0, 0, 0.5)`).
- One existing exception: the on-board grade badge (`.square-badge`) has a 2 px dark ring and a drop shadow so it reads over any square. Do not copy it to other components.

### Named Rules

**The Border-First Rule.** Separate things with a border or a tonal step, never with a shadow. A shadow means the layer floats above the page.

**The No Glow Rule.** No glows, no gradients, no gradient text and no top-light effects on the board or pieces.

The theme swatches in the Board settings (`.swatch-*`) are written as `linear-gradient(135deg, light 50%, dark 50%)`. That is a hard-stop split into two flat halves, not a blend, and it is the one allowed use of `linear-gradient`.

## Shapes

- **Radius tokens:** `--radius-xs` 4 px for tags and kbd, `--radius-sm` 6 px for controls, `--radius-md` and `--radius-lg` 8 px for panels and dialogs.
- **The board and the evaluation rail** use 2 px, a literal value.
- **Circles** (`50%`) only for grade badges, status dots and the spinner.
- Nothing is rounder than 8 px except a circle.
- Borders are 1 px. The active tab underline is 2 px of accent.

## Components

Every pressable control shares one interaction vocabulary (CHANGELOG 3.9).

### States

| State | Look | Notes |
| :- | :- | :- |
| Default | Token fill and a 1 px `--border` | Text in `--text`, `--text-secondary` or `--text-muted` by emphasis |
| Hover | One neutral step: `--surface-hover` fill or a small white fill, a stronger border, or text brightening to `--text` | Only inside `@media (hover: hover) and (pointer: fine)`. Never moves layout. Never on cards or rows that do nothing. Not on disabled controls |
| Pressed | `transform: scale(0.98)` over `--dur-fast`, sometimes with a darker fill step | Removed under reduced motion and on disabled controls |
| Selected (`.active`, `aria-pressed="true"`) | Accent border or underline, accent tint fill | A persistent look that never reads as pressed |
| Focus | `:focus-visible`: 2 px solid `--accent-bright`, offset 2 px | Offset `-2px` (inside) on tabs, tight rows and menu items; `0` on form fields. Depth and Daily puzzles (a bare select or field inside one bordered control) take the ring on the whole control |
| Disabled | `opacity: 0.38`, `cursor: not-allowed` | No hover change, no press |
| Loading | Static skeleton rows with the list's geometry and a line of text saying what is happening. No shimmer. | The review shows a 4 px progress track filled with `--accent`, moved with `scaleX`. The Chess.com button shows a 15 px spinner, `cursor: wait` and `opacity: 0.78` |
| Error | A tinted block: danger at 10 to 12% fill and 35 to 50% border, text `#fca5a5` | Games list: title in `#ec8a87`. Chess.com button status: `#d93835` with a tinted fill. Say what went wrong and what to do next |
| Empty | A short title and a one-line hint | A dash holds the place of a missing number |
| Success | Accent tint at 10% fill and 50% border, text `#bce890` | Drill feedback. **Hint** and **Show Answer** leave once the answer is on the board; focus moves to the next action |

### Buttons

Compact, flat and squared to 6 px. A button is 32 px tall by default (`--control-h`) with 12 px side padding, Label type at 600.

- **Primary** (`.btn-primary`): `--accent` fill and border, `#0f1609` text at 700. Hover is `--accent-bright`. Use at most one per view, for the main next action, such as **Review 10. Ng5**.
- **Secondary** (`.btn-secondary`): a 5% white fill, `--border`, `--text`. Hover is `--surface-hover` with `--border-strong`.
- **Icon** (`.btn-icon`): 32 by 32 px, `--text-secondary`. Every icon-only button has an `aria-label`.
- **Transport** (`.btn-nav`): 40 px tall, `--surface` fill, in a seven-column grid under the board.
- **Quiet** (`.btn-quiet`) and **link** (`.link-btn`): no fill until hover; the link button is underlined.
- **Small** (`.btn-sm`): 28 px tall, Caption type.

### Tabs

44 px tall, Label type, `--text-muted`. The active tab gets a 2 px accent underline and brighter text. Tabs move with the arrow keys, Home and End, and the focus ring sits inside the tab. A tab can carry a mono count.

### Chips

Every board choice (`.theme-chip`, `.piece-chip`, and `.piece-chip.pref-chip` for arrows and coordinates): 6 px radius, `--border`, a 3% white fill, Caption type at 600. Selected is the accent border, accent tint and `--text`. Every chip carries `aria-pressed`.

### Panels, modals and drawers

- **Board frame and inspector:** `--bg-elevated`, 1 px `--border`, 8 px radius, 16 px padding.
- **Modal:** 520 px wide (92vw at most), `--surface`, 8 px radius, `--shadow-float`.
- **Drawer:** 390 px wide from the right, `--surface`, a left border and `--shadow-float`. **Board** is the first group (heading in Title type): Theme, Pieces, Arrow width, Arrow colours and Coordinates. Board choices save at once, each to its own key, and a caption line in `--text-muted` says "Saved on this computer." without a fade. While focus is in the Board group (or a fine pointer hovers it) the backdrop lightens to `rgba(17, 16, 14, 0.24)` so the change shows behind it. **AI Coach** follows, with its own **Save Settings**.

### Start panel

`start.css`, `start-panel.js`. It replaces the inspector's tabs before a game, and again from **New game**. One field takes a player's name, a game link or a PGN, and the controls under it follow what is in it: a site switch for a name, **Which side did you play?** for a PGN whose names aren't the reader's, nothing for a link. The field is 44 px tall, in 16 px type so phones don't zoom, and grows to eight lines of Notation type for a PGN. One primary action: **Your recent games** once a username is saved, the form's own button before that. **See an example review** opens a finished review that ships with ChessBot. In stacked layouts the panel comes before the empty board until a game is open.

While a game is being looked up the form is replaced by a Title line saying what is happening, a Caption line with the detail, and **Cancel**. The words change; nothing spins.

### The review card and the walk

`key-moments.js`, `review-guide.js`. When every move has a grade, the board opens on the turning point, unless the reader has already stepped or clicked. The card reads top to bottom: why this move is on the board ("Your turning point") in Title type, the move and its grade, one sentence with the reason, and one line in `--text-muted` with what it cost ("You were ahead (+2.8). Now you are behind (−2.9)."). That line uses the same scores as beside the board. While a mistake can still be retried, no part of the card names the better move.

The footer walks the key moments: "Key moments 3 of 8", **Back**, **Next move** and **Next key moment**, which becomes **See the recap** after the last one. There are at most eight. If a deeper check changes the turning point, the footer offers the new one; the board never jumps by itself after the reader has moved.

The **recap** takes the card's place over the final position: the result in the largest type on the page, both accuracies, the key moments as a list of buttons, what was saved for practice, then **Retry your 5 mistakes** (the one primary action), **Share** and **Open Practice**.

### Retry

`retry-feedback.js`, `retry.css`. The same panel on the review and in Practice. A wrong try stays on the board for 600 ms, then the reply that refutes it is played with the coach-reply arrow. The panel says what goes wrong, with the line and both evaluations in Notation type below, and **Try again** is primary. A solved move says what it does. **What if Black takes the knight?** appears only after the answer is known, and plays the capture out on the board.

### Reviewing several games

`batch-review.css`, `batch-ui.js`. The form opens inside the games list, between its header and its filters. Progress is one 37 px bar under the header (53 px with touch buttons): what is being reviewed in Caption type, a 160 px track, **Pause** and **Cancel**. It says why it is waiting when the open game's own review comes first. The summary, **What keeps happening**, replaces the form and lists at most three types with counts, examples and a practice link each.

### Accuracy over time

`trends.css`, `trend-view.js`, in Practice's Weaknesses. One dot per game with no line between them, since games are separate events, and a dashed line for the average. The same facts are in a sentence above it and in a table below it.

### Share dialog

`share.css`, `share-dialog.js`. A modal with the picture at the top, because the picture is what gets shared. Then the choice between the turning point and the selected move, **Hide player names**, **Copy image** (primary) and **Save image**, and the link with **Copy link**. A caption says that the image is made on this computer and that anyone with the link can see the game. The card is drawn on a canvas in the page's own colours, board theme and pieces.

### Fields

Inputs, selects and text areas take an accent border on focus and the 2 px `--accent-bright` ring on `:focus-visible`. Checkboxes use `accent-color: var(--accent)` so the browser's blue never appears as a second accent.

### Notation and move cells

Moves sit in equal columns so every grade glyph lines up. A move cell is Label type. The current move gets the accent tint, a 45% accent border and weight 700. Grade marks are 16 px glyphs beside the move; routine grades stay in neutral ink and the rest take their grade colour.

### Grade badge

A circle on the destination square's corner, 28 px or 42% of a square (`min(28px, 5.25%)` of the board), whichever is smaller, so on a phone it never covers the piece. It is filled with the grade colour, with the glyph in `#11100e` or white, whichever passes 4.5:1. It pops in with opacity and scale.

### ChessBot Review button (Chess.com)

`content.css` runs on Chess.com's page, where the `review.css` tokens do not exist, so it repeats the values as literals. Full width, at least 44 px tall, 8 px radius, `#262421` fill, a 1 px `#45423d` border, `#f3f1ec` text at 15 px and 700. Hover is `#302e2a`. Press is `scale(0.98)`. Focus is a 2 px `#81b64c` outline. One border and a flat surface: no gradient, glow or stacked shadows on Chess.com's page.

Two things can open under it, on a `#262421` surface of their own because the button may sit on a light or a dark part of the page. The **username field** (`.clgr-name-form`) has a visible label, a 44 px input on `#181714` with a `#7c7974` border (`#ec8a87` when the name can't be one) and a **Continue** button; Escape closes it and returns focus to the button. The **Reload** button (`.clgr-reload-btn`) follows "ChessBot was updated. Reload this page." Both use the page's own font.

### Practice before there is a history

`practice-start.css` and `practice-start.js`. When nothing is due but a review has saved mistakes nobody has tried, Practice leads with "Practice your 5 new mistakes now" in Title type, a Caption line saying that the schedule stays the same and when the next review is due, and the first position on the board. This set is unscheduled: it records nothing, earns nothing and costs nothing. XP level and momentum appear only after the first earned solve. With fewer than five reviewed games, Weaknesses lists the mistake groups so far under a line that calls them an early look.

## Motion

| Token | Value | Use |
| :- | :- | :- |
| `--dur-fast` | 120 ms | Press feedback, the evaluation rail, panel fade-in |
| `--dur-piece` | 160 ms | Deliberate piece movement. The board library takes its duration from JavaScript (`board-setup.js`, `animationDuration = 160`), so keep the two equal |
| `--dur-medium` | 200 ms | Progress fill, menus and dialogs |
| `--ease-out` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Entrances |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | Exits |
| `--ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` | State changes in place |

- Only `transform` and `opacity` animate. Colour, border and fill changes are instant.
- There is no `transition: all` anywhere. Keep it that way.
- Never linear easing for UI motion. The one linear curve is the Chess.com spinner's continuous rotation.
- Stepping quickly through moves or scrubbing the chart (`.is-stepping`) settles at once.
- **Reduced motion.** `review.css` has four `prefers-reduced-motion: reduce` blocks, including a global one that sets every transition and animation duration to 0. `content.css` has one. Pieces arrive without sliding, because `board-setup.js` sets the board's animation duration to 0. State changes stay visible. A stylesheet with motion and no reduced-motion query fails the gate. **Gate.**

## Do's and Don'ts

### Do:

- **Do** use the tokens in `review.css` for every colour, size, space, radius, duration and easing.
- **Do** keep `--accent` (`#81b64c`) as the only accent, and use grade colours only for grades.
- **Do** separate panels with a 1 px `--border` and tonal steps; keep `--shadow-float` for floating layers.
- **Do** keep numbers in tabular figures and notation in `--font-mono`.
- **Do** gate hover behind `@media (hover: hover) and (pointer: fine)` and give every control a visible `:focus-visible` ring.
- **Do** dim disabled controls to 0.38 opacity with `cursor: not-allowed`, and drop their hover and press.
- **Do** write loading, empty and error states that say what is happening in plain words.
- **Do** add a `prefers-reduced-motion: reduce` rule for any new motion.

### Don't:

- **Don't** use pure black or white (`#000`, `#000000`, `#fff`, `#ffffff`) in new code. **Gate.**
- **Don't** name a font family (Inter, Roboto, Arial or any other) in a new declaration; use `var(--font-sans)` or `var(--font-mono)`. **Gate.**
- **Don't** use inline `style="..."` attributes, `setAttribute("style", ...)` or `element.style.setProperty(...)`, which also writes a style attribute. Use a class, or a data attribute with the values in CSS. **Gate.**
- **Don't** use `cursor: none`. **Gate.**
- **Don't** write `transition: all`, animate layout properties (width, height, top, left, margin, padding) or use linear easing for UI motion.
- **Don't** add a second accent, gradients, gradient text, glow shadows, purple or neon gradients, or decorative blobs.
- **Don't** add hover lifts to cards that do nothing, typing effects, animated counters or shimmer skeletons.
- **Don't** cover a piece with a marker, badge or label.

## Known Findings

The gate was added with 11 findings already in the code, and 8 existing `style.setProperty` calls in `review.js` and `content.js` were added when the gate began to check them (19 in all; 18 remain since 3.12, which fixed the selected chips). They are recorded in `scripts/ui-slop-gate.baseline`, and the gate fails only on new findings. This file does not change app code to clear them. Fix one when you are already working on that code, then run `npm run ui:gate -- --update-baseline` so the list shrinks.

**Pure white (7):**

- `content.css`: the ChessBot Review button's hover text, `#ffffff`.
- `review.css`: the active tab (`.tab-btn.active`), `.line-move:focus-visible`, and the hovers on `.opening-study > summary`, `.count-jump` and `.line-move`.
- `review.js`: the contrast picker's light result, `#ffffff`, used on dark grade colours.

**Font stacks naming Inter or Roboto (3):**

- `review.css`: `--font-sans`.
- `content.css`: the button and the status text stacks, which name Roboto.

Other deviations the gate does not check, also left as they are:

- Nine hover rules in `review.css` sit outside the `(hover: hover) and (pointer: fine)` query: `.btn-secondary`, `.btn-icon`, `.btn-close`, `.btn-nav`, `.btn-primary`, `.btn-quiet`, `.breakdown-table tbody tr`, `.shortcut-more` and `.analysis-details > summary`.
- The grade badge's pop animation uses a literal `0.18s` and `cubic-bezier(0.22, 1, 0.36, 1)` rather than the motion tokens.
- `font-size: 12px` appears as a literal 41 times in `review.css`; it equals `--fs-caption`.
- Some radii (2, 3 and 4 px) and spacings are literal rather than tokens.

## Unconfirmed

1. **The North Star and brand words.** "Studio Dark" is the stylesheet's own name. The analysis-room metaphor rests on the brand words tournament, precise and calm, which the owner has not chosen (see PRODUCT.md).
2. **Dark only.** There is no light theme and no `prefers-color-scheme` handling; both pages declare `color-scheme: dark` and a `#11100e` `theme-color`, so native controls render dark. Whether a light theme is ever wanted is the owner's call.
3. **Inter and Roboto stay in `--font-sans` for now.** Replacing the stack with a system or another licensed face is the owner's decision. The gate only stops new uses.
4. **Bundled fonts.** No font files ship, so most users see the system face. Whether to bundle a face is part of the same decision.
5. **The pure-white colours are baselined, not fixed,** because the change that added the gate was not allowed to restyle the app.
