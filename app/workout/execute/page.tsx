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
  const [paces] = useState<UserPaces>({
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
    } catch (err: unknown) {
      setParseError(err instanceof Error ? err.message : String(err));
      return [] as Array<Interval | Repeat>;
    }
  }, [dsl, units]);

  const workout: Workout = useMemo(() => ({ name, blocks }), [name, blocks]);
  const steps = useMemo(() => flattenWorkout(workout, paces), [workout, paces]);

  // Execution State
  const [running, setRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [gpsMode] = useState(true);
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
  }, [running, stepIndex, steps, gpsMode, advanceStep]);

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
  }, [stepCoveredKm, running, gpsMode, stepIndex, steps, advanceStep]);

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
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white/80 backdrop-blur-md shadow-sm">
          <div className="max-w-4xl mx-auto px-4 py-4">
            <div className="flex items-center gap-3">
              <Link 
                href="/workout" 
                className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-100 hover:bg-blue-200 transition-colors"
              >
                <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </Link>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 flex items-center justify-center">
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h1 className="text-xl font-bold text-gray-900">Workout Execution</h1>
              </div>
            </div>
          </div>
        </div>

                 <div className="max-w-4xl mx-auto px-4 pb-8 space-y-6">
           <div className="bg-white rounded-3xl p-6 shadow-lg shadow-blue-100/50">
             <div className="flex items-center gap-3 mb-4">
               <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                 <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                 </svg>
               </div>
               <h2 className="text-xl font-semibold text-blue-800">Loading Workout...</h2>
             </div>
             <p className="text-blue-700">Please wait while we load your workout data.</p>
           </div>
         </div>
      </div>
    );
  }

  if (parseError) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white/80 backdrop-blur-md shadow-sm">
          <div className="max-w-4xl mx-auto px-4 py-4">
            <div className="flex items-center gap-3">
              <Link 
                href="/workout" 
                className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-100 hover:bg-blue-200 transition-colors"
              >
                <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </Link>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 flex items-center justify-center">
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h1 className="text-xl font-bold text-gray-900">Workout Execution</h1>
              </div>
            </div>
          </div>
        </div>

                 <div className="max-w-4xl mx-auto px-4 pb-8 space-y-6">
           <div className="bg-white rounded-3xl p-6 shadow-lg shadow-red-100/50">
             <div className="flex items-center gap-3 mb-4">
               <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                 <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                 </svg>
               </div>
               <h2 className="text-xl font-semibold text-red-800">Workout Parse Error</h2>
             </div>
             <p className="text-red-700 mb-4">{parseError}</p>
             <Link href="/workout" className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-2xl hover:bg-red-700 transition-all shadow-lg hover:shadow-xl">
               <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
               </svg>
               Fix Workout
             </Link>
           </div>
         </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white/80 backdrop-blur-md shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link 
                href="/workout" 
                className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-100 hover:bg-blue-200 transition-colors"
              >
                <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </Link>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 flex items-center justify-center">
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h1 className="text-xl font-bold text-gray-900">Workout Execution</h1>
              </div>
            </div>
            <Link href="/settings" className="flex items-center justify-center w-10 h-10 rounded-full bg-gray-100 hover:bg-gray-200 transition-colors">
              <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 pb-8 space-y-6">
                 {/* Workout Info */}
         <section className="bg-white rounded-3xl p-6 shadow-lg shadow-blue-100/50">
           <div className="flex items-start justify-between">
             <div className="space-y-3">
               <div className="flex items-center gap-3">
                 <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                   <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                   </svg>
                 </div>
                 <h2 className="text-xl font-semibold text-gray-900">{name}</h2>
               </div>
               <div className="flex flex-wrap items-center gap-4 text-sm">
                 <div className="flex items-center gap-2 text-gray-600">
                   <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                   </svg>
                   <span>Total Steps: {totalSteps}</span>
                 </div>
                 <div className="flex items-center gap-2 text-gray-600">
                   <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-1.447-.894L15 4m0 13V4m0 0L9 7" />
                   </svg>
                   <span>GPS Mode: {gpsMode ? "On" : "Off"}</span>
                 </div>
                 {!geoSupported && (
                   <div className="flex items-center gap-2 text-amber-600">
                     <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
                     </svg>
                     <span>GPS not supported</span>
                   </div>
                 )}
                 {geoError && (
                   <div className="flex items-center gap-2 text-red-600">
                     <svg className="w-4 h-4 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                     </svg>
                     <span>{geoError}</span>
                   </div>
                 )}
               </div>
             </div>
             <Link 
               href={`/workout/execute?name=${encodeURIComponent(name)}&dsl=${encodeURIComponent(dsl)}&units=${units}`}
               className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-blue-600 text-white text-sm hover:bg-blue-700 transition-all shadow-lg hover:shadow-xl"
             >
               <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
               </svg>
               Refresh
             </Link>
           </div>
         </section>

                 {/* Controls */}
         <section className="bg-white rounded-3xl p-6 shadow-lg shadow-purple-100/50">
           <div className="flex items-center gap-3 mb-5">
             <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center">
               <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
               </svg>
             </div>
             <h2 className="text-xl font-semibold text-gray-900">Workout Controls</h2>
           </div>
           
           <div className="flex flex-wrap items-center gap-4">
             {!running ? (
               <button 
                 onClick={startWorkout} 
                 className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 hover:shadow-xl transition-all transform hover:scale-105"
                 disabled={steps.length === 0}
               >
                 <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h1m4 0h1m-6 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                 </svg>
                 Start Workout
               </button>
             ) : (
               <button 
                 onClick={stopWorkout} 
                 className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-red-600 text-white shadow-lg hover:bg-red-700 hover:shadow-xl transition-all transform hover:scale-105"
               >
                 <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                 </svg>
                 Stop Workout
               </button>
             )}
             <button
               onClick={() => setStepIndex((i) => clamp(i - 1, 0, totalSteps - 1))}
               className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-gray-100 hover:bg-gray-200 transition-all shadow-sm hover:shadow-md"
               disabled={totalSteps === 0}
             >
               <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
               </svg>
               Previous Step
             </button>
             <button
               onClick={() => setStepIndex((i) => clamp(i + 1, 0, totalSteps - 1))}
               className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-gray-100 hover:bg-gray-200 transition-all shadow-sm hover:shadow-md"
               disabled={totalSteps === 0}
             >
               <span>Next Step</span>
               <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
               </svg>
             </button>
             <div className="flex items-center gap-2 px-4 py-3 bg-blue-50 rounded-2xl text-blue-700 font-medium">
               <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
               </svg>
               Step {Math.min(stepIndex + 1, totalSteps)} / {totalSteps}
             </div>
           </div>
         </section>

                 {/* Live panel */}
         <section className="bg-gradient-to-r from-emerald-500 to-teal-600 rounded-3xl p-8 shadow-xl shadow-emerald-200/50">
           <div className="flex items-center gap-3 mb-6">
             <div className="w-12 h-12 rounded-full bg-white/20 flex items-center justify-center">
               <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
               </svg>
             </div>
             <h2 className="text-2xl font-bold text-white">Live Workout</h2>
           </div>
           
           {current ? (
             <div className="grid md:grid-cols-3 gap-6 items-start">
               <div className="col-span-2 space-y-6">
                 <div className="text-2xl font-medium text-emerald-100">{current.text}</div>
                 <div className="text-7xl tabular-nums font-bold text-white">
                   {current.mode === "time" || !gpsMode || !current.targetDistanceKm ? (
                     <>{fmtMinSec(remainingSec ?? 0)}</>
                   ) : (
                     <>{displayDistance(Math.max(0, (current.targetDistanceKm || 0) - stepCoveredKm))} left</>
                   )}
                 </div>
                 <div className="flex items-center gap-2 text-lg text-emerald-100">
                   <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                   </svg>
                   <span>Target pace: {displayPace(currentTargetPace)}</span>
                 </div>
               </div>

               <div className="bg-white/10 backdrop-blur-sm rounded-3xl p-6 space-y-4">
                 <div className="text-center">
                   <div className="text-sm text-emerald-200 mb-1">Workout distance</div>
                   <div className="text-4xl tabular-nums font-bold text-white">{displayDistance(coveredKm)}</div>
                 </div>
                 <div className="text-center">
                   <div className="text-sm text-emerald-200 mb-1">This step</div>
                   <div className="text-2xl tabular-nums font-bold text-white">{displayDistance(stepCoveredKm)}</div>
                 </div>
                 {!gpsMode && current?.mode === "distance" && (
                   <div className="text-xs text-amber-200 bg-amber-500/20 p-2 rounded-xl text-center">
                     GPS off: using time estimate instead of distance
                   </div>
                 )}
               </div>
             </div>
           ) : (
             <div className="text-center text-emerald-100 py-8 text-lg">No workout steps available.</div>
           )}
         </section>

                 {/* Step List */}
         <section className="bg-white rounded-3xl p-6 shadow-lg shadow-gray-100/50">
           <div className="flex items-center gap-3 mb-5">
             <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center">
               <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
               </svg>
             </div>
             <h2 className="text-xl font-semibold text-gray-900">Workout Steps</h2>
           </div>
           
           <div className="space-y-3">
             {steps.map((s, idx) => (
               <div 
                 key={s.idx} 
                 className={`flex items-center gap-4 p-4 rounded-2xl transition-all ${
                   idx === stepIndex 
                     ? 'bg-blue-50 border-l-4 border-blue-500 shadow-md' 
                     : 'bg-gray-50 hover:bg-gray-100'
                 }`}
               >
                 <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold shadow-sm ${
                   idx === stepIndex 
                     ? 'bg-blue-500 text-white' 
                     : 'bg-white text-gray-600'
                 }`}>
                   {idx + 1}
                 </div>
                 <div className="flex-1 min-w-0">
                   <div className="font-medium text-gray-900 truncate">{s.text}</div>
                   <div className="text-sm text-gray-600 mt-1">
                     {s.mode === "distance" && s.targetDistanceKm != null ? (
                       <div className="flex items-center gap-2">
                         <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                         </svg>
                         <span>Target: {displayDistance(s.targetDistanceKm)}</span>
                         {s.durationSec && (
                           <>
                             <span className="text-gray-400">•</span>
                             <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                               <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                             </svg>
                             <span>~{fmtMinSec(s.durationSec)}</span>
                           </>
                         )}
                       </div>
                     ) : s.mode === "time" ? (
                       <div className="flex items-center gap-2">
                         <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                         </svg>
                         <span>Target: {fmtMinSec(s.durationSec || 0)}</span>
                         {s.targetDistanceKm && (
                           <>
                             <span className="text-gray-400">•</span>
                             <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                               <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                             </svg>
                             <span>~{displayDistance(s.targetDistanceKm)}</span>
                           </>
                         )}
                       </div>
                     ) : (
                       <div className="flex items-center gap-2">
                         <svg className="w-4 h-4 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                           <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9 9 0 0012 21a9 9 0 009-9 8.99 8.99 0 00-1.646-2.646z" />
                         </svg>
                         <span>Rest: {fmtMinSec(s.durationSec || 0)}</span>
                       </div>
                     )}
                   </div>
                 </div>
               </div>
             ))}
           </div>
         </section>
      </div>
    </div>
  );
}
