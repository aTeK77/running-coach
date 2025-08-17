'use client'
import React, { useMemo, useState } from "react";
import Link from "next/link";

// ===================== Types =====================
type PaceLabel = "easy" | "marathon" | "half" | "10k" | "5k" | "threshold" | "custom" | (string & {});

type Units = "km" | "mi";

type UserPaces = Record<PaceLabel, number>; // seconds per km internally

type IntervalMode = "distance" | "time" | "rest";

interface BaseInterval {
  label?: string;
  targetPace?: PaceLabel;
}

interface DistanceInterval extends BaseInterval {
  mode: "distance";
  distanceKm: number; // internal storage in km
}

interface TimeInterval extends BaseInterval {
  mode: "time";
  seconds: number;
}

interface RestInterval extends BaseInterval {
  mode: "rest";
  seconds: number; // rest is time-based for execution simplicity
}

type Interval = DistanceInterval | TimeInterval | RestInterval;

interface Repeat {
  times: number;
  blocks: Array<Interval | Repeat>;
}

interface Workout {
  name: string;
  blocks: Array<Interval | Repeat>;
}

// ===================== Utilities =====================
const kmToMi = (km: number) => km * 0.621371;
const miToKm = (mi: number) => mi / 0.621371;

function timeForDistance(distanceKm: number, paceSecPerKm: number): number {
  return distanceKm * paceSecPerKm;
}

function distanceForTime(seconds: number, paceSecPerKm: number): number {
  return seconds / paceSecPerKm;
}

// Compute expected other-side values for display/execution
function resolveInterval(interval: Interval, paces: UserPaces): Interval & { expectedSeconds?: number; expectedDistanceKm?: number } {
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
  constructor(public type: string, public text: string) {}
}

