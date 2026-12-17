import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";

type Bag = Record<string, number>;
type Usage = { tabs: Bag; cards: Bag };

const EMPTY: Usage = { tabs: {}, cards: {} };
let usage: Usage = EMPTY;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function bootUsage() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem("calomate-usage");
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<Usage>;
    usage = {
      tabs: parsed.tabs && typeof parsed.tabs === "object" ? parsed.tabs : {},
      cards: parsed.cards && typeof parsed.cards === "object" ? parsed.cards : {},
    };
    emit();
  } catch {
    /* keep empty */
  }
}

export function bumpUsage(kind: keyof Usage, id: string) {
  const next = { ...usage[kind], [id]: (usage[kind][id] ?? 0) + 1 };
  usage = { ...usage, [kind]: next };
  try {
    window.localStorage.setItem("calomate-usage", JSON.stringify(usage));
  } catch {
    /* ignore quota */
  }
  emit();
}

export function useUsage(kind: keyof Usage): Bag {
  return useSyncExternalStore(
    subscribe,
    () => usage[kind],
    () => EMPTY[kind],
  );
}

export function MorphCard({
  id,
  title,
  hint,
  children,
  className = "",
  startOpen = false,
}: {
  id: string;
  title?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
  startOpen?: boolean;
}) {
  const cards = useUsage("cards");
  const hits = cards[id] ?? 0;
  const [open, setOpen] = useState(startOpen);
  const grown = open || hits >= 3;
  return (
    <section
      className={`morph morph-card ${grown ? "is-hot" : ""} ${className}`}
      onClick={() => {
        if (!open) {
          bumpUsage("cards", id);
          setOpen(true);
        }
      }}
    >
      {title ? (
        <header className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="morph-title text-sm">{title}</h2>
          {hint ? <span className="text-xs text-faint">{hint}</span> : null}
        </header>
      ) : null}
      <div className={`morph-body ${grown ? "is-open" : ""}`}>{children}</div>
    </section>
  );
}

export function MorphNav<T extends string>({
  items,
  active,
  onPick,
}: {
  items: { id: T; label: string; icon: LucideIcon }[];
  active: T;
  onPick: (id: T) => void;
}) {
  const tabs = useUsage("tabs");
  const ordered = useMemo(() => {
    return [...items].sort((a, b) => {
      const diff = (tabs[b.id] ?? 0) - (tabs[a.id] ?? 0);
      if (diff !== 0) return diff;
      return items.findIndex((i) => i.id === a.id) - items.findIndex((i) => i.id === b.id);
    });
  }, [items, tabs]);
  const max = Math.max(0, ...ordered.map((i) => tabs[i.id] ?? 0));
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const prev = useRef(new Map<string, DOMRect>());
  const signature = ordered.map((i) => i.id).join("|") + active;

  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>();
    for (const [id, el] of refs.current) {
      const rect = el.getBoundingClientRect();
      const before = prev.current.get(id);
      if (before) {
        const dx = before.left - rect.left;
        if (Math.abs(dx) > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          el.animate(
            [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0)" }],
            { duration: 460, easing: "cubic-bezier(.2,.8,.2,1)" },
          );
        }
      }
      next.set(id, rect);
    }
    prev.current = next;
  }, [signature]);

  return (
    <ul className="morph-nav">
      {ordered.map((item) => {
        const on = item.id === active;
        const frequent = max > 0 && (tabs[item.id] ?? 0) === max;
        const Icon = item.icon;
        return (
          <li key={item.id} className="contents">
            <button
              ref={(el) => {
                if (el) refs.current.set(item.id, el);
                else refs.current.delete(item.id);
              }}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => {
                bumpUsage("tabs", item.id);
                onPick(item.id);
              }}
              className={`morph-tab ${on ? "is-on" : ""} ${frequent && !on ? "is-freq" : ""}`}
            >
              <Icon size={on ? 20 : 18} strokeWidth={on ? 2.2 : 1.7} />
              <span className={on ? "tracking-wide" : ""}>{item.label}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function MorphAmount({
  value,
  min,
  max,
  step,
  unit,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  label: string;
  onChange: (n: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = Number(value.toFixed(2));
  if (!open) {
    return (
      <button type="button" className="morph-pill" aria-label={label} onClick={() => setOpen(true)}>
        {shown}
        <span className="text-faint">{unit}</span>
      </button>
    );
  }
  return (
    <span className="morph-slider">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, shown))}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <button type="button" className="morph-pill is-value" onClick={() => setOpen(false)}>
        {shown}
        <span className="text-faint">{unit}</span>
      </button>
    </span>
  );
}

export function MorphSteps({
  id,
  value,
  max,
  steps,
  onStep,
  onSet,
}: {
  id: string;
  value: number;
  max: number;
  steps: number[];
  onStep: (n: number) => void;
  onSet: (n: number) => void;
}) {
  const cards = useUsage("cards");
  const learned = (cards[id] ?? 0) >= 2;
  const [precise, setPrecise] = useState(false);
  const hold = useRef(0);
  const slider = precise || learned;
  return (
    <div className={`morph-swap ${slider ? "is-slider" : ""}`}>
      {slider ? (
        <label className="morph-slider is-wide">
          <input
            type="range"
            min={0}
            max={Math.max(max, value, 100)}
            step={10}
            value={value}
            aria-label="ml"
            onChange={(e) => onSet(Number(e.target.value))}
          />
          <span className="tabular-nums text-sm">{value}</span>
        </label>
      ) : (
        <div className="flex gap-2">
          {steps.map((n) => (
            <button
              key={n}
              type="button"
              className="morph-btn morph-step"
              onPointerDown={() => {
                window.clearTimeout(hold.current);
                hold.current = window.setTimeout(() => {
                  bumpUsage("cards", id);
                  setPrecise(true);
                }, 380);
              }}
              onPointerUp={() => window.clearTimeout(hold.current)}
              onPointerLeave={() => window.clearTimeout(hold.current)}
              onClick={() => {
                bumpUsage("cards", id);
                onStep(n);
                if ((cards[id] ?? 0) + 1 >= 2) setPrecise(true);
              }}
            >
              +{n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Spark({ values }: { values: number[] }) {
  const gradient = useId();
  const w = 300;
  const h = 80;
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => ({
    x: values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 16) + 8,
    y: h - 8 - (v / max) * (h - 16),
  }));
  const last = points.at(-1);
  if (!last) return null;
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 w-full" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity="0.16" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`M${points[0].x} ${h} L${line} L${last.x} ${h} Z`} fill={`url(#${gradient})`} />
      <polyline fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={line} />
      <circle cx={last.x} cy={last.y} r="7" fill="currentColor" opacity="0.16" />
      <circle cx={last.x} cy={last.y} r="3.5" fill="currentColor" />
    </svg>
  );
}

export function MorphQuery({
  id,
  closedLabel,
  placeholder,
  query,
  onQuery,
  children,
}: {
  id: string;
  closedLabel: string;
  placeholder: string;
  query: string;
  onQuery: (v: string) => void;
  children: ReactNode;
}) {
  const cards = useUsage("cards");
  const [open, setOpen] = useState((cards[id] ?? 0) >= 2);
  if (!open) {
    return (
      <button
        type="button"
        className="morph morph-card morph-query"
        onClick={() => {
          bumpUsage("cards", id);
          setOpen(true);
        }}
      >
        {closedLabel}
      </button>
    );
  }
  return (
    <div className="morph morph-card is-hot p-3">
      <input
        className="morph-input"
        value={query}
        autoFocus
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onQuery(e.target.value)}
      />
      <div className="mt-2">{children}</div>
    </div>
  );
}
