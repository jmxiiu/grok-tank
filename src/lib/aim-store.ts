import { create } from "zustand";
import { persist } from "zustand/middleware";

export const POWER_IDS = ["max", "full", "half", "third", "fourth"] as const;
export type PowerId = (typeof POWER_IDS)[number];

export const POWER_LABEL: Record<PowerId, string> = {
  max: "Max",
  full: "Full",
  half: "Half",
  third: "Third",
  fourth: "Fourth",
};

/** Lower index is weaker. Used to suggest the next velocity that can reach. */
export const POWER_LADDER: PowerId[] = ["fourth", "third", "half", "full", "max"];

export type Coeff = { a: number; b: number; c: number; fitted: boolean; s: number };

export type Tank = { id: string; name: string } & Coeff;

export type Shot = {
  id: string;
  tankId: string;
  tankName: string;
  power: PowerId;
  angle: number;
  wind: number;
  distanceMm: number;
  /** Millimeters per screen width when this shot was logged. */
  mmPerScreen?: number;
  /** Signed millimeters. Positive means the shot lands to the right of the target. */
  missMm?: number;
  ts: number;
};

/** A measured landing. Pool keeps every measurement. Rec averages exact repeats. */
export type RawShot = {
  id: string;
  tankId: string;
  power: PowerId;
  angle: number;
  wind: number;
  distanceUnits: number;
  /** Copies of this landing, used only when an old averaged row is expanded. */
  n?: number;
};

export type SharedPoints = Record<Exclude<PowerId, "max">, Coeff>;

const CROSS: Coeff = { a: 34.18, b: 0.706, c: 0, fitted: true, s: 1 };
/** Cross, Carrot, and Secwind Max share this. Other tanks stay on CROSS. */
const MAX_FIT: Coeff = { a: 34.48, b: 0.715, c: -0.633, fitted: true, s: 1 };
const SCREEN_ACTUAL: [number, number][] = [
  [87.5, 696.5],
  [87, 696.5],
  [47.5, 381.5],
  [48, 381.5],
];

function remapScreen(mm: number): number | null {
  const hit = SCREEN_ACTUAL.find(([old]) => Math.abs(old - mm) < 0.05);
  return hit ? hit[1] : null;
}
export const MAX_FIT_PIN = "cross-carrot-secwind-34.48-c";

/** Wind 0. s² · (a·sin(2θ) + c·cos(2θ)) = 10, θ from vertical. a, b, and c match Cross Max. */
function sFor10(thetaDeg: number): number {
  const th = (thetaDeg * Math.PI) / 180;
  const reach = MAX_FIT.a * Math.sin(2 * th) + MAX_FIT.c * Math.cos(2 * th);
  return Math.round(Math.sqrt(10 / reach) * 1e6) / 1e6;
}

export const POWER_PINS = "angle-10u-v26-34.48-c";
export const RAW_SEED_PIN = "cross-max-u-v18";