function tokenize(input: string): Tok[] {
  const tokens: Tok[] = [];
  const re = /(@)|x|\(|\)|,|km|min|mi|m|sec|s|5k|10k|easy|rest|threshold|half|marathon|custom|(\d+\.?\d*)|\w[\w-]*|\s+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    const t = m[0];
    if (/^\s+$/.test(t)) continue;
    let type = "word";
    if (/^(5k|10k|easy|rest|threshold|half|marathon|custom)$/i.test(t)) type = "pace";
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

function parseDSL(dsl: string, units: Units): Array<Interval | Repeat> {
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
    if (peek()?.type === "rest" ) {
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
interface ResolvedStep {
  idx: number;
  text: string;
  mode: IntervalMode;
  durationSec?: number; // used when time-based or distance mapped to time
  targetDistanceKm?: number; // used when distance-based
  targetPace?: PaceLabel;
}

function flattenWorkout(workout: Workout, paces: UserPaces): ResolvedStep[] {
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

export default function WorkoutPage() {
  // Settings (these would ideally be shared with the settings page)
  const [units, setUnits] = useState<Units>("km");
  const [paces, setPaces] = useState<UserPaces>({
    easy: 330, // 5:30/km
    "5k": 220, // 3:40/km
    "10k": 230,
    threshold: 240,
    marathon: 270,
    half: 255,
    custom: 260,
  });

  // Workout DSL
  const [name, setName] = useState("Mixed 5K Pace Session");
  const [dsl, setDsl] = useState(
    "10 min @ easy, 2 km @ 5k, 6 min @ 5k, 4 x (1 km @ 10k, 90s rest), 8 min @ easy"
  );

  const [parseError, setParseError] = useState<string | null>(null);
  const blocks = useMemo(() => {
    try {
      const b = parseDSL(dsl, units);
      setParseError(null);
      return b;
    } catch (e: any) {
      setParseError(e?.message || String(e));
      return [] as Array<Interval | Repeat>;
    }
  }, [dsl, units]);

  const workout: Workout = useMemo(() => ({ name, blocks }), [name, blocks]);
  const steps = useMemo(() => flattenWorkout(workout, paces), [workout, paces]);

  // Pace display helpers
  const displayDistance = (km: number) => (units === "km" ? `${round2(km)} km` : `${round2(kmToMi(km))} mi`);

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/" className="text-blue-600 hover:text-blue-800">← Back to Home</Link>
        <h1 className="text-2xl md:text-3xl font-bold">🏃‍♂️ Workout</h1>
      </div>

      {/* Workout editor */}
      <section className="rounded-2xl p-6 border">
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Create Workout</h2>
          <div>
            <label className="block text-sm font-medium mb-1">Workout Name:</label>
            <input 
              value={name} 
              onChange={(e) => setName(e.target.value)} 
              className="w-full border rounded px-3 py-2" 
              placeholder="Enter workout name"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Workout DSL:</label>
            <textarea
              className="w-full h-32 border rounded px-3 py-2 font-mono"
              value={dsl}
              onChange={(e) => setDsl(e.target.value)}
              placeholder="e.g. 10 min @ easy, 2 km @ 5k, 6 min @ 5k, 4 x (1 km @ 10k, 90s rest), 8 min @ easy"
            />
          </div>
          {parseError ? (
            <div className="text-red-600 text-sm">Parse error: {parseError}</div>
          ) : (
            <div className="text-sm text-green-700">✓ Parsed {steps.length} steps</div>
          )}
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" defaultChecked className="disabled:opacity-50" disabled />
              <span>Use GPS for distance steps</span>
            </label>
          </div>
        </div>
      </section>

      {/* Preview */}
      <section className="rounded-2xl p-6 border">
        <h2 className="text-xl font-semibold mb-4">Workout Preview</h2>
        <ol className="list-decimal pl-6 space-y-2">
          {steps.map((s) => (
            <li key={s.idx} className="flex justify-between gap-4">
              <span className="font-medium">{s.text}</span>
              <span className="text-gray-600 text-sm">
                {s.mode === "distance" && s.targetDistanceKm != null ? (
                  <>
                    Target: {displayDistance(s.targetDistanceKm)}
                    {s.durationSec ? ` • ~${Math.floor(s.durationSec / 60)}:${(s.durationSec % 60).toString().padStart(2, "0")}` : ""}
                  </>
                ) : s.mode === "time" ? (
                  <>Target: {Math.floor((s.durationSec || 0) / 60)}:${((s.durationSec || 0) % 60).toString().padStart(2, "0")}{s.targetDistanceKm ? ` • ~${displayDistance(s.targetDistanceKm)}` : ""}</>
                ) : (
                  <>Rest: {Math.floor((s.durationSec || 0) / 60)}:${((s.durationSec || 0) % 60).toString().padStart(2, "0")}</>
                )}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Start Workout */}
      <section className="rounded-2xl p-6 border bg-gradient-to-r from-green-50 to-emerald-50">
        <h2 className="text-xl font-semibold mb-4">Ready to Start?</h2>
        <div className="text-center space-y-4">
          <p className="text-gray-700">
            Your workout is ready! Click the button below to start executing your workout with GPS tracking and real-time feedback.
          </p>
          <Link 
            href={`/workout/execute?name=${encodeURIComponent(name)}&dsl=${encodeURIComponent(dsl)}&units=${units}`}
            className="inline-block px-8 py-4 rounded-xl bg-emerald-600 text-white text-lg font-semibold shadow-lg hover:bg-emerald-700 transition-all transform hover:scale-105"
          >
            🏃‍♂️ Start Workout
          </Link>
          <p className="text-sm text-gray-600">
            You'll be taken to the workout execution page where you can track your progress in real-time.
          </p>
        </div>
      </section>

      <footer className="text-xs text-gray-500 text-center">
        <p className="mb-2">Examples you can paste in DSL:</p>
        <ul className="list-disc pl-6 space-y-1">
          <li>"2 km @ 5k, 4 min @ 5k, 2 x (1 km @ 10k, 90s rest), 5 min @ easy"</li>
          <li>"1 mi @ threshold, 3 x (2 min @ 5k, 1 min rest), 10 min @ easy"</li>
          <li>"rest 60s, 800m @ 5k" (tip: use km or mi; 800m = 0.8 km)</li>
        </ul>
      </footer>
    </div>
  );
} 