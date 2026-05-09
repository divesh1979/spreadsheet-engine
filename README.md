# formulaSheet — Spreadsheet Engine

A React-based spreadsheet with Excel-like formula evaluation, live dependency propagation, and circular reference detection.

## Features

- **10×10 grid** — columns A–J, rows 1–10 (e.g. `A1`, `B4`, `J10`)
- **Formula evaluation** — type `=A1+B2`, `=A1*2`, `=(C1+D1)/3` etc.
- **Live dependency propagation** — changing `A1` instantly updates `B1 = =A1+3` and `C1 = =B1*2`
- **Circular reference detection** — `A1 = =B1` + `B1 = =A1` → both show `#CIRCULAR`
- **Error handling** — malformed formulas show `#ERROR` without breaking the grid
- **Undo / Redo** — 50-step history (Ctrl+Z / Ctrl+Y)
- **Keyboard navigation** — Arrow keys, Enter, Tab, Escape, F2

## Getting Started

### Prerequisites

- Node.js 18+ and npm

### Install & Run

```bash
# 1. Clone the repo
git clone https://github.com/YOUR_USERNAME/spreadsheet-engine.git
cd spreadsheet-engine

# 2. Install dependencies
npm install

# 3. Start the dev server
npm run dev
```

Open http://localhost:5173 in your browser.

### Build for Production

```bash
npm run build
```

Output goes to `dist/`.

### Preview Production Build

```bash
npm run preview
```

## Usage

| Action | How |
|---|---|
| Select a cell | Click it |
| Edit a cell | Double-click, press F2, or just start typing |
| Confirm edit | Enter (moves down) or Tab (moves right) |
| Cancel edit | Escape |
| Navigate | Arrow keys |
| Enter formula | Start with `=`, e.g. `=A1+B2` |
| Clear a cell | Select it and press Delete |
| Undo | Ctrl+Z (Cmd+Z on Mac) |
| Redo | Ctrl+Y or Ctrl+Shift+Z |

## Formula Examples

```
A1 = 5
B1 = =A1 + 3        → displays 8
C1 = =B1 * 2        → displays 16

# Change A1 to 10 → B1 becomes 13, C1 becomes 26

A2 = =B2            → #CIRCULAR
B2 = =A2            → #CIRCULAR

C3 = =A1 +          → #ERROR
```

## Deployment

### Vercel

```bash
npm i -g vercel
vercel
```

### Netlify

```bash
npm run build
# Drag dist/ onto netlify.com/drop
# or via CLI:
npm i -g netlify-cli
netlify deploy --prod --dir=dist
```

## Tech Stack

- React 18
- Vite
- IBM Plex Mono / IBM Plex Sans (Google Fonts)

## Architecture Notes

- **`computeAll`** — Kahn's topological sort so formulas evaluate after their dependencies.
- **`detectCircular`** — DFS that returns true if the cell's dependency graph has a cycle.
- **`evaluateFormula`** — replaces cell refs with resolved values, evaluates with `new Function` in strict mode.
- **History** — every commit pushes a snapshot of the formulas map onto a 50-entry stack.
