'use client'
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  initializeBackgroundWorkout,
  startBackgroundWorkout,
  stopBackgroundWorkout,
  updateBackgroundWorkout,
  getWorkoutFromCache,
  clearWorkoutCache,
  showLocalNotification,
  onVisibilityChange,
  type BackgroundWorkoutData
} from "../../../lib/background-workout";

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
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

const pad2 = (n: number) => n.toString().padStart(2, "0");
const fmtMinSec = (s: number) => {
  if (!isFinite(s) || s < 0) return "0:00";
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
  } catch { }
}

export default function WorkoutExecutePage() {
  const { data: session } = useSession();

  // Get workout data from URL params
  const [units, setUnits] = useState<Units>("km");
  const [paces, setPaces] = useState<UserPaces>({
    easy: 330, "5k": 220, "10k": 230, threshold: 240, marathon: 270, half: 255, jogging: 260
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
      const workoutPaces = urlParams.get('paces');

      if (workoutName) setName(workoutName);
      if (workoutDsl) setDsl(workoutDsl);

      // Only set paces from URL if no profile paces exist yet
      if (workoutPaces && !session?.user?.id) {
        try {
          const parsedPaces = JSON.parse(workoutPaces);
          setPaces(parsedPaces);
        } catch (error) {
          console.error('Error parsing paces from URL:', error);
        }
      }
    }
  }, [session?.user?.id]);

  // Fetch user's units and paces from profile
  useEffect(() => {
    const fetchUserSettings = async () => {
      if (!session?.user?.id) return;

      try {
        const response = await fetch('/api/users/me');
        if (response.ok) {
          const data = await response.json();
          if (data.success && data.data) {
            const userData = data.data;

            // Update units if they exist
            if (userData.units) {
              setUnits(userData.units);
            }

            // Update paces if they exist (prioritize profile paces over URL parameters)
            if (userData.paces) {
              setPaces(userData.paces);
            }
          }
        }
      } catch (error) {
        console.error('Error fetching user settings:', error);
      }
    };

    fetchUserSettings();
  }, [session?.user?.id]);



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
  const [paused, setPaused] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [gpsMode] = useState(true);
  const [coveredKm, setCoveredKm] = useState(0);
  const [stepCoveredKm, setStepCoveredKm] = useState(0);
  const [workoutStartTime, setWorkoutStartTime] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const lastPosRef = useRef<GeolocationPosition | null>(null);
  
  // Pace tracking state
  const [stepStartTime, setStepStartTime] = useState<number | null>(null);
  const [_stepStartDistance, setStepStartDistance] = useState<number>(0);
  const [lastSecondDistance, setLastSecondDistance] = useState<number>(0);
  const [lastSecondTime, setLastSecondTime] = useState<number>(0);
  
  // GPS tracking for map
  const [gpsTrack, setGpsTrack] = useState<Array<{lat: number, lng: number, timestamp: number}>>([]);
  
  // Pause state tracking
  const [pauseStartTime, setPauseStartTime] = useState<number | null>(null);
  const [pauseStartRemainingSec, setPauseStartRemainingSec] = useState<number | null>(null);
  const [_pauseStartStepCoveredKm, setPauseStartStepCoveredKm] = useState<number>(0);
  const [_pauseStartStepStartTime, setPauseStartStepStartTime] = useState<number | null>(null);
  const [_pauseStartTimerStart, setPauseStartTimerStart] = useState<number | null>(null);


  // Background workout state
  const [backgroundSupported, setBackgroundSupported] = useState(false);
  const [isAppInBackground, setIsAppInBackground] = useState(false);
  const [_lastBackgroundUpdate, setLastBackgroundUpdate] = useState<number>(0);

  // Display mode state
  const [useNewDisplay, setUseNewDisplay] = useState(false);

  const { supported: geoSupported, position, error: geoError } = useGeolocation(running && gpsMode);

  // Initialize background workout functionality
  useEffect(() => {
    const initBackground = async () => {
      try {
        const supported = await initializeBackgroundWorkout();
        setBackgroundSupported(supported);

        if (supported) {
          console.log('Background workout functionality initialized');

          // Check for existing workout in cache
          const cachedWorkout = await getWorkoutFromCache();
          if (cachedWorkout && cachedWorkout.running) {
            console.log('Found cached workout, restoring...');
            // Restore workout state from cache
            setRunning(true);
            setStepIndex(cachedWorkout.currentStepIndex);
            setRemainingSec(cachedWorkout.remainingTime || null);
            setCoveredKm(cachedWorkout.coveredKm || 0);
            setStepCoveredKm(cachedWorkout.stepCoveredKm || 0);
            
            // Restore workout start time for total elapsed time calculation
            if (cachedWorkout.startTime) {
              setWorkoutStartTime(cachedWorkout.startTime);
              setCurrentTime(Date.now());
            }
          }
        }
      } catch (error) {
        console.error('Failed to initialize background workout:', error);
      }
    };

    initBackground();
  }, []);

  // Listen for visibility changes
  useEffect(() => {
    const cleanup = onVisibilityChange((isHidden) => {
      setIsAppInBackground(isHidden);

      if (isHidden && running) {
        console.log('App went to background, updating background workout...');
        setLastBackgroundUpdate(Date.now());

        // Update background workout data
        if (backgroundSupported) {
          updateBackgroundWorkoutInBackground();
        }
      }
    });

    return cleanup;
  }, [running, backgroundSupported]);

  // Function to update background workout data
  const updateBackgroundWorkoutInBackground = useCallback(async () => {
    if (!backgroundSupported || !running) return;
    
    try {
      const workoutData: BackgroundWorkoutData = {
        steps,
        currentStepIndex: stepIndex,
        startTime: Date.now() - (remainingSec || 0) * 1000,
        remainingTime: remainingSec || undefined,
        running: true,
        workoutName: name,
        totalSteps: steps.length,
        coveredKm,
        stepCoveredKm
      };
      
      await updateBackgroundWorkout(workoutData);
      console.log('Background workout updated');
    } catch (error) {
      console.error('Failed to update background workout:', error);
    }
  }, [backgroundSupported, running, steps, stepIndex, remainingSec, name, coveredKm, stepCoveredKm]);

  // When workout/steps change, reset index
  useEffect(() => {
    // Clear any existing timer
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (startTimeRef.current) {
      startTimeRef.current = null;
    }
    
    setStepIndex(0);
    setRemainingSec(null);
    setCoveredKm(0);
    setStepCoveredKm(0);
    setStepStartTime(null);
    setStepStartDistance(0);
    setLastSecondDistance(0);
    setLastSecondTime(0);
    setPaused(false);
    setPauseStartTime(null);
    setPauseStartRemainingSec(null);
    setPauseStartStepCoveredKm(0);
    setPauseStartStepStartTime(null);
    setPauseStartTimerStart(null);
    setWorkoutStartTime(null);
    setCurrentTime(Date.now());
    setGpsTrack([]); // Reset GPS track
  }, [steps.length]);

  // Handle step changes for pace tracking and announcements
  useEffect(() => {
    if (running && !paused && steps.length > 0) {
      setStepStartTime(Date.now());
      setStepStartDistance(coveredKm);
      
      // Announce the new step only when it actually starts
      const current = steps[stepIndex];
      if (current) {
        speak(`Next: ${current.text}`);
      }
    }
  }, [stepIndex, running, paused, steps.length, coveredKm, steps]);

  // Handle GPS accumulation
  useEffect(() => {
    if (!running || paused || !gpsMode) return;
    if (!position) return;
    
    // Add current position to GPS track (only if coordinates are valid)
    if (position.coords.latitude !== 0 && position.coords.longitude !== 0) {
      setGpsTrack(prev => [...prev, {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        timestamp: Date.now()
      }]);
    }
    
    if (lastPosRef.current) {
      const km = haversineKm(lastPosRef.current.coords, position.coords);
      if (km > 0 && km < 0.2) {
        setCoveredKm((x) => x + km);
        setStepCoveredKm((x) => x + km);
        
        // Update live pace tracking
        const now = Date.now();
        setLastSecondDistance(coveredKm);
        setLastSecondTime(now);
      }
    }
    lastPosRef.current = position;
  }, [stepCoveredKm, running, paused, gpsMode, stepIndex, steps]);

  const advanceStep = useCallback(() => {
    setStepIndex((idx) => {
      const next = idx + 1;
      if (next >= steps.length) {
        speak("Workout complete");
        setRunning(false);
        return idx;
      }
      
      // Announce step completion and next step
      const currentStep = steps[idx];
      const nextStep = steps[next];
      if (currentStep && nextStep) {
        speak(`Step complete. Next: ${nextStep.text}`);
      }
      
      setStepCoveredKm(0);
      setStepStartTime(Date.now());
      setStepStartDistance(coveredKm);
      return next;
    });
  }, [steps.length, coveredKm, steps]);

  // Calculate current step pace (distance/time in current step)
  const currentStepPace = useMemo(() => {
    if (!stepStartTime || !running || paused) return null;
    const stepTime = (Date.now() - stepStartTime) / 1000; // seconds
    const stepDistance = stepCoveredKm;
    if (stepTime <= 0 || stepDistance <= 0) return null;
    return stepDistance / stepTime; // km/s
  }, [stepStartTime, stepCoveredKm, running, paused]);

  // Calculate live pace (distance/time in last second)
  const livePace = useMemo(() => {
    if (!running || paused || !gpsMode) return null;
    const now = Date.now();
    const timeDiff = (now - lastSecondTime) / 1000; // seconds
    if (timeDiff < 0.5 || timeDiff > 2) return null; // Only show if we have recent data
    
    const distanceDiff = coveredKm - lastSecondDistance;
    if (distanceDiff <= 0) return null;
    
    return distanceDiff / timeDiff; // km/s
  }, [stepCoveredKm, running, paused, gpsMode, coveredKm, lastSecondDistance, lastSecondTime]);

  // Calculate total workout elapsed time
  const totalElapsedTime = useMemo(() => {
    if (!workoutStartTime || !running) return 0;
    
    // If paused, calculate time up to when it was paused
    if (paused && pauseStartTime) {
      const elapsed = pauseStartTime - workoutStartTime;
      return Math.max(0, Math.floor(elapsed / 1000)); // seconds
    }
    
    // If running, calculate current elapsed time
    const elapsed = currentTime - workoutStartTime;
    return Math.max(0, Math.floor(elapsed / 1000)); // seconds
  }, [workoutStartTime, running, paused, pauseStartTime, currentTime]);

  // Calculate current step elapsed time (accounting for pauses)
  const stepElapsedTime = useMemo(() => {
    if (!stepStartTime || !running) return 0;
    
    // If paused, calculate time up to when it was paused
    if (paused && pauseStartTime) {
      const elapsed = pauseStartTime - stepStartTime;
      return Math.max(0, Math.floor(elapsed / 1000)); // seconds
    }
    
    // If running, calculate current elapsed time
    const elapsed = currentTime - stepStartTime;
    return Math.max(0, Math.floor(elapsed / 1000)); // seconds
  }, [stepStartTime, running, paused, pauseStartTime, currentTime]);

  // Timer loop for time-based countdown
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  
  useEffect(() => {
    if (!running || paused) return;
    
    const current = steps[stepIndex];
    if (!current) return;

    // Clear any existing timer before starting a new one
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (startTimeRef.current) {
      startTimeRef.current = null;
    }

    console.log('Starting timer for step:', { 
      stepIndex, 
      mode: current.mode, 
      duration: current.durationSec
    });

    if (current.mode === "time" || !gpsMode || !current.targetDistanceKm) {
      const dur = current.durationSec || 0;
      
      // If we have remaining time (from pause/resume), calculate start time
      // Otherwise start from now with full duration
      if (remainingSec !== null && remainingSec < dur) {
        // We're resuming - calculate start time based on elapsed time
        const elapsedSoFar = dur - remainingSec;
        startTimeRef.current = Date.now() - (elapsedSoFar * 1000);
      } else {
        // Starting fresh - start from now
        startTimeRef.current = Date.now();
        setRemainingSec(dur);
      }
      
      timerRef.current = window.setInterval(() => {
        if (!startTimeRef.current) return;
        
        const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
        const remain = Math.max(0, Math.round(dur - elapsed));
        setRemainingSec(remain);
        
        if (elapsed >= dur) {
          window.clearInterval(timerRef.current!);
          timerRef.current = null;
          startTimeRef.current = null;
          advanceStep();
        }
      }, 250);
    } else {
      setRemainingSec(null);
    }

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      startTimeRef.current = null;
    };
  }, [running, paused, stepIndex, gpsMode, steps.length, remainingSec, advanceStep]);

  // Finish distance step when enough distance covered
  useEffect(() => {
    if (!running || paused) return;
    const current = steps[stepIndex];
    if (!current) return;
    if (gpsMode && current.mode === "distance" && current.targetDistanceKm != null) {
      if (stepCoveredKm >= current.targetDistanceKm) {
        advanceStep();
      }
    }
  }, [stepCoveredKm, running, paused, gpsMode, stepIndex, steps]);

  // Update total elapsed time every second when workout is running
  useEffect(() => {
    if (!running || !workoutStartTime) return;
    
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    
    return () => clearInterval(interval);
  }, [running, workoutStartTime]);

  const startWorkout = useCallback(async () => {
    if (steps.length === 0) return;
    
    setCoveredKm(0);
    setStepCoveredKm(0);
    lastPosRef.current = null;
    setGpsTrack([]); // Reset GPS track
    setStepIndex(0);
    setRunning(true);
    setPaused(false);
    const now = Date.now();
    setWorkoutStartTime(now);
    setCurrentTime(now);
    
    // Reset pause tracking
    setPauseStartTime(null);
    setPauseStartRemainingSec(null);
    setPauseStartStepCoveredKm(0);
    setPauseStartStepStartTime(null);
    setPauseStartTimerStart(null);
    
    // Initialize step pace tracking
    setStepStartTime(now);
    setStepStartDistance(0);
    setLastSecondDistance(0);
    setLastSecondTime(now);
    
    // Set initial remaining time for the first step to trigger timer immediately
    const firstStep = steps[0];
    if (firstStep && (firstStep.mode === "time" || !gpsMode || !firstStep.targetDistanceKm)) {
      setRemainingSec(firstStep.durationSec || 0);
    } else {
      setRemainingSec(null);
    }
    
    // Announce workout start
    speak(`Starting ${name} workout`);
    
    // Start background workout if supported
    if (backgroundSupported) {
      try {
        const workoutData: BackgroundWorkoutData = {
          steps,
          currentStepIndex: 0,
          startTime: Date.now(),
          running: true,
          workoutName: name,
          totalSteps: steps.length,
          coveredKm: 0,
          stepCoveredKm: 0
        };
        
        await startBackgroundWorkout(workoutData);
        console.log('Background workout started');
        
        // Show notification
        showLocalNotification('Workout Started', {
          body: `${name} - ${steps.length} steps`,
          icon: '/icon-192.png',
          tag: 'workout-start'
        });
      } catch (error) {
        console.error('Failed to start background workout:', error);
      }
    }
  }, [steps.length, backgroundSupported, steps, name, gpsMode]);

  const pauseWorkout = useCallback(() => {
    setPaused(true);
    setPauseStartTime(Date.now());
    setPauseStartRemainingSec(remainingSec);
    setPauseStartStepCoveredKm(stepCoveredKm);
    setPauseStartStepStartTime(stepStartTime);
    setPauseStartTimerStart(Date.now());
    
    // Clear the timer and preserve the remaining time
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    // Clear the start time reference
    if (startTimeRef.current) {
      startTimeRef.current = null;
    }
    
    // Announce pause
    speak("Workout paused");
    
    // Show notification
    showLocalNotification('Workout Paused', {
      body: `${name} - Workout paused`,
      icon: '/icon-192.png',
      tag: 'workout-pause'
    });
  }, [name, remainingSec, stepCoveredKm, stepStartTime]);

  const resumeWorkout = useCallback(() => {
    setPaused(false);
    
    // Adjust workout start time to account for pause duration
    if (pauseStartTime && workoutStartTime) {
      const pauseDuration = Date.now() - pauseStartTime;
      const newWorkoutStartTime = workoutStartTime + pauseDuration;
      setWorkoutStartTime(newWorkoutStartTime);
    }
    
    // Adjust step start time to account for pause duration
    if (pauseStartTime && stepStartTime) {
      const pauseDuration = Date.now() - pauseStartTime;
      const newStepStartTime = stepStartTime + pauseDuration;
      setStepStartTime(newStepStartTime);
    }
    
    // Set the remaining time to what it was when paused
    // The timer effect will handle restarting the timer
    if (pauseStartRemainingSec !== null) {
      setRemainingSec(pauseStartRemainingSec);
    }
    
    // Clear pause tracking
    setPauseStartTime(null);
    setPauseStartRemainingSec(null);
    setPauseStartStepCoveredKm(0);
    setPauseStartStepStartTime(null);
    setPauseStartTimerStart(null);
    
    // Announce resume
    speak("Workout resumed");
    
    // Show notification
    showLocalNotification('Workout Resumed', {
      body: `${name} - Workout resumed`,
      icon: '/icon-192.png',
      tag: 'workout-resume'
    });
  }, [name, pauseStartRemainingSec, pauseStartTime, workoutStartTime, stepStartTime, _pauseStartStepStartTime]);

  const restartCurrentStep = useCallback(() => {
    // Reset current step progress
    setStepCoveredKm(0);
    
    // Reset step timing
    const now = Date.now();
    setStepStartTime(now);
    setStepStartDistance(coveredKm);
    
    // Clear any existing timer
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    // Clear the start time reference
    if (startTimeRef.current) {
      startTimeRef.current = null;
    }
    
    // Reset remaining time for current step
    // The timer effect will handle starting the timer
    const current = steps[stepIndex];
    if (current && (current.mode === "time" || !gpsMode || !current.targetDistanceKm)) {
      setRemainingSec(current.durationSec || 0);
    } else {
      setRemainingSec(null);
    }
    
    // Clear any pause state for this step
    setPauseStartTime(null);
    setPauseStartRemainingSec(null);
    setPauseStartStepCoveredKm(0);
    setPauseStartStepStartTime(null);
    setPauseStartTimerStart(null);
    
    // Announce step restart
    speak("Step restarted");
    
    // Show notification
    showLocalNotification('Step Restarted', {
      body: `${name} - Current step restarted`,
      icon: '/icon-192.png',
      tag: 'step-restart'
    });
  }, [steps, stepIndex, gpsMode, coveredKm, name]);

  const stopWorkout = useCallback(async () => {
    setRunning(false);
    setPaused(false);
    setWorkoutStartTime(null);
    setCurrentTime(Date.now());
    setGpsTrack([]); // Clear GPS track
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (startTimeRef.current) startTimeRef.current = null;

    // Announce workout stop
    speak("Workout stopped");

    // Stop background workout if supported
    if (backgroundSupported) {
      try {
        await stopBackgroundWorkout();
        await clearWorkoutCache();
        console.log('Background workout stopped');

        // Show notification
        showLocalNotification('Workout Stopped', {
          body: `${name} - Workout completed or stopped`,
          icon: '/icon-192.png',
          tag: 'workout-stop'
        });
      } catch (error) {
        console.error('Failed to stop background workout:', error);
      }
    }
  }, [backgroundSupported, name]);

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

  // Format pace from km/s to min/km or min/mi
  const formatPace = (kmPerSec: number | null) => {
    if (!kmPerSec || kmPerSec <= 0) return "-:--/km";
    const secPerKm = 1 / kmPerSec;
    const minPerKm = secPerKm / 60;
    const min = Math.floor(minPerKm);
    const sec = Math.round((minPerKm - min) * 60);
    const paceStr = `${min}:${sec.toString().padStart(2, '0')}`;
    return units === "km" ? `${paceStr}/km` : `${fmtMinSec(secPerKm / 0.621371)}/mi`;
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
            <div className="flex items-center gap-2">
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
         {/* Live panel */}
         <section className="bg-gradient-to-r from-emerald-500 to-teal-600 rounded-3xl p-8 shadow-xl shadow-emerald-200/50">
           {current ? (
             <div className="space-y-6">
               {/* Step Description and Counter */}
               <div className="flex items-center justify-between">
                 <div className="text-2xl font-medium text-emerald-100">{current.text}</div>
                 <div className="flex items-center gap-2 px-4 py-2 bg-white/20 backdrop-blur-sm rounded-2xl text-white font-medium">
                   <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                   </svg>
                   Step {Math.min(stepIndex + 1, totalSteps)} / {totalSteps}
                 </div>
               </div>

               {useNewDisplay ? (
                 /* New Map Display */
                 <div className="relative h-96 bg-gray-800 rounded-3xl overflow-hidden">
                   {/* Map Background */}
                   <div className="absolute inset-0 bg-gradient-to-br from-blue-900 to-green-900 flex items-center justify-center">
                     <div className="text-center text-white/60">
                       <svg className="w-16 h-16 mx-auto mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                         <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.447-.894L15 4m0 13V4m0 0L9 7" />
                       </svg>
                       <div className="text-sm">GPS Map View</div>
                       <div className="text-xs mt-1">Step {Math.min(stepIndex + 1, totalSteps)} / {totalSteps}</div>
                       <div className="text-xs mt-1 max-w-xs truncate">{current.text}</div>
                       {gpsTrack.length > 0 && (
                         <div className="text-xs mt-1">Track: {gpsTrack.length} points</div>
                       )}
                     </div>
                   </div>
                   
                   {/* GPS Track Path */}
                   {gpsTrack.length > 1 && (
                     <svg className="absolute inset-0 w-full h-full" style={{ zIndex: 10 }}>
                       <polyline
                         points={gpsTrack.map((point, i) => {
                           // Calculate relative position within the track bounds
                           const lats = gpsTrack.map(p => p.lat);
                           const lngs = gpsTrack.map(p => p.lng);
                           const minLat = Math.min(...lats);
                           const maxLat = Math.max(...lats);
                           const minLng = Math.min(...lngs);
                           const maxLng = Math.max(...lngs);
                           
                           const x = ((point.lng - minLng) / (maxLng - minLng)) * 80 + 10;
                           const y = ((maxLat - point.lat) / (maxLat - minLat)) * 80 + 10;
                           return `${x}%,${y}%`;
                         }).join(' ')}
                         fill="none"
                         stroke="#10b981"
                         strokeWidth="3"
                         strokeLinecap="round"
                         strokeLinejoin="round"
                       />
                     </svg>
                   )}
                   
                   {/* Current Position Marker */}
                   {position && (
                     <div 
                       className="absolute w-4 h-4 bg-red-500 rounded-full border-2 border-white shadow-lg"
                       style={{
                         left: gpsTrack.length > 0 ? `${(() => {
                           const lats = gpsTrack.map(p => p.lat);
                           const lngs = gpsTrack.map(p => p.lng);
                           const minLat = Math.min(...lats);
                           const maxLat = Math.max(...lats);
                           const minLng = Math.min(...lngs);
                           const maxLng = Math.max(...lngs);
                           
                           return ((position.coords.longitude - minLng) / (maxLng - minLng)) * 80 + 10;
                         })()}%` : '50%',
                         top: gpsTrack.length > 0 ? `${(() => {
                           const lats = gpsTrack.map(p => p.lat);
                           const lngs = gpsTrack.map(p => p.lng);
                           const minLat = Math.min(...lats);
                           const maxLat = Math.max(...lats);
                           
                           return ((maxLat - position.coords.latitude) / (maxLat - minLat)) * 80 + 10;
                         })()}%` : '50%',
                         transform: 'translate(-50%, -50%)',
                         zIndex: 20
                       }}
                     />
                   )}
                   
                   {/* Compact Stats Overlay */}
                   <div className="absolute top-4 left-4 right-4 flex justify-between items-start">
                     <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                       <div className="text-2xl tabular-nums font-bold">
                         {current.mode === "time" || !gpsMode || !current.targetDistanceKm ? (
                           <>{fmtMinSec(remainingSec ?? 0)}</>
                         ) : (
                           <>{displayDistance(Math.max(0, (current.targetDistanceKm || 0) - stepCoveredKm))}</>
                         )}
                       </div>
                       <div className="text-xs text-white/70 mt-1">
                         {current.mode === "time" ? "Time Left" : "Distance Left"}
                       </div>
                     </div>
                     
                     <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                       <div className="text-2xl tabular-nums font-bold">{displayDistance(coveredKm)}</div>
                       <div className="text-xs text-white/70 mt-1">Total</div>
                     </div>
                     
                     <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                       <div className="text-2xl tabular-nums font-bold">
                         {currentStepPace ? formatPace(currentStepPace) : '-:--'}
                       </div>
                       <div className="text-xs text-white/70 mt-1">Pace</div>
                     </div>
                   </div>
                   
                   {/* Additional Stats */}
                   <div className="absolute top-20 left-4 right-4 flex justify-between items-start">
                     <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                       <div className="text-lg tabular-nums font-bold">{displayDistance(stepCoveredKm)}</div>
                       <div className="text-xs text-white/70 mt-1">Step</div>
                     </div>
                     
                     <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                       <div className="text-lg tabular-nums font-bold">
                         {running ? fmtMinSec(totalElapsedTime) : '0:00'}
                       </div>
                       <div className="text-xs text-white/70 mt-1">Time</div>
                     </div>
                     
                     <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                       <div className="text-lg tabular-nums font-bold">
                         {running && stepStartTime ? fmtMinSec(stepElapsedTime) : '0:00'}
                       </div>
                       <div className="text-xs text-white/70 mt-1">Step</div>
                     </div>
                     
                     <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                       <div className="text-lg tabular-nums font-bold">
                         {livePace ? formatPace(livePace) : '-:--'}
                       </div>
                       <div className="text-xs text-white/70 mt-1">Live</div>
                     </div>
                     
                     {currentTargetPace && (
                       <div className="bg-black/50 backdrop-blur-sm rounded-2xl p-3 text-white">
                         <div className="text-lg tabular-nums font-bold">
                           {displayPace(currentTargetPace)}
                         </div>
                         <div className="text-xs text-white/70 mt-1">Target</div>
                       </div>
                     )}
                   </div>
                   
                   {/* Complete Control Panel */}
                   <div className="absolute bottom-4 left-4 right-4" style={{ zIndex: 50 }}>
                     <div className="bg-black/50 backdrop-blur-sm rounded-3xl p-4 border border-white/20">
                       <div className="flex flex-wrap items-center justify-center gap-4 mb-4">
                         {!running ? (
                           <button
                             onClick={() => {
                               console.log('Map view: Start workout clicked');
                               startWorkout();
                             }}
                             className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105"
                             disabled={steps.length === 0}
                             title="Start Workout"
                           >
                             <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                               <path d="M8 5v14l11-7z"/>
                             </svg>
                           </button>
                         ) : (
                           <>
                             {paused ? (
                               <button
                                 onClick={() => {
                                   console.log('Map view: Resume workout clicked');
                                   resumeWorkout();
                                 }}
                                 className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105"
                                 title="Resume Workout"
                               >
                                 <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                                   <path d="M8 5v14l11-7z"/>
                                 </svg>
                               </button>
                             ) : (
                               <button
                                 onClick={() => {
                                   console.log('Map view: Pause workout clicked');
                                   pauseWorkout();
                                 }}
                                 className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105"
                                 title="Pause Workout"
                               >
                                 <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                                   <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
                                 </svg>
                               </button>
                             )}
                           </>
                         )}
                         <button
                           onClick={() => {
                             console.log('Map view: Previous step clicked');
                             setStepIndex((i) => clamp(i - 1, 0, totalSteps - 1));
                           }}
                           className="flex items-center justify-center w-12 h-12 rounded-2xl bg-white/20 text-white hover:bg-white/30 transition-all shadow-sm hover:shadow-md backdrop-blur-sm"
                           disabled={totalSteps === 0}
                           title="Previous Step"
                         >
                           <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                           </svg>
                         </button>
                         <button
                           onClick={() => {
                             console.log('Map view: Next step clicked');
                             setStepIndex((i) => clamp(i + 1, 0, totalSteps - 1));
                           }}
                           className="flex items-center justify-center w-12 h-12 rounded-2xl bg-white/20 text-white hover:bg-white/30 transition-all shadow-sm hover:shadow-md backdrop-blur-sm"
                           disabled={totalSteps === 0}
                           title="Next Step"
                         >
                           <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                           </svg>
                         </button>
                       </div>
                       
                       {/* Bottom Control Buttons */}
                       {running && (
                         <div className="flex flex-wrap items-center justify-center gap-4 pt-4 border-t border-white/20">
                           <button
                             onClick={() => {
                               console.log('Map view: Restart step clicked');
                               restartCurrentStep();
                             }}
                             className="flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500 text-white shadow-lg hover:bg-amber-600 hover:shadow-xl transition-all transform hover:scale-105"
                             title="Restart Step"
                           >
                             <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                               <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
                             </svg>
                           </button>
                           <button
                             onClick={() => {
                               console.log('Map view: Stop workout clicked');
                               stopWorkout();
                             }}
                             className="flex items-center justify-center w-16 h-16 rounded-2xl bg-red-500 text-white shadow-lg hover:bg-red-600 hover:shadow-xl transition-all transform hover:scale-105"
                             title="Stop Workout"
                           >
                             <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                               <path d="M6 6h12v12H6z"/>
                             </svg>
                           </button>
                         </div>
                       )}
                     </div>
                   </div>
                 </div>
               ) : (
                 /* Classic Display */
                 <div className="grid md:grid-cols-4 gap-6 items-start">
                   <div className="col-span-2 space-y-6">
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

                     {/* Current Step Pace and Live Pace */}
                     <div className="grid grid-cols-2 gap-4">
                       <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 text-center">
                         <div className="text-sm text-emerald-200 mb-2">Current Step Pace</div>
                         <div className="text-2xl tabular-nums font-bold text-white">
                           {currentStepPace ? formatPace(currentStepPace) : '-:--/km'}
                         </div>
                         <div className="text-xs text-emerald-200 mt-1">
                           {currentStepPace ? `${round2(currentStepPace * 3600)} km/h` :
                             running ? 'Calculating pace...' : 'Start workout to begin'}
                         </div>
                       </div>

                       <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 text-center">
                         <div className="text-sm text-emerald-200 mb-2">Live Pace</div>
                         <div className="text-2xl tabular-nums font-bold text-white">
                           {livePace ? formatPace(livePace) : '-:--/km'}
                         </div>
                         <div className="text-xs text-emerald-200 mt-1">
                           {livePace ? `${round2(livePace * 3600)} km/h` : gpsMode ? 'GPS updating...' : 'GPS disabled'}
                         </div>
                       </div>
                     </div>
                   </div>

                   <div className="bg-white/10 backdrop-blur-sm rounded-3xl p-6 space-y-4">
                     <div className="text-center">
                       <div className="text-sm text-emerald-200 mb-1">Workout distance</div>
                       <div className="text-4xl tabular-nums font-bold text-white">{displayDistance(coveredKm)}</div>
                     </div>
                     <div className="text-center">
                       <div className="text-sm text-emerald-200 mb-2">This step</div>
                       <div className="text-2xl tabular-nums font-bold text-white">{displayDistance(stepCoveredKm)}</div>
                     </div>
                     {!gpsMode && current?.mode === "distance" && (
                       <div className="text-xs text-amber-200 bg-amber-500/20 p-2 rounded-xl text-center">
                         GPS off: using time estimate instead of distance
                       </div>
                     )}
                   </div>

                   <div className="bg-white/10 backdrop-blur-sm rounded-3xl p-6 space-y-4">
                     <div className="text-center">
                       <div className="text-sm text-emerald-200 mb-1">Total time</div>
                       <div className="text-2xl tabular-nums font-bold text-white">
                         {running ? fmtMinSec(totalElapsedTime) : '0:00'}
                       </div>
                     </div>
                     <div className="text-center">
                       <div className="text-sm text-emerald-200 mb-1">Step time</div>
                       <div className="text-2xl tabular-nums font-bold text-white">
                         {running && stepStartTime ? fmtMinSec(stepElapsedTime) : '0:00'}
                       </div>
                     </div>
                   </div>
                 </div>
               )}

               {/* Workout Controls - Only show in classic mode */}
               {!useNewDisplay && (
                 <div className="pt-6 border-t border-white/20">
                   <div className="flex flex-wrap items-center justify-center gap-4 mb-4">
                     {!running ? (
                       <button
                         onClick={startWorkout}
                         className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105"
                         disabled={steps.length === 0}
                         title="Start Workout"
                       >
                         <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                           <path d="M8 5v14l11-7z"/>
                         </svg>
                       </button>
                     ) : (
                       <>
                         {paused ? (
                           <button
                             onClick={resumeWorkout}
                             className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105"
                             title="Resume Workout"
                           >
                             <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                               <path d="M8 5v14l11-7z"/>
                             </svg>
                           </button>
                         ) : (
                           <button
                             onClick={pauseWorkout}
                             className="flex items-center justify-center w-16 h-16 rounded-2xl bg-white text-emerald-600 shadow-lg hover:bg-emerald-50 hover:shadow-xl transition-all transform hover:scale-105"
                             title="Pause Workout"
                           >
                             <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                               <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
                             </svg>
                           </button>
                         )}
                       </>
                     )}
                     <button
                       onClick={() => setStepIndex((i) => clamp(i - 1, 0, totalSteps - 1))}
                       className="flex items-center justify-center w-12 h-12 rounded-2xl bg-white/20 text-white hover:bg-white/30 transition-all shadow-sm hover:shadow-md backdrop-blur-sm"
                       disabled={totalSteps === 0}
                       title="Previous Step"
                     >
                       <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                         <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                       </svg>
                     </button>
                     <button
                       onClick={() => setStepIndex((i) => clamp(i + 1, 0, totalSteps - 1))}
                       className="flex items-center justify-center w-12 h-12 rounded-2xl bg-white/20 text-white hover:bg-white/30 transition-all shadow-sm hover:shadow-md backdrop-blur-sm"
                       disabled={totalSteps === 0}
                       title="Next Step"
                     >
                       <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                         <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                       </svg>
                     </button>
                   </div>
                   
                   {/* Bottom Control Buttons */}
                   {running && (
                     <div className="flex flex-wrap items-center justify-center gap-4 pt-4 border-t border-white/10">
                       <button
                         onClick={restartCurrentStep}
                         className="flex items-center justify-center w-16 h-16 rounded-2xl bg-amber-500 text-white shadow-lg hover:bg-amber-600 hover:shadow-xl transition-all transform hover:scale-105"
                         title="Restart Step"
                       >
                         <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                           <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/>
                         </svg>
                       </button>
                       <button
                         onClick={stopWorkout}
                         className="flex items-center justify-center w-16 h-16 rounded-2xl bg-red-500 text-white shadow-lg hover:bg-red-600 hover:shadow-xl transition-all transform hover:scale-105"
                         title="Stop Workout"
                       >
                         <svg className="w-8 h-8" fill="currentColor" viewBox="0 0 24 24">
                           <path d="M6 6h12v12H6z"/>
                         </svg>
                       </button>
                     </div>
                   )}
                 </div>
               )}
             </div>
           ) : (
             <div className="text-center text-emerald-100 py-8 text-lg">No workout steps available.</div>
           )}
         </section>

         {/* Display Mode Switch */}
         <section className="bg-white rounded-3xl p-6 shadow-lg shadow-gray-100/50">
           <div className="flex items-center justify-center">
             <div className="flex items-center gap-4">
               <span className={`text-sm font-medium ${!useNewDisplay ? 'text-blue-600' : 'text-gray-400'}`}>
                 Classic View
               </span>
               <button
                 onClick={() => setUseNewDisplay(!useNewDisplay)}
                 className={`relative inline-flex h-8 w-16 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                   useNewDisplay ? 'bg-emerald-500' : 'bg-gray-200'
                 }`}
                 title={useNewDisplay ? "Switch to Classic View" : "Switch to Map View"}
               >
                 <span
                   className={`inline-block h-6 w-6 transform rounded-full bg-white transition-transform ${
                     useNewDisplay ? 'translate-x-8' : 'translate-x-1'
                   }`}
                 />
               </button>
               <span className={`text-sm font-medium ${useNewDisplay ? 'text-emerald-600' : 'text-gray-400'}`}>
                 Map View
               </span>
             </div>
           </div>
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
                 className={`flex items-center gap-4 p-4 rounded-2xl transition-all ${idx === stepIndex
                     ? 'bg-blue-50 border-l-4 border-blue-500 shadow-md'
                     : 'bg-gray-50 hover:bg-gray-100'
                   }`}
               >
                 <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold shadow-sm ${idx === stepIndex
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
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.447-.894L15 4m0 13V4m0 0L9 7" />
                   </svg>
                   <span>GPS Mode: {gpsMode ? "On" : "Off"}</span>
                 </div>
                 <div className="flex items-center gap-2 text-gray-600">
                   <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                   </svg>
                   <span>Background: {backgroundSupported ? "Supported" : "Not Supported"}</span>
                 </div>
                 {backgroundSupported && (
                   <div className="flex items-center gap-2 text-blue-600">
                     <svg className="w-4 h-4 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                     </svg>
                     <span>Background Sync Active</span>
                   </div>
                 )}
                 {isAppInBackground && running && (
                   <div className="flex items-center gap-2 text-amber-600">
                     <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                       <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                     </svg>
                     <span>Running in Background</span>
                   </div>
                 )}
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

               {/* Current Paces Display */}
               <div className="mt-4 p-3 bg-blue-50 rounded-2xl">
                 <div className="flex items-center gap-2 mb-2">
                   <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                   </svg>
                   <span className="text-sm font-medium text-blue-900">Using Paces:</span>
                 </div>
                 <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                   {Object.entries(paces).map(([paceName, paceValue]) => (
                     <div key={paceName} className="text-center">
                       <div className="text-xs text-blue-600 font-medium uppercase">{paceName}</div>
                       <div className="text-xs font-semibold text-blue-900">
                         {Math.floor(paceValue / 60)}:{(paceValue % 60).toString().padStart(2, '0')}/{units === 'km' ? 'km' : 'mi'}
                       </div>
                     </div>
                   ))}
                 </div>
               </div>
             </div>
             <div className="flex items-center gap-2">
               <Link
                 href="/test-timer"
                 className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-green-600 text-white text-sm hover:bg-green-700 transition-all shadow-lg hover:shadow-xl"
               >
                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                 </svg>
                 Test Timer
               </Link>
               <Link
                 href={`/workout/execute?name=${encodeURIComponent(name)}&dsl=${encodeURIComponent(dsl)}&paces=${encodeURIComponent(JSON.stringify(paces))}`}
                 className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-blue-600 text-white text-sm hover:bg-blue-700 transition-all shadow-lg hover:shadow-xl"
               >
                 <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                   <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                 </svg>
                 Refresh
               </Link>
             </div>
           </div>
         </section>
      </div>
    </div>
  );
}