/** Cross Max landings already in model units. 10 units = 1 screen. */
const SEEDED_RAW: Omit<RawShot, "id">[] = (
  [
    [-13, 34, 6.9],
    [-13, 33, 6.32],
    [-2, 18, 10.11],
    [-9, 30, 9.43],
    [-12, 35, 9.31],
    [-10, 30, 7.93],
    [-1, 13, 8.16],
    [6, 1, 5.98],
    [16, -19, 4.37],
    [3, 1, 2.53],
    [-11, 29, 7.47],
    [-14, 35, 6.55],
    [-12, 31, 6.55],
    [-5, 19, 6.44],
    [7, 2, 8.05],
    [-13, 35, 7.82],
    [27, -31, 10.23],
    [21, -35, 0.8],
    [19, -31, 1.26],
    [16, -26, 0],
    [15, -23, 1.72],
    [8, -10, 1.49],
    [-3, 9, 2.64],
    [-6, 13, 2.18],
    [0, 4, 2.18],
    [5, -3, 3.22],
    [17, -23, 3.33],
    [22, -31, 4.25],
    [-3, 18, 8.16],
    [-4, 20, 8.16],
    [-17, 30, 0],
    [-12, 22, 0.92],
    [-8, 16, 1.38],
    [-2, 5, 1.38],
    [-6, 13, 2.41],
    [0, 1, 0.23],
    [5, -6, 1.26],
    [7, -10, 0],
    [6, -7, 1.49],
    [-10, 22, 2.41],
    [-19, 35, -0.34],
    [-13, 25, 1.03],
    [-4, 11, 2.07],
    [-7, 16, 2.41],
    [-19, 15, -12.53],
    [-8, -1, -10.34],
    [-11, 35, 11.38],
    [-10, 35, 11.38],
    [-9, 35, 12.87],
    [-7, 31, 12.87],
    [0, 14, 12.64],
    [0, 13, 9.2],
    [-7, 22, 7.01],
    [-10, 28, 6.55],
    [27, -35, 8.28],
    [19, -21, 7.59],
    [17, -17, 7.01],
    [20, -24, 7.01],
    [22, -28, 6.21],
    [26, -35, 6.44],
    [24, -32, 6.78],
    [14, -15, 5.52],
    [7, -2, 5.4],
    [-6, 17, 5.75],
    [-7, 17, 4.25],
    [-5, 14, 2.99],
    [-3, 10, 3.33],
    [-37, 35, -18.39],
    [-35, 35, -16.09],
    [-36, 35, -17.24],
    [-31, 28, -17.13],
    [-28, 25, -15.98],
    [7, -20, -6.9],
    [9, -24, -6.9],
    [7, -20, -6.9],
    [-16, 17, -7.13],
    [-19, 22, -7.93],
    [-9, 32, 10.92],
    [-9, 32, 10.92],
    [-7, 28, 11.03],
    [3, 13, 11.03],
    [27, -35, 8.16],
    [25, -30, 8.16],
    [20, -21, 8.85],
    [16, -13, 8.16],
    [10, -3, 8.97],
    [8, 0, 8.85],
    [5, 5, 8.62],
    [-3, 18, 8.62],
    [-9, 28, 8.05],
    [-13, 4, -12.64],
    [-17, 10, -12.76],
    [-22, 17, -14.02],
    [-11, 5, -9.2],
    [-10, 4, -9.77],
    [26, -35, 6.32],
    [26, -35, 6.32],
    [25, -33, 6.21],
    [26, -35, 6.55],
    [25, -32, 6.9],
    [23, -28, 7.59],
    [-14, 35, 6.55],
    [-12, 31, 6.55],
    [-6, 19, 6.32],
    [-2, 12, 5.98],
    [-9, 4, -8.51],
    [5, -20, -8.51],
    [13, -35, -9.31],
    [8, -23, -7.7],
    [-12, 5, -10.46],
    [-11, 3, -10.46],
    [-12, 3, -11.84],
    [-8, -4, -12.53],
    [-2, -15, -12.53],
    [2, -21, -13.56],
    [6, -27, -13.33],
    [-6, -3, -12.07],
    [-8, -1, -10.46],
    [-12, 5, -10.46],
    [-8, -2, -11.03],
    [-4, -8, -10.69],
    [6, -24, -11.26],
    [10, -35, -12.76],
    [-27, 34, -9.885],
    [-24, 29, -9.885],
    [-22, 25, -9.195],
    [-17, 16, -9.195],
    [28, -35, 9.54],
    [24, -29, 8.621],
    [19, -20, 9.655],
    [18, -17, 8.621],
    [3, -8, -3.333],
    [-4, 4, -2.644],
    [-11, 15, -2.644],
    [-6, 6, -2.644],
    [-2, -2, -3.793],
    [12, -35, -10],
    [28, -33, 10.575],
    [24, -25, 11.034],
    [22, -20, 11.034],
    [27, -30, 11.034],
    [30, -35, 11.034],
    [27, -29, 11.379],
    [21, -18, 10.805],
    [-11, 0, -11.954],
    [12, -2, 12.184],
    [21, -16, 11.839],
    [27, -35, 8.046],
    [15, -35, -5.862],
    [26, -33, 7.586],
    [22, -26, 7.356],
    [26, -32, 7.586],
    [27, -35, 8.161],
    [13, -34, -8.161],
    [26, -34, 7.011],
    [19, -17, 7.011],
    [19, -20, 9.77],
    [-23, 35, -5.172],
    [-15, 35, 4.483],
    [-24, 35, -5.747],
    [-23, 32, -6.552],
    [-15, 19, -5.747],
    [-6, 0, -5.402],
    [-11, 7, -7.931],
    [15, -17, 5.632],
    [18, -23, 4.943],
    [21, -28, 4.943],
    [6, -3, 3.218],
    [-26, 23, -14.167],
    [24, -26, 10],
  ] as const
).map(([angle, wind, distanceUnits]) => ({ tankId: "carrot", power: "max" as const, angle, wind, distanceUnits }));

