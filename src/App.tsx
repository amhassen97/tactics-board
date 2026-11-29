import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Team = "home" | "away";
type Tool = "move" | "draw" | "arrow" | "erase";

interface Point {
  x: number;
  y: number;
}

interface Player extends Point {
  id: string;
  team: Team;
  number: number;
  sub: boolean;
}

interface Stroke {
  id: number;
  points: Point[];
  color: string;
  arrow: boolean;
}

// Logical coordinate space (SVG viewBox)
const W = 1100;
const H = 700;
const PITCH = { x: 90, y: 40, w: 920, h: 620 };
const PLAYER_R = 20;
const BALL_R = 9;

const FORMATIONS: Record<string, number[]> = {
  "4-4-2": [4, 4, 2],
  "4-3-3": [4, 3, 3],
  "3-5-2": [3, 5, 2],
  "4-2-3-1": [4, 2, 3, 1],
  "5-3-2": [5, 3, 2],
  "3-4-3": [3, 4, 3],
};

const SUB_COUNT = 7;

const buildTeam = (team: Team, formation: string): Player[] => {
  const rows = FORMATIONS[formation];
  const toX = (f: number) =>
    team === "home" ? PITCH.x + PITCH.w * f : PITCH.x + PITCH.w * (1 - f);
  const players: Player[] = [];
  let n = 1;
  players.push({
    id: `${team}-1`,
    team,
    number: n++,
    sub: false,
    x: toX(0.06),
    y: PITCH.y + PITCH.h / 2,
  });
  rows.forEach((count, r) => {
    const f = 0.2 + ((0.46 - 0.2) * r) / Math.max(rows.length - 1, 1);
    for (let i = 0; i < count; i++) {
      players.push({
        id: `${team}-${n}`,
        team,
        number: n++,
        sub: false,
        x: toX(f),
        y: PITCH.y + (PITCH.h * (i + 1)) / (count + 1),
      });
    }
  });
  for (let i = 0; i < SUB_COUNT; i++) {
    players.push({
      id: `${team}-${n}`,
      team,
      number: n++,
      sub: true,
      x: team === "home" ? 45 : W - 45,
      y: PITCH.y + 40 + i * 62,
    });
  }
  return players;
};

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v));

const arrowHead = (pts: Point[]): string => {
  if (pts.length < 2) return "";
  const end = pts[pts.length - 1];
  let from = pts[0];
  for (let i = pts.length - 2; i >= 0; i--) {
    if (Math.hypot(end.x - pts[i].x, end.y - pts[i].y) > 14) {
      from = pts[i];
      break;
    }
  }
  const a = Math.atan2(end.y - from.y, end.x - from.x);
  const s = 14;
  const p1 = [end.x - s * Math.cos(a - 0.45), end.y - s * Math.sin(a - 0.45)];
  const p2 = [end.x - s * Math.cos(a + 0.45), end.y - s * Math.sin(a + 0.45)];
  return `${end.x},${end.y} ${p1.join(",")} ${p2.join(",")}`;
};

const toPath = (pts: Point[]) =>
  pts
    .map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

