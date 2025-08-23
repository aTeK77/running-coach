// ===================== Types =====================
export type PaceLabel = "easy" | "marathon" | "half" | "10k" | "5k" | "threshold" | "jogging" | (string & {});

export type Units = "km" | "mi";

export type UserPaces = Record<PaceLabel, number>; // seconds per km internally

export type IntervalMode = "distance" | "time" | "rest";

export interface BaseInterval {
  label?: string;
  targetPace?: PaceLabel;
}

export interface DistanceInterval extends BaseInterval {
  mode: "distance";
  distanceKm: number; // internal storage in km
}

export interface TimeInterval extends BaseInterval {
  mode: "time";
  seconds: number;
}

export interface RestInterval extends BaseInterval {
  mode: "rest";
  seconds: number; // rest is time-based for execution simplicity
}

export type Interval = DistanceInterval | TimeInterval | RestInterval;

export interface Repeat {
  times: number;
  blocks: Array<Interval | Repeat>;
}

export interface Workout {
  name: string;
  blocks: Array<Interval | Repeat>;
}

// ===================== Utilities =====================
export const kmToMi = (km: number) => km * 0.621371;
export const miToKm = (mi: number) => mi / 0.621371;

export function timeForDistance(distanceKm: number, paceSecPerKm: number): number {
  return distanceKm * paceSecPerKm;
}

export function distanceForTime(seconds: number, paceSecPerKm: number): number {
  return seconds / paceSecPerKm;
}

// Compute expected other-side values for display/execution
export function resolveInterval(interval: Interval, paces: UserPaces): Interval & { expectedSeconds?: number; expectedDistanceKm?: number } {
  if (interval.mode === "rest") return interval;
  const pace = interval.targetPace ? paces[interval.targetPace] : undefined;
  if (!pace) return interval;

  if (interval.mode === "distance") {
    const seconds = timeForDistance(interval.distanceKm, pace);
    return { ...interval, expectedSeconds: seconds };
  } else {
    const expectedDistanceKm = distanceForTime(interval.seconds, pace);
    return { ...interval, expectedDistanceKm };
  }
}

// ===================== DSL Parser =====================
class Tok {
  constructor(public type: string, public text: string) { }
}

function tokenize(input: string): Tok[] {
  const tokens: Tok[] = [];
  const re = /(@)|x|\(|\)|,|km|min|mi|m|sec|s|5k|10k|easy|rest|threshold|half|marathon|jogging|(\d+\.?\d*)|\w[\w-]*|\s+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    const t = m[0];
    if (/^\s+$/.test(t)) continue;
    let type = "word";
    if (/^(5k|10k|easy|rest|threshold|half|marathon|jogging)$/i.test(t)) type = "pace";
    else if (/^\d/.test(t)) type = "num";
    else if (t === "@") type = "at";
    else if (t.toLowerCase() === "x") type = "x";
    else if (t === "(") type = "lp";
    else if (t === ")") type = "rp";
    else if (t === ",") type = "comma";
    else if (/^(km|mi|min|m|sec|s)$/i.test(t)) type = "unit";
    else if (/^rest$/i.test(t)) type = "rest";
    tokens.push(new Tok(type, t));
  }
  return tokens;
}

export function parseDSL(dsl: string, units: Units): Array<Interval | Repeat> {
  const toks = tokenize(dsl);
  let i = 0;
  const peek = () => toks[i];
  const eat = (type?: string) => {
    const t = toks[i++];
    if (!t) throw new Error("Unexpected end of input");
    if (type && t.type !== type) throw new Error(`Expected ${type} but got ${t.text}`);
    return t;
  };

  function parseNumber(): number {
    const t = eat("num");
    return parseFloat(t.text);
  }

  function parseUnit(): string | null {
    const t = peek();
    if (t && t.type === "unit") {
      i++;
      return t.text.toLowerCase();
    }
    return null;
  }

  function parseMode(): string | undefined {
    const t = peek();
    if (t && t.type === "at") {
      eat("at");
      const p = eat();
      return p.text.toLowerCase();
    }
    return undefined;
  }

  function parseRest(): RestInterval {
    // Variants: "90s rest" | "rest 90s" | "rest" (defaults 60s)
    let seconds = 60;
    if (peek()?.type === "rest") {
      eat("rest");
      if (peek()?.type === "num") {
        const n = parseNumber();
        const u = parseUnit();
        seconds = unitTimeToSec(n, u);
      }
    } else {
      const n = parseNumber();
      const u = parseUnit();
      if (!/^(s|sec|min|m)$/i.test(u || "")) throw new Error("Rest unit must be s/sec/min/m");
      // optional 'rest' word next
      if (peek()?.type === "rest") eat("rest");
      seconds = unitTimeToSec(n, u);
    }
    return { mode: "rest", seconds, label: `Rest ${seconds}s` };
  }

  function unitTimeToSec(n: number, u: string | null): number {
    const unit = (u || "s").toLowerCase();
    if (unit === "min" || unit === "m") return Math.round(n * 60);
    return Math.round(n);
  }

  function parseSegment(): Interval {
    // Try rest first
    if (peek()?.type === "rest") {
      try {
        const r = parseRest();
        return r;
      } catch {
        // fallthrough
      }
    }

    // Distance or time
    if (peek()?.type === "num") {
      const n = parseNumber();
      const u = parseUnit();
      const mode = parseMode();
      if (!u) throw new Error("Expected a unit after number");
      const unit = u.toLowerCase();
      if (unit === "km" || unit === "mi") {
        const distKm = unit === "km" ? n : miToKm(n);
        return { mode: "distance", distanceKm: distKm, targetPace: (mode as PaceLabel) || undefined, label: `${n} ${unit}${mode ? ` @ ${mode}` : ""}` };
      }
      if (/(min|m|sec|s)/.test(unit)) {
        const seconds = unitTimeToSec(n, unit);
        return { mode: "time", seconds, targetPace: (mode as PaceLabel) || undefined, label: `${n} ${unit}${mode ? ` @ ${mode}` : ""}` };
      }
      throw new Error("Unknown unit: " + unit);
    }

    throw new Error("Could not parse segment near: " + (peek()?.text || "<end>"));
  }

  function peekAheadType(k: number): string | undefined {
    return toks[i + k]?.type;
  }

  function parseItem(): Interval | Repeat {
    // Repeat form: INT 'x' '(' Expr ')'
    const t = peek();
    if (t?.type === "num" && peekAheadType(1) === "x") {
      const times = parseNumber();
      eat("x");
      eat("lp");
      const inside = parseExpr();
      eat("rp");
      return { times, blocks: inside };
    }
    return parseSegment();
  }

  function parseExpr(): Array<Interval | Repeat> {
    const items: Array<Interval | Repeat> = [];
    items.push(parseItem());
    while (peek() && peek()!.type === "comma") {
      eat("comma");
      items.push(parseItem());
    }
    return items;
  }

  const result = parseExpr();
  if (i < toks.length) throw new Error("Unexpected token: " + toks[i].text);
  // Post-process: normalize units preference for labels
  return result.map((b) => normalizeLabels(b, units));
}