function averageRaw(existing: RawShot[], incoming: Omit<RawShot, "id">[]): RawShot[] {
  const next = existing.slice();
  for (const row of incoming) {
    const n1 = row.n && row.n > 0 ? row.n : 1;
    const at = next.findIndex((kept) => sameRawFact(kept, row));
    if (at < 0) {
      next.push({ ...row, n: n1, id: `raw-${row.tankId}-${row.power}-${row.angle}-${row.wind}` });
      continue;
    }
    const kept = next[at]!;
    const mirrored = kept.angle !== row.angle || kept.wind !== row.wind;
    const d = mirrored ? -row.distanceUnits : row.distanceUnits;
    const n0 = kept.n && kept.n > 0 ? kept.n : 1;
    next[at] = {
      ...kept,
      distanceUnits: (kept.distanceUnits * n0 + d * n1) / (n0 + n1),
      n: n0 + n1,
    };
  }
  return next.slice(-RAW_LIMIT);
}

function pinnedShared(): SharedPoints {
  const same = { a: MAX_FIT.a, b: MAX_FIT.b, c: MAX_FIT.c, fitted: false };
  return {
    full: { ...same, s: sFor10(10) },
    half: { ...same, s: sFor10(20) },
    third: { ...same, s: sFor10(30) },
    fourth: { ...same, s: sFor10(40) },
  };
}

function sharesMaxVelocity(tank: { id: string; name: string }): boolean {
  const key = tank.name.toLowerCase();
  return key === "carrot" || tank.id === "carrot";
}

function mergedIntoCarrot(id: string, name = ""): boolean {
  const key = name.toLowerCase();
  return id === "cross" || id === "secwind" || key === "cross" || key === "secwind";
}

function mergedIntoMissile(id: string, name = ""): boolean {
  const key = name.toLowerCase();
  return id === "ion" || key === "ion";
}
export const TANK_NAMES = [
  "Carrot",
  "Catapult",
  "Cannon",
  "Duke",
  "Mine",
  "Missile",
  "Multi",
  "Super",
  "Laser",
  "Poseidon",
] as const;

function defaultTanks(): Tank[] {
  return TANK_NAMES.map((name) => {
    const fitted = sharesMaxVelocity({ id: name.toLowerCase(), name });
    const coeff = fitted ? MAX_FIT : CROSS;
    return {
      id: name.toLowerCase(),
      name,
      a: coeff.a,
      b: coeff.b,
      c: coeff.c,
      fitted,
      s: 1,
    };
  });
}

function defaultShared(): SharedPoints {
  return pinnedShared();
}

export type AimData = {
  mmPerScreen: number | null;
  velocityScale: number;
  tanks: Tank[];
  shared: SharedPoints;
  history: Shot[];
  /** Every measured landing, uncombined. */
  pool: RawShot[];
  tankId: string;
  power: PowerId;
  wind: number;
  distanceMm: number;
  distances: number[];
  /** Set once Cross and Carrot Max have been set to the shared fitted velocity. */
  maxFit: string;
  /** Set once the shared powers have been pinned to the 10-unit angles. */
  powerPins: string;
  /** Set once the measured Cross Max pool has been stored. */
  rawSeed: string;
};

type AimActions = {
  setCalibration: (mm: number) => void;
  setShotScale: (s: number) => void;
  setTankId: (id: string) => void;
  setPower: (power: PowerId) => void;
  setWind: (wind: number) => void;
  setDistanceMm: (mm: number) => void;
  setDistanceAt: (index: number, mm: number) => void;
  addDistance: () => void;
  removeDistance: (index: number) => void;
  updateTank: (id: string, patch: Partial<Tank>) => void;
  addTank: (name: string) => void;
  deleteTank: (id: string) => void;
  updateShared: (power: Exclude<PowerId, "max">, patch: Partial<Coeff>) => void;
  logShot: (shot: Omit<Shot, "id" | "ts">) => void;
  updateShot: (id: string, patch: Partial<Pick<Shot, "angle" | "wind" | "distanceMm">>) => void;
  removeShot: (id: string) => void;
  clearHistory: () => void;
  addRaw: (rows: Omit<RawShot, "id">[]) => void;
  replaceRaw: (rows: Omit<RawShot, "id">[]) => void;
  clearRaw: () => void;
  replaceAll: (data: AimData) => void;
};

