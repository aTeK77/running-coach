'use client'
import React, { useMemo, useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";

// ===================== Types =====================
type PaceLabel = "easy" | "marathon" | "half" | "10k" | "5k" | "threshold" | "jogging" | (string & {});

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

// Main component that uses useSearchParams
function WorkoutPageContent() {
  const { data: session } = useSession();
  const searchParams = useSearchParams();
  
  // Debug session data
  console.log('Session data:', session);
  console.log('User ID from session:', session?.user?.id);
  console.log('User email from session:', session?.user?.email);
  
  // Settings (these would ideally be shared with the settings page)
  const [paces, setPaces] = useState<UserPaces>({
    easy: 330, // 5:30/km
    "5k": 220, // 3:40/km
    "10k": 230,
    threshold: 240,
    marathon: 270,
    half: 255,
    jogging: 260,
  });
  const [isLoadingPaces, setIsLoadingPaces] = useState(true);

  // Workout DSL
  const [name, setName] = useState("Mixed 5K Pace Session");
  const [dsl, setDsl] = useState(
    "10 min @ easy, 2 km @ 5k, 6 min @ 5k, 4 x (1 km @ 10k, 90s @ rest), 8 min @ easy"
  );

  // Fetch user paces and units from profile
  useEffect(() => {
    const fetchUserSettings = async () => {
      if (!session?.user?.id) {
        setIsLoadingPaces(false);
        return;
      }

      try {
        const response = await fetch('/api/users/me');
        if (response.ok) {
          const data = await response.json();
          if (data.success && data.data) {
            const userData = data.data;
            
            // Update paces if they exist
            if (userData.paces) {
              setPaces(userData.paces);
            }
            

          }
        }
      } catch (error) {
        console.error('Error fetching user settings:', error);
      } finally {
        setIsLoadingPaces(false);
      }
    };

    fetchUserSettings();
  }, [session?.user?.id]);



  // Handle URL parameters for editing saved workouts
  useEffect(() => {
    const urlName = searchParams.get('name');
    const urlDsl = searchParams.get('dsl');
    
    if (urlName && urlDsl) {
      setName(decodeURIComponent(urlName));
      setDsl(decodeURIComponent(urlDsl));
    }
  }, [searchParams]);

  const [parseError, setParseError] = useState<string | null>(null);
  const blocks = useMemo(() => {
    try {
      const b = parseDSL(dsl, "km"); // Default to km for parsing, display will use user's preference
      setParseError(null);
      return b;
    } catch (err: unknown) {
      setParseError(err instanceof Error ? err.message : String(err));
      return [] as Array<Interval | Repeat>;
    }
  }, [dsl]);

  const workout: Workout = useMemo(() => ({ name, blocks }), [name, blocks]);
  const steps = useMemo(() => flattenWorkout(workout, paces), [workout, paces]);

  // Save workout to database
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const saveWorkout = async () => {
    if (!session?.user?.id) {
      setSaveStatus('Please sign in to save workouts');
      setTimeout(() => setSaveStatus(null), 2000);
      return;
    }

    try {
      setSaveStatus('Saving...');
      
      const workoutData = {
        name,
        dsl,
        category: 'cardio' as const,
        difficulty: 'intermediate' as const,
        tags: ['running', 'cardio'] as const,
        userId: session.user.id, // Always add userId for authenticated users
      };
      
      console.log('Saving workout with userId:', session.user.id, 'Type:', typeof session.user.id);
      
      const response = await fetch('/api/workouts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(workoutData),
      });

      if (response.ok) {
        setSaveStatus('Saved to database!');
        setTimeout(() => setSaveStatus(null), 1500);
      } else {
        const errorData = await response.json();
        setSaveStatus(`Failed: ${errorData.message || 'Unknown error'}`);
        setTimeout(() => setSaveStatus(null), 2000);
      }
    } catch (error) {
      console.error('Error saving workout:', error);
      setSaveStatus('Failed to save');
      setTimeout(() => setSaveStatus(null), 2000);
    }
  };



  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white/80 backdrop-blur-md shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link 
                href="/" 
                className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-100 hover:bg-blue-200 transition-colors"
              >
                <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </Link>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-gradient-to-r from-blue-500 to-purple-600 flex items-center justify-center">
                  <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h1 className="text-xl font-bold text-gray-900">Workout Builder</h1>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="flex items-center justify-center w-10 h-10 rounded-full bg-green-100 hover:bg-green-200 transition-colors">
                <svg className="w-5 h-5 text-green-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
              </Link>
              {session ? (
                <Link href="/settings" className="flex items-center gap-3 px-4 py-2 bg-blue-50 rounded-2xl hover:bg-blue-100 transition-colors">
                  {session.user?.profilePicture ? (
                    <img 
                      src={session.user.profilePicture} 
                      alt="Profile" 
                      className="w-8 h-8 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-r from-blue-500 to-purple-600 flex items-center justify-center">
                      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                    </div>
                  )}
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-blue-900">
                      {session.user?.firstName && session.user?.lastName 
                        ? `${session.user.firstName} ${session.user.lastName}`
                        : session.user?.firstName || session.user?.name || 'User'
                      }
                    </span>
                    <span className="text-xs text-blue-600">
                      {session.user?.email}
                    </span>
                  </div>
                </Link>
              ) : (
                <Link href="/auth/signin" className="flex items-center gap-2 px-4 py-2 bg-gray-50 rounded-2xl hover:bg-gray-100 transition-colors">
                  <div className="w-8 h-8 rounded-full bg-gray-400 flex items-center justify-center">
                    <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <span className="text-sm font-medium text-gray-700">
                    Sign In
                  </span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 pb-8 space-y-6">
        {/* Workout editor */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-blue-100/50">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
                <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-semibold text-gray-900">
                  {searchParams.get('name') ? 'Edit Workout' : 'Create Workout'}
                </h2>
                {session?.user?.id && (
                  <p className="text-sm text-gray-600 mt-1">
                    {searchParams.get('name') ? 'Editing' : 'Creating'} workout for {session.user.firstName || session.user.name || 'you'}
                  </p>
                )}
              </div>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Workout Name</label>
                <div className="relative">
                  <input 
                    value={name} 
                    onChange={(e) => setName(e.target.value)} 
                    className="w-full bg-gray-50 border-0 rounded-2xl px-4 py-3 text-gray-900 placeholder-gray-500 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all" 
                    placeholder="Enter workout name"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                    </svg>
                  </div>
                </div>
              </div>
              
                             <div>
                 <label className="block text-sm font-medium text-gray-700 mb-2">Workout DSL</label>
                 <div className="relative">
                   <textarea
                     className="w-full h-32 bg-gray-50 border-0 rounded-2xl px-4 py-3 font-mono text-sm text-gray-900 placeholder-gray-500 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all resize-none"
                     value={dsl}
                     onChange={(e) => setDsl(e.target.value)}
                     placeholder="e.g. 10 min @ easy, 2 km @ 5k, 6 min @ 5k, 4 x (1 km @ 10k, 90s @ rest), 8 min @ easy"
                   />
                   <div className="absolute right-3 top-3">
                     <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                     </svg>
                   </div>
                 </div>
               </div>
              
              {parseError ? (
                <div className="flex items-center gap-2 p-3 bg-red-50 rounded-2xl text-red-700 text-sm">
                  <svg className="w-5 h-5 text-red-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>Parse error: {parseError}</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 p-3 bg-green-50 rounded-2xl text-green-700 text-sm">
                  <svg className="w-5 h-5 text-green-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span>✓ Parsed {steps.length} steps</span>
                </div>
              )}

              {/* Current Paces Display */}
              {session?.user?.id ? (
                <div className="p-4 bg-blue-50 rounded-2xl">
                  <div className="flex items-center gap-2 mb-3">
                    <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    <h4 className="text-sm font-medium text-blue-900">Your Current Paces</h4>
                    {isLoadingPaces && (
                      <div className="flex items-center gap-1 text-xs text-blue-600">
                        <div className="w-3 h-3 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                        Loading...
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {Object.entries(paces).map(([paceName, paceValue]) => (
                      <div key={paceName} className="text-center">
                        <div className="text-xs text-blue-600 font-medium uppercase">{paceName}</div>
                                                 <div className="text-sm font-semibold text-blue-900">
                           {Math.floor(paceValue / 60)}:{(paceValue % 60).toString().padStart(2, '0')}/km
                         </div>
                      </div>
                    ))}
                  </div>
                  <div className="text-xs text-blue-600 mt-2 text-center">
                    Paces are automatically loaded from your profile
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-amber-50 rounded-2xl">
                  <div className="flex items-center gap-2 mb-2">
                    <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
                    </svg>
                    <h4 className="text-sm font-medium text-amber-900">Using Default Paces</h4>
                  </div>
                  <div className="text-xs text-amber-700 mb-2">
                    You&apos;re using sample paces. Sign in to use your personalized paces from your profile.
                  </div>
                  <Link 
                    href="/auth/signin" 
                    className="inline-flex items-center gap-2 px-3 py-2 bg-amber-600 text-white text-xs font-medium rounded-xl hover:bg-amber-700 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                    </svg>
                    Sign In
                  </Link>
                </div>
              )}
              
              <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-2xl">
                <svg className="w-5 h-5 text-blue-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-1.447-.894L15 4m0 13V4m0 0L9 7" />
                </svg>
                <span className="text-sm text-blue-700">GPS tracking enabled for distance steps</span>
              </div>
            </div>
          </div>
        </section>

        {/* Preview */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-purple-100/50">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center">
              <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900">Workout Preview</h2>
          </div>
          
          <div className="space-y-3">
            {steps.map((s, index) => (
              <div key={s.idx} className="flex items-center gap-4 p-4 bg-gray-50 rounded-2xl hover:bg-gray-100 transition-colors">
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-white flex items-center justify-center text-sm font-semibold text-gray-600 shadow-sm">
                  {index + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-gray-900 truncate">{s.text}</div>
                  <div className="text-sm text-gray-600 mt-1">
                    {s.mode === "distance" && s.targetDistanceKm != null ? (
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                        </svg>
                        <span>Target: {round2(s.targetDistanceKm)} km</span>
                        {s.durationSec && (
                          <>
                            <span className="text-gray-400">•</span>
                            <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span>~{Math.floor(s.durationSec / 60)}:{(s.durationSec % 60).toString().padStart(2, "0")}</span>
                          </>
                        )}
                      </div>
                    ) : s.mode === "time" ? (
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                                                 <span>Target: {Math.floor((s.durationSec || 0) / 60)}:{((s.durationSec || 0) % 60).toString().padStart(2, "0")}</span>
                        {s.targetDistanceKm && (
                          <>
                            <span className="text-gray-400">•</span>
                            <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                            </svg>
                            <span>~{round2(s.targetDistanceKm)} km</span>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <svg className="w-4 h-4 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9 9 0 0012 21a9 9 0 009-9 8.99 8.99 0 00-1.646-2.646z" />
                        </svg>
                                                 <span>Rest: {Math.floor((s.durationSec || 0) / 60)}:{((s.durationSec || 0) % 60).toString().padStart(2, "0")}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            {session?.user?.id ? (
              <button 
                onClick={saveWorkout}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-blue-600 text-white font-medium shadow-lg hover:bg-blue-700 hover:shadow-xl transition-all"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v8m4-4H8" />
                </svg>
                {searchParams.get('name') ? 'Update Workout' : 'Save Workout'}
              </button>
            ) : (
              <div className="flex items-center gap-2 px-4 py-2 bg-amber-50 text-amber-700 rounded-2xl text-sm">
                <svg className="w-5 h-5 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
                <span>Sign in to save workouts</span>
              </div>
            )}
            <Link 
              href={`/workout/execute?name=${encodeURIComponent(name)}&dsl=${encodeURIComponent(dsl)}&paces=${encodeURIComponent(JSON.stringify(paces))}`}
              className="inline-flex items-center gap-3 px-6 py-3 bg-emerald-600 text-white rounded-2xl text-base font-semibold shadow-lg hover:shadow-xl transform hover:scale-105 transition-all"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h1m4 0h1m-6 4h.01M21 12a9 9 0 0118 0z" />
              </svg>
              Start
            </Link>
            <Link 
              href="/test-timer"
              className="inline-flex items-center gap-3 px-4 py-3 bg-blue-600 text-white rounded-2xl text-sm font-medium shadow-lg hover:shadow-xl transform hover:scale-105 transition-all"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Test Timer
            </Link>
            {saveStatus && (
              <span className="text-sm text-gray-600">{saveStatus}</span>
            )}
          </div>
        </section>

        {/* Examples */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-gray-100/50">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center">
              <svg className="w-5 h-5 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Quick Examples</h3>
          </div>
          
          <div className="space-y-3">
            <div className="p-3 bg-gray-50 rounded-xl">
              <div className="text-sm text-gray-600 mb-1">5K intervals:</div>
              <div className="font-mono text-sm bg-white p-2 rounded-lg border-l-4 border-blue-500">
                &quot;2 km @ 5k, 4 min @ 5k, 2 x (1 km @ 10k, 90s @ rest), 5 min @ easy&quot;
              </div>
            </div>
            
            <div className="p-3 bg-gray-50 rounded-xl">
              <div className="text-sm text-gray-600 mb-1">Threshold work:</div>
              <div className="font-mono text-sm bg-white p-2 rounded-lg border-l-4 border-purple-500">
                &quot;1 mi @ threshold, 3 x (2 min @ 5k, 1 min rest), 10 min @ easy&quot;
              </div>
            </div>
            
            <div className="p-3 bg-gray-50 rounded-xl">
              <div className="text-sm text-gray-600 mb-1">Simple rest:</div>
              <div className="font-mono text-sm bg-white p-2 rounded-lg border-l-4 border-green-500">
                &quot;rest 60s, 800m @ 5k&quot; (tip: use km or mi; 800m = 0.8 km)
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

// Wrapper component with Suspense boundary
export default function WorkoutPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading workout builder...</p>
        </div>
      </div>
    }>
      <WorkoutPageContent />
    </Suspense>
  );
} 