function normalizeLabels(b: Interval | Repeat, units: Units): Interval | Repeat {
  if ("times" in b) return { times: b.times, blocks: b.blocks.map((x) => normalizeLabels(x, units)) };
  if (b.mode === "distance") {
    const dist = units === "km" ? b.distanceKm : kmToMi(b.distanceKm);
    const unit = units;
    const pace = b.targetPace ? ` @ ${b.targetPace}` : "";
    return { ...b, label: `${round2(dist)} ${unit}${pace}` };
  }
  if (b.mode === "time") {
    const unit = b.seconds % 60 === 0 ? `${b.seconds / 60} min` : `${b.seconds}s`;
    const pace = b.targetPace ? ` @ ${b.targetPace}` : "";
    return { ...b, label: `${unit}${pace}` };
  }
  // rest
  return { ...b, label: b.label || `Rest ${b.seconds}s` };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// Flatten workout to simple step list with expectedSeconds for distance (if target pace known)
export interface ResolvedStep {
  idx: number;
  text: string;
  mode: IntervalMode;
  durationSec?: number; // used when time-based or distance mapped to time
  targetDistanceKm?: number; // used when distance-based
  targetPace?: PaceLabel;
}

export function flattenWorkout(workout: Workout, paces: UserPaces): ResolvedStep[] {
  const out: ResolvedStep[] = [];
  let idx = 0;
  function walk(blocks: Array<Interval | Repeat>) {
    for (const b of blocks) {
      if ("times" in b) {
        for (let t = 0; t < b.times; t++) walk(b.blocks);
      } else {
        const r = resolveInterval(b, paces);
        if (r.mode === "rest") {
          out.push({ idx: idx++, text: r.label || "Rest", mode: "rest", durationSec: r.seconds });
        } else if (r.mode === "time") {
          out.push({ idx: idx++, text: r.label || `Time @ ${r.targetPace}`, mode: "time", durationSec: r.seconds, targetDistanceKm: r.expectedDistanceKm, targetPace: r.targetPace });
        } else {
          out.push({ idx: idx++, text: r.label || `Distance @ ${r.targetPace}`, mode: "distance", durationSec: r.expectedSeconds, targetDistanceKm: r.distanceKm, targetPace: r.targetPace });
        }
      }
    }
  }
  walk(workout.blocks);
  return out;
}

// ===================== Workout Metrics Calculator =====================
// Default paces for calculations
export const defaultPaces: Record<PaceLabel, number> = {
  easy: 330, // 5:30/km
  "5k": 220, // 3:40/km
  "10k": 230,
  threshold: 240,
  marathon: 270,
  half: 255,
  jogging: 260,
};

// Calculate workout metrics for display in workout cards
export function calculateWorkoutMetrics(dsl: string) {
  try {
    // Use the working parser
    const blocks = parseDSL(dsl, "km"); // Default to km for parsing
    const workout: Workout = { name: "", blocks };
    const steps = flattenWorkout(workout, defaultPaces);
    
    let totalTime = 0;
    let totalDistance = 0;
    
    // Calculate time and distance from the flattened steps
    steps.forEach(step => {
      if (step.durationSec) {
        totalTime += step.durationSec;
      }
      if (step.targetDistanceKm) {
        totalDistance += step.targetDistanceKm;
      }
    });
    
    return {
      steps: steps.length,
      time: totalTime,
      distance: totalDistance
    };
  } catch (error) {
    return { steps: 0, time: 0, distance: 0 };
  }
}

// Format time and distance for display
export function formatTime(seconds: number): string {
  if (seconds === 0) return '0:00';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

export function formatDistance(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)}m`;
  }
  return `${km.toFixed(1)}km`;
}
