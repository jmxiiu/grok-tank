import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Plus,
  Trash2,
} from "lucide-react";
import {
  fitCoefficients,
  mmToUnits,
  parseObservations,
  predict,
  hudPerScreen,
  solve,
  unitsToMm,
  type Observation,
  type SolveResult,
} from "../lib/ballistics";
import {
  POWER_IDS,
  POWER_LABEL,
  POWER_PINS,
  MAX_FIT_PIN,
  activeCoeff,
  activeShotScale,
  exportHistory,
  exportModel,
  exportPool,
  importPayload,
  lookupRaw,
  sanitizeAim,
  toRec,
  useAim,
  type AimData,
  type AimState,
  type PowerId,
  type RawShot,
  type Shot,
} from "../lib/aim-store";

const HELP =
  "Enter the real width of the gameplay screen. 696.5 mm is 87.5 on the HUD map. Any other width gets its map size from that.";

export function AimApp() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.resolve(useAim.persist.rehydrate()).finally(() => {
      if (live) setHydrated(true);
    });
    return () => {
      live = false;
    };
  }, [MAX_FIT_PIN, POWER_PINS]);

  return <Calculator hydrated={hydrated} />;
}

function Calculator({ hydrated }: { hydrated: boolean }) {
  const data = useAim();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tuneOpen, setTuneOpen] = useState(false);
  const [screenOpen, setScreenOpen] = useState(false);
  const [arcOpen, setArcOpen] = useState(true);
  const [active, setActive] = useState(0);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<number | null>(null);

  const coeff = activeCoeff(data);
  const calibrated = data.mmPerScreen != null && data.mmPerScreen > 0;
  const hud = calibrated ? hudPerScreen(data.mmPerScreen!) : 0;
  const targetSpan = calibrated ? targetReach(hud) : 0;
  const distances = data.distances;

  useEffect(() => {
    distances.forEach((mm, index) => {
      const snapped = snapMm(mm);
      if (snapped !== mm) data.setDistanceAt(index, snapped);
    });
  }, [distances, data.setDistanceAt]);

  const recorded = useMemo(() => recordedRows(data), [data.pool, data.history, data.mmPerScreen]);
  const poolFit = useMemo(() => fitPool(data), [data.pool, data.tankId, data.tanks]);

  const shots = useMemo(() => {
    if (!calibrated || !data.mmPerScreen) return null;
    return distances.map((mm) => {
      const target = mmToUnits(mm, hud);
      return {
        mm,
        target,
        result: solve(
          coeff.a,
          coeff.b,
          coeff.c,
          target,
          data.wind,
          (theta) => lookupRaw(recorded, { tankId: data.tankId, power: data.power, angle: theta, wind: data.wind }),
          hud,
        ),
      };
    });
  }, [calibrated, hud, data.mmPerScreen, distances, data.wind, recorded, data.tankId, data.power, coeff.a, coeff.b, coeff.c]);

  const activeIndex = shots ? Math.min(active, shots.length - 1) : 0;
  const focus = shots?.[activeIndex] ?? null;
  const shown = data.power === "max" ? (data.tanks.find((t) => t.id === data.tankId) ?? data.tanks[0]!) : data.shared[data.power];

  return (
    <main className="mx-auto min-h-dvh max-w-md bg-bg px-4 pt-3 pb-10 text-fg">
      {!hydrated || !calibrated ? (
        <Calibration
          current={data.mmPerScreen}
          required
          onSet={(mm) => data.setCalibration(mm)}
        />
      ) : shots && focus ? (
        <>
          <p className="text-center font-mono text-[10px] leading-tight text-muted">
            {shown.a.toFixed(3)};{shown.b.toFixed(3)};{shown.c.toFixed(3)};{trim(activeShotScale(data), 3)};
            <span className="text-[#ff2a2a]">{trim(data.mmPerScreen!, 1)}</span>
            {" · pool "}
            {data.pool.length}
            {" · rec "}
            {toRec(data.pool).length}
            {saved ? " · saved" : ""}
          </p>
          {poolFit ? (
            <p className="mt-0.5 flex items-center justify-center gap-1.5 text-center font-mono text-[10px] leading-tight text-muted">
              <button
                type="button"
                onClick={() => {
                  applyPoolFit(data, poolFit);
                  window.scrollTo(0, 0);
                }}
                className="font-sans text-[10px] font-medium text-brass"
              >
                Use
              </button>
              <span>
                {poolFit.a.toFixed(3)};{poolFit.b.toFixed(3)};{poolFit.c.toFixed(3)}
              </span>
            </p>
          ) : null}
          <section className="mt-3">
            <button
              type="button"
              onClick={() => setArcOpen((v) => !v)}
              className="flex w-full items-center justify-between text-xs tracking-wide text-muted uppercase"
              aria-expanded={arcOpen}
            >
              Trajectory preview
              <ChevronDown className={`size-4 transition ${arcOpen ? "rotate-180" : ""}`} />
            </button>
            {arcOpen && focus.result.best ? (
              <Arc
                a={coeff.a}
                b={coeff.b}
                c={coeff.c}
                theta={focus.result.best.theta}
                nextTheta={focus.result.next?.theta ?? null}
                wind={data.wind}
                target={focus.target}
                shot={POWER_LABEL[data.power]}
                nonMax={data.power !== "max"}
              />
            ) : arcOpen ? (
              <p className="mt-2 rounded-md border border-line bg-surface px-3 py-4 text-sm text-muted">
                No arc — target {activeIndex + 1} cannot be reached with this power.
              </p>
            ) : null}
          </section>
          <div className="mt-3 space-y-3">
            {shots.map((shot, index) => (
              <TargetCard
                key={index}
                index={index}
                mm={shot.mm}
                mmPerScreen={hud}
                span={targetSpan}
                result={shot.result}
                nonMax={data.power !== "max"}
                active={index === activeIndex}
                canRemove={shots.length > 1}
                onActivate={() => setActive(index)}
                onDistance={(mm) => {
                  setActive(index);
                  data.setDistanceAt(index, mm);
                }}
                onRemove={() => {
                  data.removeDistance(index);
                  setActive(index === 0 ? 0 : index - 1);
                }}
                onAdd={
                  index === 0 && shots.length < 4
                    ? () => {
                        data.addDistance();
                        setActive(shots.length);
                      }
                    : undefined
                }
                onLog={() => {
                  if (!shot.result.best || shot.result.unreachable) return;
                  const tank = data.tanks.find((t) => t.id === data.tankId);
                  data.logShot({
                    tankId: data.tankId,
                    tankName: tank?.name ?? "Tank",
                    power: data.power,
                    angle: shot.result.best.theta,
                    wind: data.wind,
                    distanceMm: shot.mm,
                    mmPerScreen: data.mmPerScreen!,
                    missMm: unitsToMm(shot.result.best.landing, hud) - shot.mm,
                  });
                  setHistoryOpen(true);
                  setSaved(true);
                  if (savedTimer.current) window.clearTimeout(savedTimer.current);
                  savedTimer.current = window.setTimeout(() => setSaved(false), 1500);
                }}
              />
            ))}
          </div>

          <PowerRow power={data.power} onPick={data.setPower} />

          <WindControl wind={data.wind} onChange={data.setWind} />

          <History
            open={historyOpen}
            shots={data.history}
            data={data}
            onToggle={() => setHistoryOpen((v) => !v)}
            onUse={(shot) => {
              setActive(0);
              data.setTankId(shot.tankId);
              data.setPower(shot.power);
              data.setWind(shot.wind);
              data.setDistanceMm(shot.distanceMm);
            }}
            onRemove={data.removeShot}
            onEdit={data.updateShot}
            onClear={data.clearHistory}
          />

          <TankRow tankId={data.tankId} tanks={data.tanks} onPick={data.setTankId} />
          {data.power !== "max" ? (
            <p className="mt-1 text-xs text-faint">
              {POWER_LABEL[data.power]} ignores which tank is selected. Switching tanks only changes Max.
            </p>
          ) : null}

          <Tune
            open={tuneOpen}
            onToggle={() => setTuneOpen((v) => !v)}
            data={data}
          />

          <section className="mt-3 rounded-lg border border-line bg-surface">
            <button
              type="button"
              onClick={() => setScreenOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-3 text-sm"
              aria-expanded={screenOpen}
            >
              <span>
                Screen
                <span className="ml-2 font-mono text-xs text-muted">{trim(data.mmPerScreen!, 1)} mm · map {trim(hud, 1)}</span>
              </span>
              <ChevronDown className={`size-4 text-muted ${screenOpen ? "rotate-180" : ""}`} />
            </button>
            {screenOpen ? (
              <div className="border-t border-line px-3 py-3">
                <Calibration
                  current={data.mmPerScreen}
                  required={false}
                  compact
                  onSet={(mm) => {
                    data.setCalibration(mm);
                    setScreenOpen(false);
                    window.scrollTo(0, 0);
                  }}
                />
              </div>
            ) : null}
          </section>
        </>
      ) : null}
    </main>
  );
}