const ToolButton: React.FC<{
  active?: boolean;
  onClick: () => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  children: React.ReactNode;
}> = ({ active, onClick, label, hint, disabled, danger, children }) => (
  <button
    type="button"
    title={hint ?? label}
    aria-label={label}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:cursor-not-allowed disabled:opacity-40 ${
      active
        ? "bg-emerald-500 text-white shadow"
        : danger
        ? "bg-slate-700 text-red-300 hover:bg-red-500/20"
        : "bg-slate-700 text-slate-200 hover:bg-slate-600"
    }`}
  >
    {children}
    <span className="hidden sm:inline">{label}</span>
  </button>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <section className="space-y-3">
    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
      {title}
    </h2>
    {children}
  </section>
);

const ColorField: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
}> = ({ label, value, onChange }) => (
  <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
    {label}
    <input
      type="color"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 w-12 cursor-pointer rounded border border-slate-600 bg-transparent"
    />
  </label>
);

const TeamControls: React.FC<{
  name: string;
  color: string;
  formation: string;
  onColor: (v: string) => void;
  onFormation: (v: string) => void;
}> = ({ name, color, formation, onColor, onFormation }) => (
  <div className="space-y-2 rounded-lg bg-slate-800 p-3">
    <ColorField label={`${name} colour`} value={color} onChange={onColor} />
    <label className="flex items-center justify-between gap-3 text-sm text-slate-200">
      Formation
      <select
        value={formation}
        onChange={(e) => onFormation(e.target.value)}
        className="rounded bg-slate-700 px-2 py-1 text-slate-100"
      >
        {Object.keys(FORMATIONS).map((f) => (
          <option key={f}>{f}</option>
        ))}
      </select>
    </label>
  </div>
);

const TacticsBoard: React.FC = () => {
  const [formations, setFormations] = useState<Record<Team, string>>({
    home: "4-4-2",
    away: "4-4-2",
  });
  const [players, setPlayers] = useState<Player[]>(() => [
    ...buildTeam("home", "4-4-2"),
    ...buildTeam("away", "4-4-2"),
  ]);
  const [ball, setBall] = useState<Point>({ x: W / 2, y: H / 2 });
  const [colors, setColors] = useState({
    home: "#dc2626",
    away: "#2563eb",
    line: "#fde047",
  });
  const [tool, setTool] = useState<Tool>("move");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [current, setCurrent] = useState<Point[]>([]);
  const [showNumbers, setShowNumbers] = useState(true);
  const [drag, setDrag] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);
  const nextId = useRef(1);
  const drawing = useRef(false);
  const erasing = useRef(false);

  const toLocal = useCallback(
    (e: { clientX: number; clientY: number }): Point => {
      const svg = svgRef.current!;
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
      return { x: clamp(p.x, 0, W), y: clamp(p.y, 0, H) };
    },
    []
  );

  const undo = useCallback(() => {
    if (!strokes.length) return;
    setRedo((r) => [...r, strokes[strokes.length - 1]]);
    setStrokes(strokes.slice(0, -1));
  }, [strokes]);

  const redoStroke = useCallback(() => {
    if (!redo.length) return;
    setStrokes((s) => [...s, redo[redo.length - 1]]);
    setRedo(redo.slice(0, -1));
  }, [redo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "SELECT") return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redoStroke();
        else undo();
      } else if (mod && k === "y") {
        e.preventDefault();
        redoStroke();
      } else if (!mod) {
        const map: Record<string, Tool> = {
          v: "move",
          d: "draw",
          a: "arrow",
          e: "erase",
        };
        if (map[k]) setTool(map[k]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redoStroke]);

  const eraseAt = (p: Point) => {
    setStrokes((s) =>
      s.filter(
        (st) => !st.points.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 14)
      )
    );
  };

  const onBackgroundDown = (e: React.PointerEvent) => {
    if (tool === "move") return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = toLocal(e);
    if (tool === "erase") {
      erasing.current = true;
      eraseAt(p);
    } else {
      drawing.current = true;
      setCurrent([p]);
    }
  };

  const onEntityDown = (e: React.PointerEvent, id: string) => {
    if (tool !== "move") return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag(id);
  };

  const onMove = (e: React.PointerEvent) => {
    if (drag) {
      const p = toLocal(e);
      if (drag === "ball") setBall(p);
      else
        setPlayers((ps) => ps.map((pl) => (pl.id === drag ? { ...pl, ...p } : pl)));
    } else if (drawing.current) {
      const p = toLocal(e);
      setCurrent((c) => {
        const last = c[c.length - 1];
        return last && Math.hypot(last.x - p.x, last.y - p.y) < 3
          ? c
          : [...c, p];
      });
    } else if (erasing.current) {
      eraseAt(toLocal(e));
    }
  };

  const onUp = () => {
    if (drawing.current) {
      drawing.current = false;
      if (current.length > 1) {
        setStrokes((s) => [
          ...s,
          {
            id: nextId.current++,
            points: current,
            color: colors.line,
            arrow: tool === "arrow",
          },
        ]);
        setRedo([]);
      }
      setCurrent([]);
    }
    erasing.current = false;
    setDrag(null);
  };

  const changeFormation = (team: Team, f: string) => {
    setFormations((s) => ({ ...s, [team]: f }));
    setPlayers((ps) => [
      ...ps.filter((p) => p.team !== team),
      ...buildTeam(team, f),
    ]);
  };

  const resetAll = () => {
    setPlayers([
      ...buildTeam("home", formations.home),
      ...buildTeam("away", formations.away),
    ]);
    setBall({ x: W / 2, y: H / 2 });
  };

  const clearDrawings = () => {
    setRedo([]);
    setStrokes([]);
  };

  const exportPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = W * 2;
      canvas.height = H * 2;
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const a = document.createElement("a");
      a.download = "tactics-board.png";
      a.href = canvas.toDataURL("image/png");
      a.click();
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
  };

  const cursor = useMemo(
    () =>
      tool === "move" ? "default" : tool === "erase" ? "cell" : "crosshair",
    [tool]
  );

  const { x: px, y: py, w: pw, h: ph } = PITCH;
  const boxW = pw * 0.16;
  const boxH = ph * 0.58;
  const sixW = pw * 0.055;
  const sixH = ph * 0.27;
  const cy = py + ph / 2;
  const arcR = ph * 0.15;

  const controls = (
    <div className="space-y-6">
      <Section title="Teams">
        <TeamControls
          name="Home"
          color={colors.home}
          formation={formations.home}
          onColor={(v) => setColors((c) => ({ ...c, home: v }))}
          onFormation={(f) => changeFormation("home", f)}
        />
        <TeamControls
          name="Away"
          color={colors.away}
          formation={formations.away}
          onColor={(v) => setColors((c) => ({ ...c, away: v }))}
          onFormation={(f) => changeFormation("away", f)}
        />
      </Section>
      <Section title="Drawing">
        <div className="space-y-3 rounded-lg bg-slate-800 p-3">
          <ColorField
            label="Line colour"
            value={colors.line}
            onChange={(v) => setColors((c) => ({ ...c, line: v }))}
          />
          <div className="flex gap-2">
            {["#fde047", "#ffffff", "#f97316", "#22d3ee", "#000000"].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Use ${c}`}
                onClick={() => setColors((s) => ({ ...s, line: c }))}
                className={`h-6 w-6 rounded-full border-2 ${
                  colors.line === c ? "border-emerald-400" : "border-slate-500"
                }`}
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
      </Section>
      <Section title="View">
        <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-200">
          <input
            type="checkbox"
            checked={showNumbers}
            onChange={(e) => setShowNumbers(e.target.checked)}
            className="h-4 w-4 accent-emerald-500"
          />
          Show shirt numbers
        </label>
      </Section>
    </div>
  );

  return (
    <div className="relative flex h-dvh flex-col bg-slate-900 text-slate-100">
      <header className="flex flex-none items-center justify-between gap-3 border-b border-slate-800 px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xl">⚽</span>
          <h1 className="text-base font-semibold sm:text-lg">Tactics Board</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ToolButton label="Move" hint="Move (V)" active={tool === "move"} onClick={() => setTool("move")}>
            <span aria-hidden>✋</span>
          </ToolButton>
          <ToolButton label="Draw" hint="Draw (D)" active={tool === "draw"} onClick={() => setTool("draw")}>
            <span aria-hidden>✏️</span>
          </ToolButton>
          <ToolButton label="Arrow" hint="Arrow (A)" active={tool === "arrow"} onClick={() => setTool("arrow")}>
            <span aria-hidden>➚</span>
          </ToolButton>
          <ToolButton label="Erase" hint="Erase (E)" active={tool === "erase"} onClick={() => setTool("erase")}>
            <span aria-hidden>🧽</span>
          </ToolButton>
          <span className="mx-1 hidden h-6 w-px bg-slate-700 sm:block" />
          <ToolButton label="Undo" hint="Undo (Ctrl+Z)" disabled={!strokes.length} onClick={undo}>
            <span aria-hidden>↶</span>
          </ToolButton>
          <ToolButton label="Redo" hint="Redo (Ctrl+Shift+Z)" disabled={!redo.length} onClick={redoStroke}>
            <span aria-hidden>↷</span>
          </ToolButton>
          <button
            type="button"
            onClick={() => setPanelOpen((o) => !o)}
            aria-expanded={panelOpen}
            className="rounded-lg bg-slate-700 px-3 py-2 text-sm lg:hidden"
          >
            ⚙ Options
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 items-center justify-center p-2 sm:p-4">
          <svg
            ref={svgRef}
            xmlns="http://www.w3.org/2000/svg"
            viewBox={`0 0 ${W} ${H}`}
            className="max-h-full max-w-full touch-none select-none rounded-xl shadow-2xl"
            style={{ aspectRatio: `${W}/${H}`, cursor }}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <rect width={W} height={H} fill="#14532d" onPointerDown={onBackgroundDown} />
            {Array.from({ length: 10 }, (_, i) => (
              <rect
                key={i}
                x={px + (pw / 10) * i}
                y={py}
                width={pw / 10}
                height={ph}
                fill={i % 2 ? "#15803d" : "#16a34a"}
                onPointerDown={onBackgroundDown}
              />
            ))}
            <g stroke="#fff" strokeWidth={2.5} fill="none" opacity={0.9} pointerEvents="none">
              <rect x={px} y={py} width={pw} height={ph} />
              <line x1={px + pw / 2} y1={py} x2={px + pw / 2} y2={py + ph} />
              <circle cx={px + pw / 2} cy={cy} r={arcR} />
              <rect x={px} y={cy - boxH / 2} width={boxW} height={boxH} />
              <rect x={px + pw - boxW} y={cy - boxH / 2} width={boxW} height={boxH} />
              <rect x={px} y={cy - sixH / 2} width={sixW} height={sixH} />
              <rect x={px + pw - sixW} y={cy - sixH / 2} width={sixW} height={sixH} />
              <rect x={px - 14} y={cy - 45} width={14} height={90} />
              <rect x={px + pw} y={cy - 45} width={14} height={90} />
              <circle cx={px + pw / 2} cy={cy} r={3} fill="#fff" />
              <circle cx={px + pw * 0.11} cy={cy} r={3} fill="#fff" />
              <circle cx={px + pw * 0.89} cy={cy} r={3} fill="#fff" />
            </g>
            <g fill="#94a3b8" fontSize={14} textAnchor="middle" pointerEvents="none">
              <text x={45} y={py + 12}>SUBS</text>
              <text x={W - 45} y={py + 12}>SUBS</text>
            </g>

            <g fill="none" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
              {strokes.map((s) => (
                <g key={s.id}>
                  <path d={toPath(s.points)} stroke={s.color} strokeWidth={4} />
                  {s.arrow && (
                    <polygon points={arrowHead(s.points)} fill={s.color} stroke={s.color} strokeWidth={2} />
                  )}
                </g>
              ))}
              {current.length > 1 && (
                <g>
                  <path d={toPath(current)} stroke={colors.line} strokeWidth={4} />
                  {tool === "arrow" && (
                    <polygon points={arrowHead(current)} fill={colors.line} stroke={colors.line} strokeWidth={2} />
                  )}
                </g>
              )}
            </g>

            {players.map((p) => (
              <g
                key={p.id}
                transform={`translate(${p.x} ${p.y})`}
                onPointerDown={(e) => onEntityDown(e, p.id)}
                style={{ cursor: tool === "move" ? (drag === p.id ? "grabbing" : "grab") : undefined }}
                pointerEvents={tool === "move" ? "auto" : "none"}
                opacity={p.sub ? 0.8 : 1}
              >
                <circle r={PLAYER_R + 4} fill="transparent" />
                <circle
                  r={PLAYER_R}
                  fill={colors[p.team]}
                  stroke="#fff"
                  strokeWidth={drag === p.id ? 4 : 2.5}
                />
                {showNumbers && (
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#fff"
                    fontSize={18}
                    fontWeight={700}
                    pointerEvents="none"
                  >
                    {p.number}
                  </text>
                )}
              </g>
            ))}

            <g
              transform={`translate(${ball.x} ${ball.y})`}
              onPointerDown={(e) => onEntityDown(e, "ball")}
              pointerEvents={tool === "move" ? "auto" : "none"}
              style={{ cursor: tool === "move" ? "grab" : undefined }}
            >
              <circle r={BALL_R + 8} fill="transparent" />
              <circle r={BALL_R} fill="#fff" stroke="#111" strokeWidth={2} />
              <circle r={3.5} fill="#111" />
            </g>
          </svg>
        </main>

        <aside
          className={`${
            panelOpen
              ? "absolute inset-x-0 bottom-0 z-10 max-h-[70vh] rounded-t-2xl shadow-2xl"
              : "hidden"
          } overflow-y-auto border-slate-800 bg-slate-900 p-4 lg:static lg:block lg:max-h-none lg:w-72 lg:flex-none lg:rounded-none lg:border-l lg:shadow-none`}
        >
          {controls}
          <div className="mt-6 flex flex-col gap-2">
            <ToolButton label="Reset positions" onClick={resetAll}>
              <span aria-hidden>⟲</span>
            </ToolButton>
            <ToolButton label="Clear drawings" danger disabled={!strokes.length} onClick={clearDrawings}>
              <span aria-hidden>🗑</span>
            </ToolButton>
            <ToolButton label="Export PNG" onClick={exportPng}>
              <span aria-hidden>⬇</span>
            </ToolButton>
          </div>
          <p className="mt-6 text-xs leading-relaxed text-slate-500">
            Shortcuts: V move · D draw · A arrow · E erase · Ctrl+Z undo · Ctrl+Shift+Z redo.
          </p>
        </aside>
      </div>
    </div>
  );
};

export default TacticsBoard;