export type AimState = AimData & AimActions;

const SHOT_LIMIT = 100;
const RAW_LIMIT = 300;
const STORAGE_KEY = "crazy-tank-aim-v11";

export function defaultAimData(): AimData {
  return {
    mmPerScreen: null,
    velocityScale: 1,
    tanks: defaultTanks(),
    shared: defaultShared(),
    history: [],
    pool: stampPool(SEEDED_RAW),
    tankId: "carrot",
    power: "max",
    wind: 0,
    distanceMm: 100,
    distances: [100],
    maxFit: MAX_FIT_PIN,
    powerPins: POWER_PINS,
    rawSeed: RAW_SEED_PIN,
  };
}

function readDistances(raw: unknown, fallback: number): number[] {
  const out: number[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const n = Number(item);
      if (!Number.isFinite(n)) continue;
      out.push(Math.round(n));
      if (out.length === 4) break;
    }
  }
  if (out.length === 0) out.push(Math.round(fallback));
  return out;
}

function clampWind(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(-35, Math.min(35, Math.round(n)));
}

function asCoeff(value: unknown, fallback: Coeff, legacyS: number): Coeff {
  if (!value || typeof value !== "object") return { ...fallback, s: legacyS };
  const v = value as Partial<Coeff>;
  const a = Number(v.a);
  const b = Number(v.b);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { ...fallback, s: legacyS };
  const s = Number(v.s);
  const c = Number(v.c);
  return { a, b, c: Number.isFinite(c) ? c : fallback.c, fitted: Boolean(v.fitted), s: Number.isFinite(s) && s > 0 ? s : legacyS };
}

function stampPool(rows: Omit<RawShot, "id">[]): RawShot[] {
  return expandPool(rows.map((row, index) => ({ ...row, id: `pool-${index}` }))).slice(-RAW_LIMIT);
}

function expandPool(rows: RawShot[]): RawShot[] {
  const out: RawShot[] = [];
  for (const row of rows) {
    const copies = row.n && row.n > 0 ? Math.round(row.n) : 1;
    for (let copy = 0; copy < copies; copy++) {
      out.push({ ...row, n: 1, id: copies === 1 ? row.id : `${row.id}-${copy}` });
      if (out.length === RAW_LIMIT) return out;
    }
  }
  return out;
}

/** One landing per exact tank, power, angle, and wind. Repeats are averaged. */
export function toRec(rows: RawShot[]): RawShot[] {
  return averageRaw([], rows);
}

function readRaw(raw: unknown): RawShot[] {
  if (!Array.isArray(raw)) return [];
  const out: RawShot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<RawShot>;
    if (typeof row.tankId !== "string" || !POWER_IDS.includes(row.power as PowerId)) continue;
    const angle = Number(row.angle);
    const wind = Number(row.wind);
    const distanceUnits = Number(row.distanceUnits);
    const n = Number(row.n);
    if (![angle, wind, distanceUnits].every(Number.isFinite)) continue;
    out.push({
      id: typeof row.id === "string" && row.id ? row.id : `${out.length}`,
      tankId: row.tankId,
      power: row.power as PowerId,
      angle: Math.max(-89, Math.min(89, Math.round(angle))),
      wind: Math.max(-35, Math.min(35, Math.round(wind))),
      distanceUnits,
      n: Number.isFinite(n) && n > 0 ? Math.round(n) : 1,
    });
    if (out.length === RAW_LIMIT) break;
  }
  return expandPool(out);
}

/** Latest measured landing for this tank, power, angle, and wind. A mirrored row matches with the signs flipped. */
export function lookupRaw(
  rows: RawShot[],
  query: { tankId: string; power: PowerId; angle: number; wind: number },
): number | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!;
    if (row.power !== query.power) continue;
    if (query.power === "max" && row.tankId !== query.tankId) continue;
    if (row.angle === query.angle && row.wind === query.wind) return row.distanceUnits;
    if (row.angle === -query.angle && row.wind === -query.wind) return -row.distanceUnits;
  }
  return null;
}

function sameRawFact(row: RawShot, next: Omit<RawShot, "id">): boolean {
  if (row.power !== next.power) return false;
  if (row.power === "max" && row.tankId !== next.tankId) return false;
  return row.angle === next.angle && row.wind === next.wind;
}