function coeffForPower(data: AimData, power: PowerId) {
  const s = power === "max"
    ? (data.tanks.find((t) => t.id === data.tankId) ?? data.tanks[0]!).s
    : data.shared[power].s;
  const scale = (s > 0 ? s : 1) ** 2;
  if (power === "max") {
    const tank = data.tanks.find((t) => t.id === data.tankId) ?? data.tanks[0]!;
    return { a: tank.a * scale, b: tank.b * scale, c: tank.c * scale };
  }
  return { a: data.shared[power].a * scale, b: data.shared[power].b * scale, c: data.shared[power].c * scale };
}

function Calibration({
  current,
  required,
  compact = false,
  onSet,
}: {
  current: number | null;
  required: boolean;
  compact?: boolean;
  onSet: (mm: number) => void;
}) {
  const [custom, setCustom] = useState(current ? String(current) : "");
  const customNum = Number(custom);
  const customOk = Number.isFinite(customNum) && customNum > 0;

  return (
    <section className={compact ? "" : "mt-4 rounded-lg border border-brass/40 bg-surface p-4"}>
      {compact ? null : <h2 className="text-lg font-semibold">1 screen width (mm)</h2>}
      {compact ? null : <p className="mt-2 text-sm text-muted">{HELP}</p>}
      {required ? (
        <p className="mt-2 text-sm text-brass">Required before any angle is calculated.</p>
      ) : null}
      <div className={`${compact ? "" : "mt-4 "}grid grid-cols-2 gap-2`}>
        {[696.5, 381.5].map((mm) => (
          <button
            key={mm}
            type="button"
            onClick={() => onSet(mm)}
            className="h-14 rounded-md bg-brass text-lg font-semibold text-ink"
          >
            {mm} mm
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          aria-label="Custom screen width in millimeters"
          inputMode="decimal"
          type="number"
          min={1}
          step={0.5}
          placeholder="Custom mm"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          className="h-12 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 font-mono text-fg"
        />
        <button
          type="button"
          disabled={!customOk}
          onClick={() => customOk && onSet(customNum)}
          className="h-12 rounded-md bg-raised px-4 font-medium disabled:opacity-40"
        >
          Use
        </button>
      </div>
    </section>
  );
}

function TargetCard({
  index,
  mm,
  mmPerScreen,
  span,
  result,
  nonMax,
  active,
  canRemove,
  onActivate,
  onDistance,
  onRemove,
  onAdd,
  onLog,
}: {
  index: number;
  mm: number;
  mmPerScreen: number;
  span: number;
  result: SolveResult;
  nonMax: boolean;
  active: boolean;
  canRemove: boolean;
  onActivate: () => void;
  onDistance: (mm: number) => void;
  onRemove: () => void;
  onAdd?: () => void;
  onLog: () => void;
}) {
  const reached = Boolean(result.best) && !result.unreachable;
  const clamped = Math.min(span, Math.max(-span, snapMm(mm)));
  const missMm = result.best ? unitsToMm(result.best.landing, mmPerScreen) - mm : null;
  const miss = missText(missMm);
  const perSide = Math.max(1, Math.round((span / mmPerScreen) * 10));
  const backward = Boolean(result.best) && ((clamped > 0 && result.best.theta < 0) || (clamped < 0 && result.best.theta > 0));
  const [draft, setDraft] = useState<string | null>(null);
  const aimingRight = clamped >= 0;
  const block = 100 / perSide;
  const along = span > 0 ? Math.abs(clamped) / span : 0;
  const thumbLeft = (aimingRight ? along : 1 - along) * 100;
  return (
    <section
      className={`rounded-lg border bg-surface p-3 ${active ? "border-brass" : "border-line"}`}
      onClick={onActivate}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onAdd ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onAdd();
              }}
              className="text-xs tracking-wide text-muted uppercase"
            >
              Target {index + 1}
            </button>
          ) : (
            <p className="text-xs tracking-wide text-muted uppercase">Target {index + 1}</p>
          )}
          <button
            type="button"
            onClick={() => onDistance(snapMm(mm === 0 ? 0 : -mm))}
            className="text-sm font-medium"
          >
            Flip
          </button>
        </div>
        <div className="flex items-center gap-1">
          {canRemove ? (
            <button
              type="button"
              aria-label={`Remove target ${index + 1}`}
              onClick={onRemove}
              className="rounded-md p-1 text-muted"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          ) : null}
          {reached ? (
            <button type="button" onClick={onLog} className="px-1 text-sm font-medium text-brass">
              Hit
            </button>
          ) : null}
        </div>
      </div>
      <div className="relative mt-1 h-12">
        {result.best && result.best.theta < 0 ? (
          <div className="absolute top-1/2 left-[22%] -translate-x-1/2 -translate-y-1/2">
            <SolidArrow direction="left" label="Aim left" flash={clamped > 0} />
          </div>
        ) : null}
        <div className="flex h-full items-center justify-center">
          {result.best ? (
            <div className="relative flex h-12 items-center justify-center">
              {result.best.raw ? (
                <span
                  className="absolute top-1/2 right-[calc(50%+4.6rem)] -translate-y-1/2 font-mono text-xl leading-none font-semibold text-[#3f9d55]"
                  title="Recorded"
                  aria-label="Recorded"
                >
                  R
                </span>
              ) : null}
              <p className={`font-mono text-5xl font-semibold leading-none ${backward ? "back-flash" : !reached ? "angle-flash" : nonMax ? "text-[#ff2a2a]" : ""}`}>{Math.abs(result.best.theta)}°</p>
              <p className="absolute top-1/2 right-[calc(50%+2.75rem)] -translate-y-1/2 font-mono text-xs whitespace-nowrap text-muted">
                {90 - Math.abs(result.best.theta)}°
              </p>
              <p className="absolute top-1/2 left-[calc(50%+2.75rem)] -translate-y-1/2 whitespace-nowrap text-xs text-muted">{miss}</p>
            </div>
          ) : (
            <p className="h-12" />
          )}
        </div>
        {result.best && result.best.theta > 0 ? (
          <div className="absolute top-1/2 right-[22%] translate-x-1/2 -translate-y-1/2">
            <SolidArrow direction="right" label="Aim right" flash={clamped < 0} />
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        <Stepper label={`Target ${index + 1} minus 1 d`} onClick={() => onDistance(stepMm(mm, -Math.round(mmPerScreen / 10)))}>
          <ChevronsLeft className="size-6" aria-hidden />
        </Stepper>
        <Stepper label={`Target ${index + 1} minus 1 millimeter`} onClick={() => onDistance(stepMm(mm, -1))}>
          <ChevronLeft className="size-6" aria-hidden />
        </Stepper>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            event.currentTarget.querySelector("input")?.blur();
          }}
        >
          <input
            aria-label={`Target ${index + 1} distance in millimeters`}
            type="text"
            inputMode="numeric"
            enterKeyHint="done"
            value={draft ?? numberInput(mm)}
            onFocus={(e) => {
              const el = e.currentTarget;
              setDraft(el.value);
              window.setTimeout(() => selectDistanceDigits(el), 0);
              const vv = window.visualViewport;
              if (!vv) return;
              const opened = vv.height;
              const onResize = () => {
                if (document.activeElement === el && vv.height > opened + 80) el.blur();
              };
              vv.addEventListener("resize", onResize);
              el.addEventListener("blur", () => vv.removeEventListener("resize", onResize), { once: true });
            }}
            onBlur={() => {
              setDraft(null);
              backToTop();
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.currentTarget.blur();
            }}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw !== "" && raw !== "-" && !/^-?\d+$/.test(raw)) return;
              setDraft(raw);
              if (raw === "" || raw === "-") return;
              const v = Number(raw);
              if (Number.isFinite(v)) onDistance(snapMm(v));
            }}
            className="h-12 w-16 shrink-0 rounded-md border border-line bg-black px-1 text-center font-mono text-xl tabular-nums text-fg"
          />
        </form>
        <Stepper label={`Target ${index + 1} plus 1 millimeter`} onClick={() => onDistance(stepMm(mm, 1))}>
          <ChevronRight className="size-6" aria-hidden />
        </Stepper>
        <Stepper label={`Target ${index + 1} plus 1 d`} onClick={() => onDistance(stepMm(mm, Math.round(mmPerScreen / 10)))}>
          <ChevronsRight className="size-6" aria-hidden />
        </Stepper>
      </div>
      <div
        className="relative mt-2 touch-none select-none"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const rect = event.currentTarget.getBoundingClientRect();
          const t = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          onDistance(snapMm(aimingRight ? t * span : (t - 1) * span));
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const t = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
          onDistance(snapMm(aimingRight ? t * span : (t - 1) * span));
        }}
      >
        <TargetScale perSide={perSide} side={aimingRight ? "right" : "left"} />
        <div className="relative h-7 bg-black">
          <div
            className="pointer-events-none absolute top-1/2 z-30 aspect-square -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#e07020]"
            style={{ width: `${block}%`, left: `${thumbLeft}%` }}
          />
        </div>
        <TargetScale perSide={perSide} side={aimingRight ? "right" : "left"} />
        <div
          className={`pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-white ${aimingRight ? "-translate-x-full" : ""}`}
          style={{ left: `${((aimingRight ? 0.5 : perSide - 0.5) / perSide) * 100}%` }}
        />
      </div>
    </section>
  );
}

