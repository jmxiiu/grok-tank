/** θ is degrees from vertical. Positive θ aims right. Positive wind blows right. */
export function predict(a: number, b: number, c: number, thetaDeg: number, wind: number): number {
  const th = (thetaDeg * Math.PI) / 180;
  return a * Math.sin(2 * th) + b * wind * Math.cos(th) ** 2 + c * Math.cos(2 * th);
}

export function mmToUnits(mm: number, mmPerScreen: number): number {
  return (mm * 10) / mmPerScreen;
}

export function unitsToMm(units: number, mmPerScreen: number): number {
  return (units * mmPerScreen) / 10;
}

/** 696.5 mm of real screen is 87.5 on the HUD map. Target numbers stay in that map's units. */
export const HUD_SCREEN = 87.5;
export const PHYSICAL_BASE = 696.5;

export function hudPerScreen(physicalMm: number): number {
  return (physicalMm * HUD_SCREEN) / PHYSICAL_BASE;
}

export type AngleHit = {
  theta: number;
  landing: number;
  err: number;
  /** True when this landing came from a measured shot, not the formula. */
  raw?: boolean;
};

export type SolveResult = {
  best: AngleHit | null;
  next: AngleHit | null;
  minLanding: number;
  maxLanding: number;
  unreachable: boolean;
};

const SLACK = 0.05;
/** Recorded shots apply only inside this many d. 2 mm on the old 87.5 HUD scale. */
export const REC_D = 20 / 87.5;

export function solve(
  a: number,
  b: number,
  c: number,
  targetUnits: number,
  wind: number,
  rawAt?: (theta: number) => number | null,
  screenMm?: number,
): SolveResult {
  const hits: AngleHit[] = [];
  let minLanding = Infinity;
  let maxLanding = -Infinity;

  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    return { best: null, next: null, minLanding: 0, maxLanding: 0, unreachable: true };
  }

  for (let theta = -89; theta <= 89; theta++) {
    const measured = rawAt?.(theta);
    const gapD = measured != null && Number.isFinite(measured) ? Math.abs(measured - targetUnits) : null;
    const raw = gapD != null && gapD <= REC_D;
    const landing = raw && measured != null ? measured : predict(a, b, c, theta, wind);
    if (landing < minLanding) minLanding = landing;
    if (landing > maxLanding) maxLanding = landing;
    hits.push({ theta, landing, err: Math.abs(landing - targetUnits), raw });
  }

  let globalBest = hits[0]!;
  for (const hit of hits) {
    if (closer(hit, globalBest)) globalBest = hit;
  }

  const posHits = hits.filter((hit) => hit.theta > 0);
  const negHits = hits.filter((hit) => hit.theta < 0);
  const posPeak = posHits.reduce((peak, hit) => (hit.landing > peak.landing ? hit : peak), posHits[0]!);
  const negPeak = negHits.reduce((peak, hit) => (hit.landing < peak.landing ? hit : peak), negHits[0]!);
  const steep = [
    minErr(hits, (hit) => hit.theta >= 0 && hit.theta <= posPeak.theta),
    minErr(hits, (hit) => hit.theta <= 0 && hit.theta >= negPeak.theta),
  ];
  let best = steep[0] ?? globalBest;
  for (const hit of steep) {
    if (hit && closer(hit, best)) best = hit;
  }

  if (screenMm && screenMm > 0) {
    let recorded: AngleHit | null = null;
    for (const hit of hits) {
      if (!hit.raw) continue;
      if (Math.abs(hit.landing - targetUnits) > REC_D) continue;
      if (!recorded || closer(hit, recorded)) recorded = hit;
    }
    if (recorded) best = recorded;
  }

  const unreachable = targetUnits > maxLanding + SLACK || targetUnits < minLanding - SLACK;
  return { best, next: null, minLanding, maxLanding, unreachable };
}

function minErr(hits: AngleHit[], keep: (hit: AngleHit) => boolean): AngleHit | null {
  let best: AngleHit | null = null;
  for (const hit of hits) {
    if (!keep(hit)) continue;
    if (!best || closer(hit, best)) best = hit;
  }
  return best;
}

function closer(a: AngleHit, b: AngleHit): boolean {
  if (a.err < b.err - 1e-9) return true;
  if (b.err < a.err - 1e-9) return false;
  return Math.abs(a.theta) < Math.abs(b.theta);
}

export type Observation = { theta: number; wind: number; distanceUnits: number };

export type FitResult = { a: number; b: number; c: number; rmse: number; n: number };

/** Linear least squares for d = a·sin(2θ) + b·w·cos²(θ) + c·cos(2θ). */
export function fitCoefficients(rows: Observation[]): FitResult | null {
  if (rows.length < 3) return null;
  const s = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const r = [0, 0, 0];
  for (const row of rows) {
    const th = (row.theta * Math.PI) / 180;
    const x = [Math.sin(2 * th), row.wind * Math.cos(th) ** 2, Math.cos(2 * th)];
    for (let i = 0; i < 3; i++) {
      r[i]! += x[i]! * row.distanceUnits;
      for (let j = 0; j < 3; j++) s[i]![j]! += x[i]! * x[j]!;
    }
  }
  const solved = solveLinear(s, r);
  if (!solved) return null;
  const [a, b, c] = solved;
  if (a == null || b == null || c == null || !Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return null;
  let sse = 0;
  for (const row of rows) {
    const err = predict(a, b, c, row.theta, row.wind) - row.distanceUnits;
    sse += err * err;
  }
  return { a, b, c, rmse: Math.sqrt(sse / rows.length), n: rows.length };
}

function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let i = col + 1; i < n; i++) if (Math.abs(a[i]![col]!) > Math.abs(a[pivot]![col]!)) pivot = i;
    if (Math.abs(a[pivot]![col]!) < 1e-12) return null;
    if (pivot !== col) {
      const swap = a[col]!;
      a[col] = a[pivot]!;
      a[pivot] = swap;
    }
    const div = a[col]![col]!;
    for (let j = col; j <= n; j++) a[col]![j]! /= div;
    for (let i = 0; i < n; i++) {
      if (i === col) continue;
      const factor = a[i]![col]!;
      for (let j = col; j <= n; j++) a[i]![j]! -= factor * a[col]![j]!;
    }
  }
  return a.map((row) => row[n]!);
}

export function parseObservations(text: string, mmPerScreen: number): Observation[] {
  const rows: Observation[] = [];
  for (const line of text.split(/\n+/)) {
    const parts = line
      .trim()
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map(Number);
    if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) continue;
    rows.push({
      theta: parts[0]!,
      wind: parts[1]!,
      distanceUnits: mmToUnits(parts[2]!, mmPerScreen),
    });
  }
  return rows;
}