export function sanitizeAim(raw: unknown, migrate = true): AimData {
  const base = defaultAimData();
  if (!raw || typeof raw !== "object") return base;
  const p = raw as Partial<AimData>;
  const tanksIn = Array.isArray(p.tanks) ? p.tanks : [];
  const scale = Number(p.velocityScale);
  const legacyS = Number.isFinite(scale) && scale > 0 ? scale : 1;

  const tanks: Tank[] = [];
  for (const item of tanksIn) {
    if (!item || typeof item !== "object") continue;
    const t = item as Partial<Tank>;
    const name = typeof t.name === "string" ? t.name.trim() : "";
    const id = typeof t.id === "string" && t.id.trim() ? t.id.trim() : name.toLowerCase();
    if (!name || !id) continue;
    const coeff = asCoeff(t, CROSS, legacyS);
    tanks.push({ id, name, ...coeff });
  }
  if (tanks.length === 0) tanks.push(...base.tanks);
  const withoutMerged = tanks.filter((tank) => !mergedIntoCarrot(tank.id, tank.name) && !mergedIntoMissile(tank.id, tank.name));
  if (!withoutMerged.some((tank) => tank.id === "carrot" || tank.name.toLowerCase() === "carrot")) {
    withoutMerged.unshift({ id: "carrot", name: "Carrot", ...MAX_FIT });
  }
  if (!withoutMerged.some((tank) => tank.id === "missile" || tank.name.toLowerCase() === "missile")) {
    const ion = tanks.find((tank) => mergedIntoMissile(tank.id, tank.name));
    withoutMerged.splice(5, 0, {
      id: "missile",
      name: "Missile",
      a: ion?.a ?? CROSS.a,
      b: ion?.b ?? CROSS.b,
      c: ion?.c ?? CROSS.c,
      fitted: ion?.fitted ?? false,
      s: ion?.s ?? 1,
    });
  }
  tanks.length = 0;
  tanks.push(...withoutMerged);
  if (migrate && p.maxFit !== MAX_FIT_PIN) {
    for (const tank of tanks) {
      if (!sharesMaxVelocity(tank)) continue;
      tank.a = MAX_FIT.a;
      tank.b = MAX_FIT.b;
      tank.c = MAX_FIT.c;
      tank.fitted = true;
    }
  }

  const sharedIn = (p.shared ?? {}) as Partial<SharedPoints>;
  const applyPins = migrate && p.powerPins !== POWER_PINS;
  const shared: SharedPoints = applyPins
    ? pinnedShared()
    : {
        full: asCoeff(sharedIn.full, base.shared.full, 1),
        half: asCoeff(sharedIn.half, base.shared.half, 1),
        third: asCoeff(sharedIn.third, base.shared.third, 1),
        fourth: asCoeff(sharedIn.fourth, base.shared.fourth, 1),
      };

  const history: Shot[] = [];
  const fileScreen = Number(p.mmPerScreen);
  const fallbackScreen = Number.isFinite(fileScreen) && fileScreen > 0 ? fileScreen : undefined;
  if (Array.isArray(p.history)) {
    for (const item of p.history) {
      if (!item || typeof item !== "object") continue;
      const s = item as Partial<Shot>;
      if (typeof s.id !== "string" || typeof s.tankId !== "string") continue;
      if (!POWER_IDS.includes(s.power as PowerId)) continue;
      const angle = Number(s.angle);
      const wind = Number(s.wind);
      const distanceMm = Number(s.distanceMm);
      const missMm = Number(s.missMm);
      const shotScreen = Number(s.mmPerScreen);
      if (![angle, wind, distanceMm].every(Number.isFinite)) continue;
      const screenWas = Number.isFinite(shotScreen) && shotScreen > 0 ? shotScreen : fallbackScreen;
      const moved = screenWas ? remapScreen(screenWas) : null;
      const fromIon = mergedIntoMissile(s.tankId, typeof s.tankName === "string" ? s.tankName : "");
      const fromCarrot = mergedIntoCarrot(s.tankId, typeof s.tankName === "string" ? s.tankName : "");
      history.push({
        id: s.id,
        tankId: fromCarrot ? "carrot" : fromIon ? "missile" : s.tankId,
        tankName: fromCarrot ? "Carrot" : fromIon ? "Missile" : typeof s.tankName === "string" ? s.tankName : s.tankId,
        power: s.power as PowerId,
        angle,
        wind,
        distanceMm,
        mmPerScreen: moved ?? screenWas,
        missMm: Number.isFinite(missMm) ? missMm : undefined,
        ts: Number.isFinite(Number(s.ts)) ? Number(s.ts) : Date.now(),
      });
    }
  }

  const picked =
    typeof p.tankId === "string" && mergedIntoCarrot(p.tankId)
      ? "carrot"
      : typeof p.tankId === "string" && mergedIntoMissile(p.tankId)
        ? "missile"
        : p.tankId;
  const tankId = tanks.some((t) => t.id === picked) ? (picked as string) : tanks[0]!.id;
  const power = POWER_IDS.includes(p.power as PowerId) ? (p.power as PowerId) : "max";
  const mm = Number(p.mmPerScreen);
  const distanceMm = Number(p.distanceMm);
  const distances = readDistances(p.distances, Number.isFinite(distanceMm) ? distanceMm : 100);
  const moved = Number.isFinite(mm) ? remapScreen(mm) : null;
  const screenMm = moved ?? mm;

  const legacy = p as Partial<AimData> & { raw?: unknown; pool?: unknown };
  const stored = legacy.pool ?? legacy.raw;
  let pool = readRaw(stored);
  if (migrate && p.rawSeed !== RAW_SEED_PIN) {
    const seeded = stampPool(SEEDED_RAW);
    const kept = pool.filter((row) => !((row.tankId === "cross" || row.tankId === "carrot") && row.power === "max"));
    pool = [...seeded, ...kept].slice(-RAW_LIMIT);
  }
  pool = pool.map((row) =>
    mergedIntoCarrot(row.tankId) ? { ...row, tankId: "carrot" } : mergedIntoMissile(row.tankId) ? { ...row, tankId: "missile" } : row,
  );

  return {
    mmPerScreen: Number.isFinite(screenMm) && screenMm > 0 ? screenMm : null,
    velocityScale: 1,
    tanks,
    shared,
    history: history.slice(0, SHOT_LIMIT),
    pool,
    tankId,
    power,
    wind: clampWind(Number(p.wind)),
    distanceMm: distances[0] ?? 100,
    distances,
    maxFit: MAX_FIT_PIN,
    powerPins: POWER_PINS,
    rawSeed: RAW_SEED_PIN,
  };
}