const TARGET_GREYS = ["#9a9a9a", "#6a6a6a"];
const TARGET_GREENS = ["#7aaa90", "#4a7360"];
const TARGET_YELLOWS = ["#c4b56e", "#8f8448"];
const TARGET_REDS = ["#b89086", "#94605a"];
const TARGET_BLUES = ["#8aa4c0", "#556888"];

function targetBlock(fromCenter: number): { color: string; light: boolean } {
  const start = fromCenter < 5 ? 0 : fromCenter < 10 ? 5 : fromCenter < 15 ? 10 : fromCenter < 20 ? 15 : 20;
  const pair =
    fromCenter < 5 ? TARGET_GREYS : fromCenter < 10 ? TARGET_GREENS : fromCenter < 15 ? TARGET_YELLOWS : fromCenter < 20 ? TARGET_REDS : TARGET_BLUES;
  const light = (fromCenter - start) % 2 === 0;
  return { color: pair[light ? 0 : 1] ?? pair[0]!, light };
}

function TargetScale({ perSide, side }: { perSide: number; side: "left" | "right" }) {
  const block = 100 / perSide;
  return (
    <div className="relative h-4 overflow-hidden bg-black select-none">
      {Array.from({ length: perSide }, (_, i) => {
        const n = i + 1;
        const center = side === "right" ? (n / perSide) * 100 : ((perSide - n) / perSide) * 100;
        const paint = targetBlock(n - 1);
        return (
          <div
            key={n}
            className="absolute top-0 flex h-full items-center justify-center"
            style={{
              width: `${block}%`,
              left: `${center}%`,
              transform: "translateX(-50%)",
              background: paint.color,
            }}
          >
            {n % 2 === 1 ? (
              <span className={`pointer-events-none font-mono text-[8px] leading-none select-none ${paint.light ? "text-black/80" : "text-white/90"}`}>{n}</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function SolidArrow({ direction, label, flash = false }: { direction: "left" | "right"; label: string; flash?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`size-8 ${flash ? "arrow-flash" : "text-fg"}`} role="img" aria-label={label}>
      {direction === "left" ? (
        <path fill="currentColor" d="M15.5 3.5 5 12l10.5 8.5V3.5Z" />
      ) : (
        <path fill="currentColor" d="M8.5 3.5 19 12 8.5 20.5V3.5Z" />
      )}
    </svg>
  );
}

function sharesVelocity(tank: { id: string; name: string }): boolean {
  const key = tank.name.toLowerCase();
  return key === "carrot" || tank.id === "carrot";
}

function missText(mm: number | null) {
  if (mm == null || !Number.isFinite(mm)) return "";
  const amount = Math.round(Math.abs(mm));
  if (amount === 0) return "";
  return mm > 0 ? `${amount} right` : `${amount} left`;
}

function fitPool(data: AimData) {
  const tank = data.tanks.find((item) => item.id === data.tankId) ?? data.tanks[0];
  if (!tank) return null;
  const pair = sharesVelocity(tank);
  const rows = data.pool.filter((row) => {
    if (row.power !== "max") return false;
    if (!pair) return row.tankId === tank.id;
    return row.tankId === "carrot";
  });
  if (rows.length < 3) return null;
  return fitCoefficients(rows.map((row) => ({ theta: row.angle, wind: row.wind, distanceUnits: row.distanceUnits })));
}

function applyPoolFit(data: AimState, fit: { a: number; b: number; c: number }) {
  const tank = data.tanks.find((item) => item.id === data.tankId) ?? data.tanks[0];
  if (!tank) return;
  const pair = sharesVelocity(tank);
  const targets = data.tanks.filter((item) => {
    if (item.id === tank.id) return true;
    if (!pair) return false;
    return item.id === "carrot" || item.name.toLowerCase() === "carrot";
  });
  for (const item of targets) data.updateTank(item.id, { a: fit.a, b: fit.b, c: fit.c, s: 1, fitted: true });
  if (!pair) return;
  const powers = [
    ["full", 10],
    ["half", 20],
    ["third", 30],
    ["fourth", 40],
  ] as const;
  for (const [power, angle] of powers) {
    const th = (angle * Math.PI) / 180;
    const reach = fit.a * Math.sin(2 * th) + fit.c * Math.cos(2 * th);
    const s = reach > 0 ? Math.round(Math.sqrt(10 / reach) * 1e6) / 1e6 : 1;
    data.updateShared(power, { a: fit.a, b: fit.b, c: fit.c, s, fitted: false });
  }
}

function recordedRows(data: AimData): RawShot[] {
  const rows = toRec(data.pool);
  for (const shot of [...data.history].reverse()) {
    const screen = shot.mmPerScreen ?? data.mmPerScreen;
    if (!(screen && screen > 0)) continue;
    const row: RawShot = {
      id: shot.id,
      tankId: shot.tankId,
      power: shot.power,
      angle: shot.angle,
      wind: shot.wind,
      distanceUnits: mmToUnits(shot.distanceMm, hudPerScreen(screen)),
    };
    const at = rows.findIndex((kept) => sameRecord(kept, row));
    if (at >= 0) rows[at] = row;
    else rows.push(row);
  }
  return rows;
}

function sameRecord(row: RawShot, next: RawShot): boolean {
  if (row.power !== next.power) return false;
  if (row.power === "max" && row.tankId !== next.tankId) return false;
  return (row.angle === next.angle && row.wind === next.wind) || (row.angle === -next.angle && row.wind === -next.wind);
}

function PowerRow({ power, onPick }: { power: PowerId; onPick: (power: PowerId) => void }) {
  return (
    <section className="mt-4">
      <div className="grid grid-cols-5 gap-1.5">
        {POWER_IDS.map((id) => {
          const on = id === power;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPick(id)}
              aria-pressed={on}
              className={`h-9 rounded-md text-sm font-semibold ${on ? "bg-brass text-ink" : "border border-line bg-surface text-fg"} ${on && id !== "max" ? "power-flash" : ""}`}
            >
              {POWER_LABEL[id]}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function timerAudio() {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!timerAudio.ctx) timerAudio.ctx = new Ctx();
  if (timerAudio.ctx.state === "suspended") void timerAudio.ctx.resume();
  return timerAudio.ctx;
}
timerAudio.ctx = null as AudioContext | null;

function timerBeep() {
  const ctx = timerAudio();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.13);
}

function WindControl({ wind, onChange }: { wind: number; onChange: (n: number) => void }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (left == null || left <= 0) return;
    if (left <= 3) timerBeep();
    const id = window.setTimeout(() => setLeft((n) => (n == null || n <= 1 ? null : n - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  const press = (n: number) => {
    onChange(n);
    timerAudio();
    setLeft((current) => (current == null ? 12 : current));
  };
  const bump = (d: number) => press(wind + d);
  return (
    <section className="mt-4 rounded-lg border border-line bg-surface p-3">
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          aria-label="Wind far left"
          onClick={() => press(-35)}
          className={`h-10 rounded-md border font-mono text-sm ${wind === -35 ? "border-brass bg-brass text-ink" : "border-line bg-bg"}`}
        >
          −35
        </button>
        <button
          type="button"
          aria-label="Wind center"
          onClick={() => press(0)}
          className={`h-10 rounded-md border font-mono text-sm ${wind === 0 ? "border-brass bg-brass text-ink" : "border-line bg-bg"}`}
        >
          0
        </button>
        <button
          type="button"
          aria-label="Wind far right"
          onClick={() => press(35)}
          className={`h-10 rounded-md border font-mono text-sm ${wind === 35 ? "border-brass bg-brass text-ink" : "border-line bg-bg"}`}
        >
          +35
        </button>
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        <Stepper label="Wind down 5" onClick={() => bump(-5)}>
          <ChevronsLeft className="size-6" aria-hidden />
        </Stepper>
        <Stepper label="Wind down 1" onClick={() => bump(-1)}>
          <ChevronLeft className="size-6" aria-hidden />
        </Stepper>
        <button
          type="button"
          onClick={() => {
            if (left != null) setLeft(null);
          }}
          className="relative flex h-12 w-16 shrink-0 items-center justify-center rounded-md border border-line bg-black"
          aria-live="polite"
          aria-label={
            left != null
              ? `${left} seconds, stop timer`
              : wind < 0
                ? `Wind ${Math.abs(wind)} left`
                : wind > 0
                  ? `Wind ${wind} right`
                  : "Wind 0"
          }
        >
          <span className="font-mono text-xl leading-none font-semibold tabular-nums">{Math.abs(wind)}</span>
          {left != null ? (
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 64 48" aria-hidden>
              <rect
                x="1.5"
                y="1.5"
                width="61"
                height="45"
                rx="10"
                fill="none"
                stroke="#3dcc5a"
                strokeWidth="3"
                pathLength={12}
                strokeDasharray="12"
                strokeDashoffset={12 - left}
                strokeLinecap="butt"
                style={{ transition: "stroke-dashoffset 1s linear" }}
              />
            </svg>
          ) : null}
        </button>
        <Stepper label="Wind up 1" onClick={() => bump(1)}>
          <ChevronRight className="size-6" aria-hidden />
        </Stepper>
        <Stepper label="Wind up 5" onClick={() => bump(5)}>
          <ChevronsRight className="size-6" aria-hidden />
        </Stepper>
      </div>
      <WindBar wind={wind} onSlide={press} />
    </section>
  );
}

function WindBar({ wind, onSlide }: { wind: number; onSlide: (n: number) => void }) {
  const magnitude = Math.min(35, Math.abs(wind));
  const green = (magnitude / 35) * 50;
  const slide = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const half = rect.width / 2;
    const raw = ((event.clientX - rect.left - half) / half) * 35;
    onSlide(Math.max(-35, Math.min(35, Math.round(raw))));
  };
  return (
    <div
      className="relative mt-2 touch-none rounded-sm bg-[#243040] p-[3px]"
      role="slider"
      aria-valuemin={-35}
      aria-valuemax={35}
      aria-valuenow={wind}
      aria-label="Wind"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        slide(event);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        slide(event);
      }}
    >
      <WindScale />
      <div className="relative h-7 overflow-hidden bg-black">
        {magnitude > 0 ? (
          <div
            className="absolute inset-y-0 bg-[#63a84a]"
            style={wind >= 0 ? { left: "50%", width: `${green}%` } : { right: "50%", width: `${green}%` }}
          />
        ) : null}
      </div>
      <WindScale />
      <div className="pointer-events-none absolute inset-y-[3px] left-1/2 z-10 w-[3px] -translate-x-1/2 bg-[#e10600]" />
    </div>
  );
}

function WindScale() {
  return (
    <div className="flex h-2.5">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={`l${i}`} className="h-full flex-1" style={windBlockStyle(i)} />
      ))}
      {Array.from({ length: 7 }, (_, i) => (
        <div key={`r${i}`} className="h-full flex-1" style={windBlockStyle(6 - i)} />
      ))}
    </div>
  );
}

function windBlockStyle(fromOutside: number): { background: string } {
  if (fromOutside % 2 === 0) return { background: "#a89868" };
  return { background: "#628094" };
}

function TankRow({
  tankId,
  tanks,
  onPick,
}: {
  tankId: string;
  tanks: { id: string; name: string; fitted: boolean }[];
  onPick: (id: string) => void;
}) {
  return (
    <section className="mt-4">
      <p className="text-xs tracking-wide text-muted uppercase">Tank</p>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {tanks.map((tank) => {
          const on = tank.id === tankId;
          return (
            <button
              key={tank.id}
              type="button"
              onClick={() => onPick(tank.id)}
              aria-pressed={on}
              className={`h-11 shrink-0 rounded-md px-3 text-sm font-medium ${on ? "bg-brass text-ink" : "border border-line bg-surface text-fg"}`}
            >
              {tank.name}
              {!tank.fitted ? <span className="ml-1 text-xs opacity-70">· est</span> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Arc({
  a,
  b,
  c,
  theta,
  nextTheta,
  wind,
  target,
  shot,
  nonMax,
}: {
  a: number;
  b: number;
  c: number;
  theta: number;
  nextTheta: number | null;
  wind: number;
  target: number;
  shot: string;
  nonMax: boolean;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const shots = useMemo(() => {
    const best = sampleArc(a, b, c, theta, wind);
    const next = nextTheta == null ? [] : sampleArc(a, b, c, nextTheta, wind);
    const calm = wind === 0 ? [] : sampleArc(a, b, c, theta, 0);
    return { best, next, calm };
  }, [a, b, c, theta, nextTheta, wind]);

  const geom = useMemo(() => {
    if (shots.best.length < 2) return null;
    const all = [...shots.best, ...shots.next, ...shots.calm];
    let minX = Math.min(0, target, ...all.map((p) => p.x));
    let maxX = Math.max(0, target, ...all.map((p) => p.x));
    let maxY = Math.max(0.4, ...all.map((p) => p.y));
    const padX = Math.max(0.35, (maxX - minX) * 0.08);
    const padY = Math.max(0.35, maxY * 0.12);
    const yLimit = maxY;
    minX -= padX;
    maxX += padX;
    maxY += padY;
    const worldW = Math.max(0.8, maxX - minX);
    const worldH = maxY;
    const mark = Math.max(worldW, worldH) * 0.018;
    const labelH = worldH * 0.16;
    return { minX, maxX, maxY, worldW, worldH, mark, labelH, yLimit };
  }, [shots, target]);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    const box = frame.current;
    if (!svg || !box || !geom) return;
    const place = () => {
      const pt = svg.createSVGPoint();
      pt.x = target;
      pt.y = 0;
      const ctm = svg.getScreenCTM();
      const bounds = box.getBoundingClientRect();
      if (!ctm) return;
      const p = pt.matrixTransform(ctm);
      setAt({ x: p.x - bounds.left, y: p.y - bounds.top });
    };
    place();
    const obs = new ResizeObserver(place);
    obs.observe(svg);
    return () => obs.disconnect();
  }, [geom, target]);

  if (!geom) return null;
  const { minX, maxX, maxY, worldW, worldH, mark, labelH, yLimit } = geom;
  const xStep = 5;
  const yStep = 5;
  const xTicks = axisTicks(minX, maxX, xStep);
  const yTicks = axisTicks(yStep, yLimit, yStep);

  return (
    <div ref={frame} className="relative mt-2">
      <svg
        ref={svgRef}
        viewBox={`${minX} ${-maxY} ${worldW} ${worldH + labelH}`}
        preserveAspectRatio="xMidYMax meet"
        className="h-44 w-full rounded-md border border-line bg-bg"
        role="img"
        aria-label="Flat-ground trajectory, true scale, in d"
      >
        <line
          x1={minX}
          y1={0}
          x2={maxX}
          y2={0}
          stroke="currentColor"
          className="text-line"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
        {shots.calm.length > 1 ? (
          <path
            d={toPath(shots.calm)}
            fill="none"
            stroke="currentColor"
            className="text-faint"
            strokeWidth="1.25"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        {shots.next.length > 1 ? (
          <path
            d={toPath(shots.next)}
            fill="none"
            stroke="currentColor"
            className="text-clay"
            strokeWidth="1.5"
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        <path
          d={toPath(shots.best)}
          fill="none"
          stroke="currentColor"
          className="text-brass"
          strokeWidth="2.25"
          vectorEffect="non-scaling-stroke"
        />
        {xTicks.map((x) => (
          <g key={`x${x}`}>
            <line
              x1={x}
              y1={0}
              x2={x}
              y2={mark * 1.6}
              stroke="currentColor"
              className="text-faint"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={x}
              y={labelH * 0.72}
              textAnchor="middle"
              className="fill-muted"
              fontSize={labelH * 0.46}
              fontFamily="ui-monospace, monospace"
            >
              {formatWhole(x)}
            </text>
          </g>
        ))}
        {yTicks.map((y) => (
          <g key={`y${y}`}>
            <line
              x1={0}
              y1={-y}
              x2={-mark * 1.6}
              y2={-y}
              stroke="currentColor"
              className="text-faint"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={-mark * 2.4}
              y={-y}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-muted"
              fontSize={labelH * 0.46}
              fontFamily="ui-monospace, monospace"
            >
              {formatWhole(y)}
            </text>
          </g>
        ))}
        <circle cx={0} cy={0} r={mark} className="text-fg" fill="currentColor" />
        <circle cx={target} cy={0} r={mark} className="text-clay" fill="currentColor" />
      </svg>
      {at ? (
        <span
          className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-full items-baseline gap-1 pb-1 font-mono text-base leading-none font-semibold"
          style={{ left: at.x, top: at.y, textShadow: "0 0 4px #000, 0 0 4px #000" }}
        >
          <span className="text-clay">{formatD(target)}</span>
          <span className={nonMax ? "text-[#ff2a2a]" : "text-fg"}>{shot}</span>
        </span>
      ) : null}
    </div>
  );
}

function formatWhole(d: number): string {
  return String(Math.round(d));
}

function formatD(d: number): string {
  const n = Math.round(d * 10) / 10;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function axisTicks(min: number, max: number, step: number): number[] {
  if (!(step > 0) || !(max > min)) return [];
  const ticks: number[] = [];
  let v = Math.ceil(min / step) * step;
  if (Math.abs(v) < step * 1e-6) v = 0;
  for (; v <= max + step * 1e-6 && ticks.length < 8; v += step) ticks.push(v);
  return ticks;
}

function toPath(pts: { x: number; y: number }[]) {
  return pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join(" ");
}

function sampleArc(a: number, b: number, c: number, theta: number, wind: number) {
  if (!(a > 0.05)) return [];
  const g = 1;
  const v = Math.sqrt(a * g);
  const th = (theta * Math.PI) / 180;
  const vx = v * Math.sin(th);
  const vy = v * Math.cos(th);
  if (vy <= 0.02) return [];
  const ax = (b * wind * g) / (2 * a);
  const T = (2 * vy) / g;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = (T * i) / 40;
    pts.push({
      x: vx * t + 0.5 * ax * t * t,
      y: Math.max(0, vy * t - 0.5 * g * t * t),
    });
  }
  const end = pts[pts.length - 1]?.x ?? 0;
  const want = predict(a, b, c, theta, wind);
  if (Math.abs(end) > 1e-6 && Number.isFinite(want)) {
    const scale = want / end;
    const up = Math.abs(scale);
    for (const point of pts) {
      point.x *= scale;
      point.y *= up;
    }
  }
  return pts;
}

function impliedFromHistory(
  data: AimData,
  shots: Shot[],
): { kind: "ab"; a: number; b: number; c: number } | { kind: "s"; s: number } | { kind: "note"; text: string } | null {
  if (shots.length < 2) return null;
  const power = shots[0]!.power;
  if (shots.some((shot) => shot.power !== power)) return null;

  if (power !== "max") {
    const { a, b, c } = data.shared[power];
    let num = 0;
    let den = 0;
    let n = 0;
    for (const shot of shots) {
      const screen = shot.mmPerScreen ?? data.mmPerScreen;
      if (!(screen && screen > 0)) continue;
      const base = predict(a, b, c, shot.angle, shot.wind);
      if (Math.abs(base) < 1e-8) continue;
      const distance = mmToUnits(shot.distanceMm, hudPerScreen(screen));
      num += distance * base;
      den += base * base;
      n += 1;
    }
    if (n < 2 || den < 1e-10 || !(num / den > 0)) return { kind: "note", text: "Can't imply s from these shots." };
    return { kind: "s", s: Math.sqrt(num / den) };
  }

  const tankId = shots[0]!.tankId;
  if (shots.some((shot) => shot.tankId !== tankId)) return null;
  const tank = data.tanks.find((t) => t.id === tankId);
  const rows: Observation[] = [];
  for (const shot of shots) {
    const screen = shot.mmPerScreen ?? data.mmPerScreen;
    if (!(screen && screen > 0)) continue;
    const scale = ((tank?.s ?? 1) > 0 ? (tank?.s ?? 1) : 1) ** 2;
    rows.push({
      theta: shot.angle,
      wind: shot.wind,
      distanceUnits: mmToUnits(shot.distanceMm, hudPerScreen(screen)) / scale,
    });
  }
  if (rows.length < 2) return { kind: "note", text: "Same tank. Need a screen width on these shots." };
  const fit = fitCoefficients(rows);
  if (!fit) return { kind: "note", text: "Same tank. Need more spread to separate a, b, and c." };
  return { kind: "ab", a: fit.a, b: fit.b, c: fit.c };
}

function History({
  open,
  shots,
  data,
  onToggle,
  onUse,
  onRemove,
  onEdit,
  onClear,
}: {
  open: boolean;
  shots: Shot[];
  data: AimData;
  onToggle: () => void;
  onUse: (shot: Shot) => void;
  onRemove: (id: string) => void;
  onEdit: (id: string, patch: Partial<Pick<Shot, "angle" | "wind" | "distanceMm">>) => void;
  onClear: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const implied = impliedFromHistory(data, shots);
  return (
    <section className="mt-4 rounded-lg border border-line bg-surface">
      <button type="button" onClick={onToggle} className="flex w-full items-center justify-between px-3 py-3 text-sm" aria-expanded={open}>
        Recent shots
        <span className="flex items-center gap-2 text-muted">
          {shots.length}
          <ChevronDown className={`size-4 ${open ? "rotate-180" : ""}`} />
        </span>
      </button>
      {open ? (
        <div className="border-t border-line px-3 py-2">
          {shots.length === 0 ? <p className="py-2 text-sm text-muted">Nothing saved yet.</p> : null}
          {shots.map((shot) => (
            <div key={shot.id} className="flex items-stretch gap-1 border-b border-line last:border-b-0">
              <div className="min-w-0 flex-1 py-2">
                <span className="text-sm font-medium">
                  {shot.tankName} · {POWER_LABEL[shot.power]}
                </span>
                {editing === shot.id ? (
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    <HitField label="Angle" value={shot.angle} onCommit={(angle) => onEdit(shot.id, { angle })} />
                    <HitField label="Wind" value={shot.wind} onCommit={(wind) => onEdit(shot.id, { wind })} />
                    <HitField label="Distance" value={shot.distanceMm} focus onCommit={(distanceMm) => onEdit(shot.id, { distanceMm })} />
                  </div>
                ) : (
                  <button type="button" onClick={() => onUse(shot)} className="mt-0.5 block w-full text-left font-mono text-xs text-muted">
                    {shot.angle > 0 ? "+" : ""}
                    {shot.angle}° · {signed(shot.wind, 0)} · {signed(shot.distanceMm, 0)}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const closing = editing === shot.id;
                  setEditing(closing ? null : shot.id);
                  if (closing) window.scrollTo(0, 0);
                }}
                className="px-1 text-sm font-medium text-brass"
              >
                {editing === shot.id ? "Done" : "Edit"}
              </button>
              <button type="button" aria-label="Delete shot" onClick={() => onRemove(shot.id)} className="px-2 text-muted">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
          {implied?.kind === "ab" ? (
            <p className="py-2 font-mono text-xs text-muted">
              Implied a {implied.a.toFixed(2)} · b {implied.b.toFixed(3)} · c {implied.c.toFixed(3)}
            </p>
          ) : null}
          {implied?.kind === "s" ? (
            <p className="py-2 font-mono text-xs text-muted">Implied s {implied.s.toFixed(3)}</p>
          ) : null}
          {implied?.kind === "note" ? <p className="py-2 text-xs text-muted">{implied.text}</p> : null}
          {shots.length > 0 ? (
            confirm ? (
              <div className="flex gap-2 py-2">
                <button type="button" className="h-10 flex-1 rounded-md bg-clay text-sm font-medium text-ink" onClick={() => { onClear(); setConfirm(false); window.scrollTo(0, 0); }}>
                  Clear all
                </button>
                <button type="button" className="h-10 flex-1 rounded-md border border-line text-sm" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between py-2">
                <button
                  type="button"
                  onClick={() => {
                    const state = useAim.getState();
                    const rows: Omit<RawShot, "id">[] = [];
                    for (const shot of shots) {
                      const screen = shot.mmPerScreen ?? state.mmPerScreen;
                      if (!(screen && screen > 0)) continue;
                      rows.push({
                        tankId: shot.tankId,
                        power: shot.power,
                        angle: shot.angle,
                        wind: shot.wind,
                        distanceUnits: mmToUnits(shot.distanceMm, hudPerScreen(screen)),
                      });
                    }
                    if (rows.length > 0) state.addRaw(rows);
                    state.clearHistory();
                    setEditing(null);
                    window.scrollTo(0, 0);
                  }}
                  className="text-xs font-medium text-brass"
                >
                  Move to pool
                </button>
                <button type="button" onClick={() => setConfirm(true)} className="text-xs text-muted">
                  Clear all
                </button>
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function HitField({ label, value, onCommit, focus = false }: { label: string; value: number; onCommit: (n: number) => void; focus?: boolean }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = (next: string) => {
    const n = Number(next);
    if (Number.isFinite(n)) onCommit(Math.round(n));
    else setText(String(value));
  };
  return (
    <label className="block text-[10px] tracking-wide text-muted uppercase">
      {label}
      <span className="mt-0.5 flex h-9">
        <button
          type="button"
          aria-label={`Change sign of ${label}`}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => setText((current) => (current.startsWith("-") ? current.slice(1) || "0" : `-${current || "0"}`))}
          className="w-7 shrink-0 rounded-l-md border border-line bg-raised font-mono text-base text-fg"
        >
          −
        </button>
        <input
          aria-label={label}
          autoFocus={focus}
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={(event) => commit(event.target.value)}
          className="min-w-0 flex-1 rounded-r-md border border-l-0 border-line bg-black px-1 text-center font-mono text-base text-fg"
        />
      </span>
    </label>
  );
}

function parseRawLines(text: string, data: AimState): Omit<RawShot, "id">[] {
  const rows: Omit<RawShot, "id">[] = [];
  for (const line of text.split(/\n+/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    let tankId = data.tankId;
    let power = data.power;
    const nums: number[] = [];
    let words = 0;
    for (const token of trimmed.split(/[,;\s]+/).filter(Boolean)) {
      if (/^[+-]?\d+(?:\.\d+)?$/.test(token)) {
        nums.push(Number(token));
        continue;
      }
      words += 1;
      const key = token.toLowerCase();
      if (key === "landing_u" || key === "d" || key === "tank" || key === "angle" || key === "theta" || key === "θ" || key === "wind" || key === "w" || key === "power") continue;
      if ((POWER_IDS as readonly string[]).includes(key)) {
        power = key as PowerId;
        continue;
      }
      const tank = data.tanks.find((item) => item.id === key || item.name.toLowerCase() === key);
      if (tank) tankId = tank.id;
    }
    if (words > 0 && nums.length === 0) continue;
    if (nums.length !== 3) continue;
    const angle = Math.round(nums[0]!);
    const wind = Math.round(nums[1]!);
    if (angle < -89 || angle > 89 || wind < -35 || wind > 35) continue;
    rows.push({ tankId, power, angle, wind, distanceUnits: nums[2]! });
  }
  return rows;
}

function RawBox({ data }: { data: AimState }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const add = () => {
    const rows = parseRawLines(text, data);
    if (rows.length === 0) {
      setNote("No rows. Use tank, power, θ, w, d.");
      return;
    }
    data.addRaw(rows);
    setText("");
    setNote(`Added ${rows.length}.`);
  };
  const replace = () => {
    const rows = parseRawLines(text, data);
    if (rows.length === 0) {
      setNote("No rows. Use tank, power, θ, w, d.");
      return;
    }
    data.replaceRaw(rows);
    setText("");
    setNote(`Pool replaced. ${useAim.getState().pool.length} shots.`);
  };
  return (
    <div>
      <p className="text-sm font-medium">Pool · {data.pool.length} · rec {toRec(data.pool).length}</p>
      <p className="mt-1 text-xs text-muted">
        tank, power, θ, w, d. 10 = 1 screen. Every line stays in the pool. Rec averages an exact repeat. Left and right still mirror when aiming.
      </p>
      <textarea
        aria-label="Raw shots"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder={"carrot,max,12,5,17.01"}
        className="mt-2 w-full rounded-md border border-line bg-bg p-2 font-mono text-xs"
      />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={replace} className="h-11 rounded-md bg-raised text-sm font-medium">
          Replace pool
        </button>
        <button type="button" onClick={add} className="h-11 rounded-md border border-line text-sm">
          Add
        </button>
      </div>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
      {data.pool.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            data.clearRaw();
            setNote("Pool cleared.");
          }}
          className="mt-1 text-xs text-muted"
        >
          Clear
        </button>
      ) : null}
      {data.pool.slice(-4).reverse().map((row) => {
        const name = data.tanks.find((tank) => tank.id === row.tankId)?.name ?? row.tankId;
        return (
          <p key={row.id} className="mt-1 font-mono text-xs text-faint">
            {name} {POWER_LABEL[row.power]} {row.angle > 0 ? "+" : ""}
            {row.angle}° · {row.wind > 0 ? "+" : ""}
            {row.wind} · {row.distanceUnits > 0 ? "+" : ""}
            {row.distanceUnits.toFixed(2)} u{row.n && row.n > 1 ? ` ×${row.n}` : ""}
          </p>
        );
      })}
    </div>
  );
}

function Tune({ open, onToggle, data }: { open: boolean; onToggle: () => void; data: AimState }) {
  return (
    <section className="mt-3 rounded-lg border border-line bg-surface">
      <button type="button" onClick={onToggle} className="flex w-full items-center justify-between px-3 py-3 text-sm" aria-expanded={open}>
        Tune model
        <ChevronDown className={`size-4 text-muted ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div className="space-y-4 border-t border-line px-3 py-3">
          <ScaleRow value={activeShotScale(data)} onChange={data.setShotScale} />
          <p className="text-xs text-muted">
            d = s² · (a·sin(2θ) + b·w·cos²(θ) + c·cos(2θ)). Stored a, b, and c match on Max, Full, Half, Third, and Fourth. Only s changes. Wind 0: Full at 10° lands 10 units, Half at 20°, Third at 30°, Fourth at 40°.
          </p>
          <CoeffEditor data={data} />
          <RawBox data={data} />
          <FitPanel data={data} />
          <TankAdmin data={data} />
          <Transfer />
        </div>
      ) : null}
    </section>
  );
}

function ScaleRow({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className="block text-sm">
      Velocity scale s
      <input
        type="number"
        min={0.05}
        step={0.05}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const n = Number(text);
          if (Number.isFinite(n) && n > 0) onChange(n);
          else setText(String(value));
        }}
        className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-3 font-mono text-base"
      />
    </label>
  );
}

function CoeffEditor({ data }: { data: AimState }) {
  const tank = data.tanks.find((t) => t.id === data.tankId) ?? data.tanks[0]!;
  const power = data.power;
  if (power === "max") {
    return (
      <CoeffFields
        title={`${tank.name} Max`}
        a={tank.a}
        b={tank.b}
        c={tank.c}
        onSave={(a, b, c) => data.updateTank(tank.id, { a, b, c, fitted: true })}
      />
    );
  }
  const shared = data.shared[power];
  return (
    <CoeffFields
      title={`${POWER_LABEL[power]} shared`}
      a={shared.a}
      b={shared.b}
      c={shared.c}
      onSave={(a, b, c) => data.updateShared(power, { a, b, c, fitted: true })}
    />
  );
}

function CoeffFields({
  title,
  a,
  b,
  c,
  onSave,
}: {
  title: string;
  a: number;
  b: number;
  c: number;
  onSave: (a: number, b: number, c: number) => void;
}) {
  const [av, setAv] = useState(String(a));
  const [bv, setBv] = useState(String(b));
  const [cv, setCv] = useState(String(c));
  useEffect(() => {
    setAv(String(a));
    setBv(String(b));
    setCv(String(c));
  }, [a, b, c, title]);
  return (
    <div>
      <p className="text-sm font-medium">{title}</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Field label="a" value={av} onChange={setAv} />
        <Field label="b" value={bv} onChange={setBv} />
        <Field label="c" value={cv} onChange={setCv} />
      </div>
      <button
        type="button"
        className="mt-2 h-11 w-full rounded-md bg-raised text-sm font-medium"
        onClick={() => {
          const na = Number(av);
          const nb = Number(bv);
          const nc = Number(cv);
          if (Number.isFinite(na) && Number.isFinite(nb) && Number.isFinite(nc)) onSave(na, nb, nc);
        }}
      >
        Save coefficients
      </button>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="text-xs text-muted">
      {label}
      <input
        type="number"
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-11 w-full rounded-md border border-line bg-bg px-2 font-mono text-base text-fg"
      />
    </label>
  );
}

function FitPanel({ data }: { data: AimState }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  if (!data.mmPerScreen) return null;
  return (
    <div>
      <p className="text-sm font-medium">Fit a, b, and c from shots</p>
      <p className="mt-1 text-xs text-muted">One shot per line: angle, wind, landing mm. Uses the current screen calibration.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder={"angle, wind, landing mm\n10, 0, 101"}
        className="mt-2 w-full rounded-md border border-line bg-bg p-2 font-mono text-xs text-fg"
      />
      <button
        type="button"
        className="mt-2 h-11 w-full rounded-md bg-brass text-sm font-semibold text-ink"
        onClick={() => {
          const rows = parseObservations(text, hudPerScreen(data.mmPerScreen!));
          const fit = fitCoefficients(rows);
          if (!fit) {
            setMessage("Need at least three usable rows, and some spread in angle or wind.");
            return;
          }
          if (data.power === "max") data.updateTank(data.tankId, { a: fit.a, b: fit.b, c: fit.c, fitted: true });
          else data.updateShared(data.power, { a: fit.a, b: fit.b, c: fit.c, fitted: true });
          const check = predict(fit.a, fit.b, fit.c, rows[0]!.theta, rows[0]!.wind);
          setMessage(
            `Fitted n=${fit.n}, RMSE ${trim(fit.rmse, 3)} units. a ${trim(fit.a, 3)}, b ${trim(fit.b, 3)}, c ${trim(fit.c, 3)}. First row predicts ${trim(check, 2)} u.`,
          );
        }}
      >
        Fit and apply to {data.power === "max" ? "this tank Max" : POWER_LABEL[data.power]}
      </button>
      {message ? <p className="mt-2 text-xs text-muted">{message}</p> : null}
    </div>
  );
}

function TankAdmin({ data }: { data: AimState }) {
  const [name, setName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  return (
    <div>
      <p className="text-sm font-medium">Tanks</p>
      <ul className="mt-2 space-y-1">
        {data.tanks.map((tank) => (
          <li key={tank.id} className="flex items-center justify-between gap-2 text-sm">
            <button type="button" className="text-left" onClick={() => data.setTankId(tank.id)}>
              {tank.name}
              <span className="ml-2 font-mono text-xs text-faint">
                {trim(tank.a, 2)} / {trim(tank.b, 3)} / {trim(tank.c, 3)} · s {trim(tank.s, 2)}
                {tank.fitted ? "" : " est"}
              </span>
            </button>
            {pendingDelete === tank.id ? (
              <span className="flex gap-2 text-xs">
                <button type="button" className="text-clay" onClick={() => { data.deleteTank(tank.id); setPendingDelete(null); }}>
                  Delete
                </button>
                <button type="button" className="text-muted" onClick={() => setPendingDelete(null)}>
                  Cancel
                </button>
              </span>
            ) : (
              <button
                type="button"
                className="text-xs text-muted"
                disabled={data.tanks.length < 2}
                onClick={() => setPendingDelete(tank.id)}
              >
                Delete
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <input
          aria-label="New tank name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="New tank"
          className="h-11 min-w-0 flex-1 rounded-md border border-line bg-bg px-3 text-base"
        />
        <button
          type="button"
          className="inline-flex h-11 items-center gap-1 rounded-md bg-raised px-3 text-sm"
          onClick={() => {
            data.addTank(name);
            setName("");
          }}
        >
          <Plus className="size-4" />
          Add
        </button>
      </div>
    </div>
  );
}

function Transfer() {
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<Staged | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const dump = (kind: "history" | "model" | "pool") => {
    const state = useAim.getState();
    if (kind === "pool") {
      const csv = exportPool(state);
      setRaw(csv);
      setPreview(null);
      setNote("Pool only. One line per measurement. Rec is not in this file.");
      const blob = new Blob([csv], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "crazy-tank-pool.csv";
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const payload = kind === "history" ? exportHistory(state) : exportModel(state);
    const json = JSON.stringify(payload, null, 2);
    setRaw(json);
    setPreview(null);
    setNote(kind === "history" ? "History only. Copy it, or use the download." : "Tune model only. History was left out.");
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = kind === "history" ? "crazy-tank-history.json" : "crazy-tank-model.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <p className="text-sm font-medium">Export / import</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => dump("history")} className="h-11 rounded-md bg-raised text-sm font-medium">
          History
        </button>
        <button type="button" onClick={() => dump("model")} className="h-11 rounded-md bg-raised text-sm font-medium">
          Tune model
        </button>
        <button type="button" onClick={() => dump("pool")} className="col-span-2 h-11 rounded-md bg-raised text-sm font-medium">
          Pool
        </button>
        <label className="col-span-2 inline-flex h-11 cursor-pointer items-center justify-center rounded-md border border-line text-sm">
          Import file
          <input
            type="file"
            accept="application/json,.json,text/plain"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const text = await file.text();
              stage(text, setRaw, setPreview, setNote);
            }}
          />
        </label>
      </div>
      <textarea
        aria-label="Backup JSON"
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        rows={5}
        placeholder="Paste a history or tune-model file"
        className="mt-2 w-full rounded-md border border-line bg-bg p-2 font-mono text-xs"
      />
      <button
        type="button"
        className="mt-2 h-10 text-sm text-brass"
        onClick={() => stage(raw, setRaw, setPreview, setNote)}
      >
        Review paste
      </button>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
      {preview ? (
        <div className="mt-2 rounded-md border border-brass/40 p-3">
          <p className="text-sm">{preview.summary}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="h-11 flex-1 rounded-md bg-brass text-sm font-semibold text-ink"
              onClick={() => {
                useAim.getState().replaceAll(preview.data);
                setPreview(null);
                setNote("Restored.");
              }}
            >
              Overwrite
            </button>
            <button type="button" className="h-11 flex-1 rounded-md border border-line text-sm" onClick={() => setPreview(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

type Staged = { summary: string; data: AimData };

function stage(
  text: string,
  setRaw: (v: string) => void,
  setPreview: (v: Staged | null) => void,
  setNote: (v: string | null) => void,
) {
  const poolRows = parsePoolText(text);
  if (poolRows) {
    const current = useAim.getState();
    const data = sanitizeAim({ ...current, pool: poolRows }, false);
    setRaw(text);
    setPreview({ summary: `Replace the pool with ${data.pool.length} measurements? Coefficients and history stay.`, data });
    setNote(null);
    return;
  }
  try {
    const parsed = JSON.parse(text) as {
      kind?: string;
      history?: unknown;
      tanks?: unknown;
      shared?: unknown;
      raw?: unknown;
      pool?: unknown;
      maxFit?: string;
      powerPins?: string;
    };
    const current = useAim.getState();
    setRaw(text);
    if (parsed.kind === "history") {
      const data = sanitizeAim({ ...current, history: parsed.history }, false);
      setPreview({ summary: `Replace history with ${data.history.length} shots? Tune model stays.`, data });
      setNote(null);
      return;
    }
    if (parsed.kind === "model") {
      const data = sanitizeAim(
        {
          ...current,
          tanks: parsed.tanks,
          shared: parsed.shared,
          maxFit: parsed.maxFit,
          powerPins: parsed.powerPins,
          history: current.history,
          pool: Array.isArray(parsed.pool) ? parsed.pool : Array.isArray(parsed.raw) ? parsed.raw : current.pool,
        },
        false,
      );
      setPreview({ summary: `Replace tune model with ${data.tanks.length} tanks? History stays.`, data });
      setNote(null);
      return;
    }
    const data = importPayload(parsed);
    setPreview({
      summary: `Replace everything with ${data.tanks.length} tanks, ${data.history.length} shots${data.mmPerScreen ? `, calibration ${trim(data.mmPerScreen, 1)} mm` : ", no calibration"}?`,
      data,
    });
    setNote(null);
  } catch {
    setPreview(null);
    setNote("That text is not a pool file or valid JSON.");
  }
}

function parsePoolText(text: string): Omit<RawShot, "id">[] | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { kind?: string; raw?: unknown };
      if (parsed.kind !== "pool" || !Array.isArray(parsed.raw)) return null;
      return parsed.raw as Omit<RawShot, "id">[];
    } catch {
      return null;
    }
  }
  const lines = trimmed.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const first = lines[0]?.toLowerCase() ?? "";
  if (!first.startsWith("tank,") && !first.startsWith("tank\t")) return null;
  const rows: Omit<RawShot, "id">[] = [];
  for (const line of lines.slice(1)) {
    const parts = line.split(/[,;\t]/).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 5) continue;
    const angle = Number(parts[2]);
    const wind = Number(parts[3]);
    const distanceUnits = Number(parts[4]);
    const n = Number(parts[5]);
    const power = parts[1] as PowerId;
    if (!POWER_IDS.includes(power) || ![angle, wind, distanceUnits].every(Number.isFinite)) continue;
    rows.push({
      tankId: parts[0]!.toLowerCase(),
      power,
      angle,
      wind,
      distanceUnits,
      n: Number.isFinite(n) && n > 0 ? Math.round(n) : 1,
    });
  }
  return rows;
}

function Stepper({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="inline-flex h-12 min-w-0 flex-1 items-center justify-center rounded-md border border-line bg-raised">
      {children}
    </button>
  );
}

function backToTop() {
  const run = () => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    let node: HTMLElement | null = document.body;
    while (node) {
      node.scrollTop = 0;
      node = node.parentElement;
    }
  };
  run();
  for (const wait of [80, 200, 400, 700]) window.setTimeout(run, wait);
  const vv = window.visualViewport;
  if (!vv) return;
  vv.addEventListener("resize", run);
  vv.addEventListener("scroll", run);
  window.setTimeout(() => {
    vv.removeEventListener("resize", run);
    vv.removeEventListener("scroll", run);
  }, 800);
}

function snapMm(n: number) {
  return Math.round(n);
}

function targetReach(mmPerScreen: number) {
  return Math.round(mmPerScreen * 2.4);
}

function stepMm(value: number, delta: number) {
  return snapMm(value + delta);
}

function selectDistanceDigits(el: HTMLInputElement) {
  const start = el.value.startsWith("-") ? 1 : 0;
  el.setSelectionRange(start, el.value.length);
}

function numberInput(n: number) {
  if (!Number.isFinite(n)) return "";
  return String(n);
}

function trim(n: number, digits: number) {
  if (!Number.isFinite(n)) return "—";
  return String(Number(n.toFixed(digits)));
}

function signed(n: number, digits: number) {
  const v = trim(n, digits);
  if (n > 0) return `+${v}`;
  return v;
}
