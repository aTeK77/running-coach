'use client'
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

const pad2 = (n: number) => n.toString().padStart(2, "0");
const fmtMinSec = (s: number) => {
  if (!isFinite(s)) return "-:--";
  const m = Math.floor(s / 60);
  const ss = Math.round(s % 60);
  return `${m}:${pad2(ss)}`;
};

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
    return { mode: "rest", seconds, label: `Rest ${fmtMinSec(seconds)}` };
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
  return { ...b, label: b.label || `Rest ${fmtMinSec(b.seconds)}` };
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

// ===================== Geo + Pace tracking =====================
function useGeolocation(enabled: boolean) {
  const [supported, setSupported] = useState<boolean>(false);
  const [position, setPosition] = useState<GeolocationPosition | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSupported(!!navigator.geolocation);
    if (!enabled || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setPosition(pos);
        setError(null);
      },
      (err) => setError(err.message),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);

  return { supported, position, error };
}

// Distance accumulation from GPS
function haversineKm(a: GeolocationCoordinates, b: GeolocationCoordinates) {
  const R = 6371; // km
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return R * c;
}

// ===================== TTS =====================
function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.0;
    u.pitch = 1.0;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {}
}

export default function WorkoutExecutePage() {
  // Get workout data from URL params
  const [units, setUnits] = useState<Units>("km");
  const [paces, setPaces] = useState<UserPaces>({
    easy: 330, "5k": 220, "10k": 230, threshold: 240, marathon: 270, half: 255, custom: 260
  });

  // Get workout data from URL parameters
  const [name, setName] = useState<string>("");
  const [dsl, setDsl] = useState<string>("");

  // Read URL parameters on component mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const workoutName = urlParams.get('name');
      const workoutDsl = urlParams.get('dsl');
      const workoutUnits = urlParams.get('units') as Units;
      
      if (workoutName) setName(workoutName);
      if (workoutDsl) setDsl(workoutDsl);
      if (workoutUnits) setUnits(workoutUnits);
    }
  }, []);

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

  // Execution State
  const [running, setRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [gpsMode, setGpsMode] = useState(true);
  const [coveredKm, setCoveredKm] = useState(0);
  const [stepCoveredKm, setStepCoveredKm] = useState(0);
  const lastPosRef = useRef<GeolocationPosition | null>(null);

  const { supported: geoSupported, position, error: geoError } = useGeolocation(running && gpsMode);

  // When workout/steps change, reset index
  useEffect(() => {
    setStepIndex(0);
    setRemainingSec(null);
    setCoveredKm(0);
    setStepCoveredKm(0);
  }, [steps.length]);

  // Handle GPS accumulation
  useEffect(() => {
    if (!running || !gpsMode) return;
    if (!position) return;
    if (lastPosRef.current) {
      const km = haversineKm(lastPosRef.current.coords, position.coords);
      if (km > 0 && km < 0.2) {
        setCoveredKm((x) => x + km);
        setStepCoveredKm((x) => x + km);
      }
    }
    lastPosRef.current = position;
  }, [position, running, gpsMode]);

  // Timer loop for time-based countdown
  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!running) return;
    function startTimer(duration: number) {
      const start = Date.now();
      setRemainingSec(duration);
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - start) / 1000);
        const remain = Math.max(0, Math.round(duration - elapsed));
        setRemainingSec(remain);
        if (elapsed >= duration) {
          window.clearInterval(timerRef.current!);
          timerRef.current = null;
          advanceStep();
        }
      }, 250);
    }

    const current = steps[stepIndex];
    if (!current) return;

    speak(`Next: ${current.text}`);

    if (current.mode === "time" || !gpsMode || !current.targetDistanceKm) {
      const dur = current.durationSec || 0;
      startTimer(dur);
    } else {
      setRemainingSec(null);
    }

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [running, stepIndex, steps, gpsMode]);

  // Finish distance step when enough distance covered
  useEffect(() => {
    if (!running) return;
    const current = steps[stepIndex];
    if (!current) return;
    if (gpsMode && current.mode === "distance" && current.targetDistanceKm != null) {
      if (stepCoveredKm >= current.targetDistanceKm) {
        advanceStep();
      }
    }
  }, [stepCoveredKm, running, gpsMode, stepIndex, steps]);

  const advanceStep = useCallback(() => {
    setStepIndex((idx) => {
      const next = idx + 1;
      if (next >= steps.length) {
        speak("Workout complete");
        setRunning(false);
        return idx;
      }
      setStepCoveredKm(0);
      return next;
    });
  }, [steps.length]);

  const startWorkout = useCallback(() => {
    if (steps.length === 0) return;
    setCoveredKm(0);
    setStepCoveredKm(0);
    lastPosRef.current = null;
    setStepIndex(0);
    setRunning(true);
  }, [steps.length]);

  const stopWorkout = useCallback(() => {
    setRunning(false);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const current = steps[stepIndex];
  const totalSteps = steps.length;

  // Pace display helpers
  const displayDistance = (km: number) => (units === "km" ? `${round2(km)} km` : `${round2(kmToMi(km))} mi`);
  const currentTargetPace = current?.targetPace ? paces[current.targetPace] : undefined;
  const displayPace = (secPerKm?: number) => {
    if (!secPerKm) return "-:--/km";
    const perKm = fmtMinSec(secPerKm);
    return units === "km" ? `${perKm}/km` : `${fmtMinSec(secPerKm / 0.621371)}/mi`;
  };

  // Show loading state while reading URL params
  if (!name || !dsl) {
    return (
      <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/workout" className="text-blue-600 hover:text-blue-800">← Back to Workout</Link>
          <h1 className="text-2xl md:text-3xl font-bold">🏃‍♂️ Workout Execution</h1>
        </div>
        <div className="rounded-2xl p-6 border bg-blue-50">
          <h2 className="text-xl font-semibold text-blue-800 mb-2">Loading Workout...</h2>
          <p className="text-blue-700">Please wait while we load your workout data.</p>
        </div>
      </div>
    );
  }

  if (parseError) {
    return (
      <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-4">
          <Link href="/workout" className="text-blue-600 hover:text-blue-800">← Back to Workout</Link>
          <h1 className="text-2xl md:text-3xl font-bold">🏃‍♂️ Workout Execution</h1>
        </div>
        <div className="rounded-2xl p-6 border bg-red-50">
          <h2 className="text-xl font-semibold text-red-800 mb-2">Workout Parse Error</h2>
          <p className="text-red-700">{parseError}</p>
          <Link href="/workout" className="inline-block mt-4 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700">
            Fix Workout
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/workout" className="text-blue-600 hover:text-blue-800">← Back to Workout</Link>
        <h1 className="text-2xl md:text-3xl font-bold">🏃‍♂️ Workout Execution</h1>
      </div>

      {/* Workout Info */}
      <section className="rounded-2xl p-6 border bg-blue-50">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-semibold mb-3">{name}</h2>
            <div className="flex items-center gap-4 text-sm text-gray-600">
              <span>Total Steps: {totalSteps}</span>
              <span>GPS Mode: {gpsMode ? "On" : "Off"}</span>
              {!geoSupported && <span className="text-amber-600">GPS not supported</span>}
              {geoError && <span className="text-red-600">{geoError}</span>}
            </div>
          </div>
          <Link 
            href={`/workout/execute?name=${encodeURIComponent(name)}&dsl=${encodeURIComponent(dsl)}&units=${units}`}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700 transition-colors"
          >
            🔄 Refresh
          </Link>
        </div>
      </section>

      {/* Controls */}
      <section className="rounded-2xl p-6 border">
        <h2 className="text-xl font-semibold mb-4">Workout Controls</h2>
        <div className="flex flex-wrap items-center gap-4">
          {!running ? (
            <button 
              onClick={startWorkout} 
              className="px-6 py-3 rounded-xl bg-emerald-600 text-white shadow hover:bg-emerald-700 transition-colors"
              disabled={steps.length === 0}
            >
              Start Workout
            </button>
          ) : (
            <button 
              onClick={stopWorkout} 
              className="px-6 py-3 rounded-xl bg-red-600 text-white shadow hover:bg-red-700 transition-colors"
            >
              Stop Workout
            </button>
          )}
          <button
            onClick={() => setStepIndex((i) => clamp(i - 1, 0, totalSteps - 1))}
            className="px-4 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 transition-colors"
            disabled={totalSteps === 0}
          >
            ◀ Previous Step
          </button>
          <button
            onClick={() => setStepIndex((i) => clamp(i + 1, 0, totalSteps - 1))}
            className="px-4 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 transition-colors"
            disabled={totalSteps === 0}
          >
            Next Step ▶
          </button>
          <div className="text-sm text-gray-700">
            Step {Math.min(stepIndex + 1, totalSteps)} / {totalSteps}
          </div>
        </div>
      </section>

      {/* Live panel */}
      <section className="rounded-2xl p-6 border">
        <h2 className="text-xl font-semibold mb-4">Live Workout</h2>
        {current ? (
          <div className="grid md:grid-cols-3 gap-6 items-start">
            <div className="col-span-2 space-y-4">
              <div className="text-xl font-medium">{current.text}</div>
              <div className="text-6xl tabular-nums font-bold">
                {current.mode === "time" || !gpsMode || !current.targetDistanceKm ? (
                  <>{fmtMinSec(remainingSec ?? 0)}</>
                ) : (
                  <>{displayDistance(Math.max(0, (current.targetDistanceKm || 0) - stepCoveredKm))} left</>
                )}
              </div>
              <div className="text-lg text-gray-600">Target pace: {displayPace(currentTargetPace)}</div>
            </div>

            <div className="border rounded-xl p-4 space-y-3">
              <div className="text-sm text-gray-500">Workout distance</div>
              <div className="text-3xl tabular-nums font-bold">{displayDistance(coveredKm)}</div>
              <div className="text-sm text-gray-500">This step</div>
              <div className="text-xl tabular-nums">{displayDistance(stepCoveredKm)}</div>
              {!gpsMode && current?.mode === "distance" && (
                <div className="text-xs text-amber-700">GPS off: using time estimate instead of distance</div>
              )}
            </div>
          </div>
        ) : (
          <div className="text-center text-gray-500 py-8">No workout steps available.</div>
        )}
      </section>

      {/* Step List */}
      <section className="rounded-2xl p-6 border">
        <h2 className="text-xl font-semibold mb-4">Workout Steps</h2>
        <ol className="list-decimal pl-6 space-y-2">
          {steps.map((s, idx) => (
            <li key={s.idx} className={`flex justify-between gap-4 p-2 rounded ${idx === stepIndex ? 'bg-blue-100 border-l-4 border-blue-500' : ''}`}>
              <span className="font-medium">{s.text}</span>
              <span className="text-gray-600 text-sm">
                {s.mode === "distance" && s.targetDistanceKm != null ? (
                  <>
                    Target: {displayDistance(s.targetDistanceKm)}
                    {s.durationSec ? ` • ~${fmtMinSec(s.durationSec)}` : ""}
                  </>
                ) : s.mode === "time" ? (
                  <>Target: {fmtMinSec(s.durationSec || 0)}{s.targetDistanceKm ? ` • ~${displayDistance(s.targetDistanceKm)}` : ""}</>
                ) : (
                  <>Rest: {fmtMinSec(s.durationSec || 0)}</>
                )}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
