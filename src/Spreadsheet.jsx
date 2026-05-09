import { useState, useCallback, useRef, useEffect } from "react";

const COLS = ["A","B","C","D","E","F","G","H","I","J"];
const ROWS = Array.from({ length: 10 }, (_, i) => i + 1);
const CELL_REF_RE = /\b([A-J](?:10|[1-9]))\b/g;
const HISTORY_LIMIT = 50;

// ─── Formula Engine ──────────────────────────────────────────────────────────

function getDependencies(formula) {
  if (!formula || !formula.startsWith("=")) return [];
  const deps = new Set();
  let m;
  const re = new RegExp(CELL_REF_RE.source, "g");
  while ((m = re.exec(formula)) !== null) deps.add(m[1]);
  return [...deps];
}

function detectCircular(startId, allFormulas) {
  // DFS from startId; if we visit startId again → cycle
  const visited = new Set();
  function dfs(id) {
    if (visited.has(id)) return id === startId;
    visited.add(id);
    for (const dep of getDependencies(allFormulas[id] || "")) {
      if (dep === startId || dfs(dep)) return true;
    }
    return false;
  }
  return getDependencies(allFormulas[startId] || "").some(
    (dep) => dep === startId || dfs(dep)
  );
}

function evaluateFormula(formula, resolvedValues, allFormulas, cellId) {
  if (!formula.startsWith("=")) return formula;
  if (detectCircular(cellId, allFormulas)) return "#CIRCULAR";

  let expr = formula.slice(1);
  const re = new RegExp(CELL_REF_RE.source, "g");
  expr = expr.replace(re, (ref) => {
    const v = resolvedValues[ref];
    if (v === undefined || v === "") return "0";
    if (["#CIRCULAR", "#ERROR", "#REF"].includes(v)) return "NaN";
    const n = Number(v);
    return isNaN(n) ? `"${v}"` : String(n);
  });

  try {
    // eslint-disable-next-line no-new-func
    const result = Function('"use strict"; return (' + expr + ")")();
    if (result === undefined || result === null || (typeof result === "number" && isNaN(result)))
      return "#ERROR";
    return String(result);
  } catch {
    return "#ERROR";
  }
}