export function exportPool(data: AimData): string {
  const lines = ["tank,power,θ,w,d"];
  for (const row of data.pool) {
    lines.push(`${row.tankId},${row.power},${row.angle},${row.wind},${trimExport(row.distanceUnits)}`);
  }
  return lines.join("\n");
}

function trimExport(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

export function exportHistory(data: AimData) {
  return { kind: "history" as const, version: 11, history: data.history };
}

export function exportModel(data: AimData) {
  return {
    kind: "model" as const,
    version: 11,
    tanks: data.tanks,
    shared: data.shared,
    pool: data.pool,
    maxFit: data.maxFit,
    powerPins: data.powerPins,
  };
}

export function exportPayload(data: AimData) {
  return {
    version: 11,
    mmPerScreen: data.mmPerScreen,
    velocityScale: data.velocityScale,
    tanks: data.tanks,
    shared: data.shared,
    history: data.history,
    pool: data.pool,
    maxFit: data.maxFit,
    powerPins: data.powerPins,
    last: {
      tankId: data.tankId,
      power: data.power,
      wind: data.wind,
      distanceMm: data.distances[0] ?? data.distanceMm,
      distances: data.distances,
    },
  };
}

export function importPayload(raw: unknown): AimData {
  if (!raw || typeof raw !== "object") return sanitizeAim(raw);
  const p = raw as {
    last?: Partial<Pick<AimData, "tankId" | "power" | "wind" | "distanceMm" | "distances">>;
  } & Partial<AimData>;
  return sanitizeAim({ ...p, ...(p.last ?? {}) });
}

export const useAim = create<AimState>()(
  persist(
    (set, get) => ({
      ...defaultAimData(),
      setCalibration: (mm) => {
        if (!Number.isFinite(mm) || mm <= 0) return;
        set({ mmPerScreen: mm });
      },
      setShotScale: (s) => {
        if (!Number.isFinite(s) || s <= 0) return;
        const { power, tankId } = get();
        if (power === "max") {
          set({
            tanks: get().tanks.map((t) => (t.id === tankId ? { ...t, s } : t)),
          });
          return;
        }
        set({
          shared: { ...get().shared, [power]: { ...get().shared[power], s } },
        });
      },
      setTankId: (id) => set({ tankId: id }),
      setPower: (power) => set({ power }),
      setWind: (wind) => set({ wind: clampWind(wind) }),
      setDistanceMm: (mm) => {
        if (!Number.isFinite(mm)) return;
        const distances = get().distances.slice();
        if (distances.length === 0) distances.push(mm);
        else distances[0] = mm;
        set({ distances, distanceMm: distances[0]! });
      },
      setDistanceAt: (index, mm) => {
        if (!Number.isFinite(mm)) return;
        const distances = get().distances.slice();
        if (index < 0 || index >= distances.length) return;
        distances[index] = mm;
        set({ distances, distanceMm: distances[0]! });
      },
      addDistance: () => {
        const distances = get().distances;
        if (distances.length >= 4) return;
        const next = [...distances, distances[distances.length - 1] ?? 100];
        set({ distances: next, distanceMm: next[0]! });
      },
      removeDistance: (index) => {
        const distances = get().distances;
        if (distances.length <= 1) return;
        const next = distances.filter((_, i) => i !== index);
        set({ distances: next, distanceMm: next[0]! });
      },
      updateTank: (id, patch) =>
        set({
          tanks: get().tanks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }),
      addTank: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const id = `${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`;
        const tank: Tank = { id, name: trimmed, a: CROSS.a, b: CROSS.b, c: CROSS.c, fitted: false, s: 1 };
        set({ tanks: [...get().tanks, tank], tankId: id });
      },
      deleteTank: (id) => {
        const tanks = get().tanks.filter((t) => t.id !== id);
        if (tanks.length === 0) return;
        const tankId = get().tankId === id ? tanks[0]!.id : get().tankId;
        set({ tanks, tankId });
      },
      updateShared: (power, patch) =>
        set({
          shared: { ...get().shared, [power]: { ...get().shared[power], ...patch } },
        }),
      logShot: (shot) => {
        const next: Shot = { ...shot, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, ts: Date.now() };
        set({ history: [next, ...get().history].slice(0, SHOT_LIMIT) });
      },
      updateShot: (id, patch) => {
        set({
          history: get().history.map((shot) => {
            if (shot.id !== id) return shot;
            const angle = patch.angle ?? shot.angle;
            const wind = patch.wind ?? shot.wind;
            const distanceMm = patch.distanceMm ?? shot.distanceMm;
            return {
              ...shot,
              angle: Math.max(-89, Math.min(89, Math.round(angle))),
              wind: Math.max(-35, Math.min(35, Math.round(wind))),
              distanceMm: Math.round(distanceMm),
              missMm: undefined,
            };
          }),
        });
      },
      removeShot: (id) => set({ history: get().history.filter((s) => s.id !== id) }),
      clearHistory: () => set({ history: [] }),
      addRaw: (rows) => {
        if (rows.length === 0) return;
        set({ pool: [...get().pool, ...stampPool(rows)].slice(-RAW_LIMIT) });
      },
      replaceRaw: (rows) => set({ pool: stampPool(rows) }),
      clearRaw: () => set({ pool: [] }),
      replaceAll: (data) => set(sanitizeAim(data)),
    }),
    {
      name: STORAGE_KEY,
      skipHydration: true,
      merge: (persisted, current) => {
        const data = sanitizeAim(persisted);
        return { ...current, ...data };
      },
    },
  ),
);

export function activeShotScale(data: AimData): number {
  if (data.power === "max") {
    const tank = data.tanks.find((t) => t.id === data.tankId) ?? data.tanks[0]!;
    return tank.s > 0 ? tank.s : 1;
  }
  const s = data.shared[data.power].s;
  return s > 0 ? s : 1;
}

export function activeCoeff(data: AimData): Coeff & { label: string } {
  const s = activeShotScale(data);
  const scale = s * s;
  if (data.power === "max") {
    const tank = data.tanks.find((t) => t.id === data.tankId) ?? data.tanks[0]!;
    return {
      a: tank.a * scale,
      b: tank.b * scale,
      c: tank.c * scale,
      fitted: tank.fitted,
      s,
      label: `${tank.name} Max`,
    };
  }
  const shared = data.shared[data.power];
  return {
    a: shared.a * scale,
    b: shared.b * scale,
    c: shared.c * scale,
    fitted: shared.fitted,
    s,
    label: `${POWER_LABEL[data.power]} (shared)`,
  };
}