function computeAll(formulas) {
  const allIds = [];
  for (const col of COLS) for (const row of ROWS) allIds.push(col + row);

  // Build reverse-dependency map and in-degree for Kahn's topological sort
  const inDegree = {};
  const revDeps = {};
  for (const id of allIds) { inDegree[id] = 0; revDeps[id] = []; }

  for (const id of allIds) {
    for (const dep of getDependencies(formulas[id] || "")) {
      inDegree[id]++;
      if (!revDeps[dep]) revDeps[dep] = [];
      revDeps[dep].push(id);
    }
  }

  const queue = allIds.filter((id) => inDegree[id] === 0);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const next of revDeps[id] || []) {
      if (--inDegree[next] === 0) queue.push(next);
    }
  }
  // Remaining nodes are in cycles — append them so they still get #CIRCULAR
  for (const id of allIds) if (!order.includes(id)) order.push(id);

  const values = {};
  for (const id of order) {
    const f = formulas[id] || "";
    values[id] = f.startsWith("=")
      ? evaluateFormula(f, values, formulas, id)
      : f;
  }
  return values;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function Spreadsheet() {
  const [formulas, setFormulas] = useState({});
  const [selected, setSelected] = useState("A1");
  const [editing, setEditing] = useState(false);
  const [editVal, setEditVal] = useState("");
  const [history, setHistory] = useState([{}]);
  const [histIdx, setHistIdx] = useState(0);

  const cellInputRef = useRef(null);
  const barRef = useRef(null);

  const values = computeAll(formulas);

  // ── History helpers ──
  const pushHistory = useCallback(
    (newFormulas) => {
      setHistory((h) => {
        const trimmed = h.slice(0, histIdx + 1);
        return [...trimmed, newFormulas].slice(-HISTORY_LIMIT);
      });
      setHistIdx((i) => Math.min(i + 1, HISTORY_LIMIT - 1));
    },
    [histIdx]
  );

  const applyFormulas = useCallback(
    (newFormulas) => {
      pushHistory(newFormulas);
      setFormulas(newFormulas);
    },
    [pushHistory]
  );

  const undo = useCallback(() => {
    if (histIdx <= 0) return;
    const idx = histIdx - 1;
    setHistIdx(idx);
    setFormulas(history[idx]);
    setEditing(false);
  }, [histIdx, history]);

  const redo = useCallback(() => {
    if (histIdx >= history.length - 1) return;
    const idx = histIdx + 1;
    setHistIdx(idx);
    setFormulas(history[idx]);
    setEditing(false);
  }, [histIdx, history]);

  // ── Commit an edited value ──
  const commitEdit = useCallback(
    (cellId, val) => {
      const trimmed = val.trim();
      const next = { ...formulas };
      if (trimmed === "") delete next[cellId];
      else next[cellId] = trimmed;
      applyFormulas(next);
      setEditing(false);
    },
    [formulas, applyFormulas]
  );

  // ── Navigation helper ──
  const move = useCallback(
    (dir) => {
      const c = COLS.indexOf(selected[0]);
      const r = parseInt(selected.slice(1)) - 1;
      const nc = dir === "left" ? c - 1 : dir === "right" ? c + 1 : c;
      const nr = dir === "up" ? r - 1 : dir === "down" ? r + 1 : r;
      if (nc >= 0 && nc < 10 && nr >= 0 && nr < 10)
        setSelected(COLS[nc] + (nr + 1));
    },
    [selected]
  );

  // ── Global keyboard handler (when not in an input) ──
  const handleWindowKey = useCallback(
    (e) => {
      if (editing) return;
      const dirMap = {
        ArrowUp: "up", ArrowDown: "down",
        ArrowLeft: "left", ArrowRight: "right",
        Tab: "right",
      };
      if (dirMap[e.key]) { e.preventDefault(); move(dirMap[e.key]); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === "z") { e.preventDefault(); undo(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === "y" || (e.shiftKey && e.key === "Z"))) {
        e.preventDefault(); redo(); return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        const next = { ...formulas }; delete next[selected];
        applyFormulas(next); return;
      }
      if (e.key === "Enter" || e.key === "F2") {
        e.preventDefault();
        setEditVal(formulas[selected] || "");
        setEditing(true);
        setTimeout(() => cellInputRef.current?.focus(), 0);
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        setEditVal(e.key);
        setEditing(true);
        setTimeout(() => cellInputRef.current?.focus(), 0);
      }
    },
    [editing, move, undo, redo, formulas, selected, applyFormulas]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleWindowKey);
    return () => window.removeEventListener("keydown", handleWindowKey);
  }, [handleWindowKey]);

  // ── Cell input keyboard handler ──
  const handleCellKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitEdit(selected, editVal);
      move("down");
    } else if (e.key === "Escape") {
      setEditing(false);
    } else if (e.key === "Tab") {
      e.preventDefault();
      commitEdit(selected, editVal);
      move("right");
    } else if (e.key.startsWith("Arrow") && editVal === "") {
      e.preventDefault();
      setEditing(false);
      move(e.key.replace("Arrow", "").toLowerCase());
    }
  };

  // ── Formula bar keyboard handler ──
  const handleBarKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); commitEdit(selected, editVal); barRef.current?.blur(); }
    else if (e.key === "Escape") { setEditing(false); barRef.current?.blur(); }
  };

  const handleCellClick = (id) => {
    if (editing) commitEdit(selected, editVal);
    setSelected(id);
    setEditing(false);
  };

  const handleCellDblClick = (id) => {
    setSelected(id);
    setEditVal(formulas[id] || "");
    setEditing(true);
    setTimeout(() => cellInputRef.current?.focus(), 0);
  };

  const getDisplayValue = (id) => values[id] || "";

  const getCellClass = (id) => {
    const v = values[id];
    let cls = "cell";
    if (id === selected) cls += " cell--selected";
    if (editing && id === selected) cls += " cell--editing";
    if (v === "#CIRCULAR") cls += " cell--circular";
    else if (v === "#ERROR") cls += " cell--error";
    return cls;
  };

  return (
    <div className="app" tabIndex={0} style={{ outline: "none" }}>
      {/* ── Formula Bar ── */}
      <div className="toolbar">
        <span className="cell-label">{selected}</span>
        <div className="toolbar__divider" />
        <span className="fx-icon">fx</span>
        <input
          ref={barRef}
          className="formula-bar"
          value={editing ? editVal : formulas[selected] || ""}
          onChange={(e) => { setEditVal(e.target.value); if (!editing) setEditing(true); }}
          onFocus={() => { setEditVal(formulas[selected] || ""); setEditing(true); }}
          onBlur={() => { if (editing) commitEdit(selected, editVal); }}
          onKeyDown={handleBarKey}
          placeholder="Value or =formula…"
          spellCheck={false}
          autoComplete="off"
        />
        <button className="hist-btn" onClick={undo} disabled={histIdx <= 0} title="Undo (Ctrl+Z)">
          ↩
        </button>
        <button className="hist-btn" onClick={redo} disabled={histIdx >= history.length - 1} title="Redo (Ctrl+Y)">
          ↪
        </button>
      </div>

      {/* ── Grid ── */}
      <div className="grid-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th className="hdr hdr--corner" />
              {COLS.map((c) => (
                <th key={c} className="hdr hdr--col">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r}>
                <th className="hdr hdr--row">{r}</th>
                {COLS.map((c) => {
                  const id = c + r;
                  const isActiveEdit = editing && selected === id;
                  return (
                    <td
                      key={id}
                      className={getCellClass(id)}
                      onClick={() => handleCellClick(id)}
                      onDoubleClick={() => handleCellDblClick(id)}
                    >
                      {isActiveEdit ? (
                        <input
                          ref={cellInputRef}
                          className="cell__input"
                          value={editVal}
                          onChange={(e) => setEditVal(e.target.value)}
                          onKeyDown={handleCellKey}
                          onBlur={() => commitEdit(id, editVal)}
                          spellCheck={false}
                          autoComplete="off"
                        />
                      ) : (
                        <span className="cell__text">{getDisplayValue(id)}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Legend ── */}
      <div className="legend">
        <span className="legend__item">
          <span className="legend__dot legend__dot--sel" /> selected
        </span>
        <span className="legend__item">
          <span className="legend__dot legend__dot--circ" /> #CIRCULAR
        </span>
        <span className="legend__item">
          <span className="legend__dot legend__dot--err" /> #ERROR
        </span>
        <span className="legend__sep" />
        <span className="legend__hint">
          Click · Double-click / type to edit · Enter↵ · Esc · Tab · ↑↓←→ · Ctrl+Z/Y
        </span>
      </div>
    </div>
  );
}
