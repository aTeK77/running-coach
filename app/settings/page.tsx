'use client'
import React, { useCallback, useState } from "react";
import Link from "next/link";

// ===================== Types =====================
type PaceLabel = "easy" | "marathon" | "half" | "10k" | "5k" | "threshold" | "custom" | (string & {});

type Units = "km" | "mi";

type UserPaces = Record<PaceLabel, number>; // seconds per km internally

// ===================== Utilities =====================
const pad2 = (n: number) => n.toString().padStart(2, "0");
const fmtMinSec = (s: number) => {
  if (!isFinite(s)) return "-:--";
  const m = Math.floor(s / 60);
  const ss = Math.round(s % 60);
  return `${m}:${pad2(ss)}`;
};

// Race result -> pace (sec/km)
function racePaceSecPerKm(time: string, distanceKm = 5): number {
  const [m, s] = time.split(":").map(Number);
  const total = (m || 0) * 60 + (s || 0);
  return total / distanceKm;
}

export default function SettingsPage() {
  // Settings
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

  // Race inputs for autofill
  const [race5k, setRace5k] = useState("20:00");
  const [race10k, setRace10k] = useState("42:00");

  const applyRaceTimes = useCallback(() => {
    const p5 = racePaceSecPerKm(race5k, 5);
    const p10 = racePaceSecPerKm(race10k, 10);
    setPaces((prev) => ({ ...prev, "5k": Math.round(p5), "10k": Math.round(p10) }));
  }, [race5k, race10k]);

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-4">
        <Link href="/" className="text-blue-600 hover:text-blue-800">← Back to Home</Link>
        <h1 className="text-2xl md:text-3xl font-bold">⚙️ Settings</h1>
      </div>

      {/* Settings */}
      <section className="rounded-2xl p-6 border">
        <div className="space-y-6">
          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Units</h2>
            <div className="flex items-center gap-2">
              <label className="font-medium">Distance Units:</label>
              <select 
                value={units} 
                onChange={(e) => setUnits(e.target.value as Units)} 
                className="border rounded px-3 py-2"
              >
                <option value="km">Kilometers</option>
                <option value="mi">Miles</option>
              </select>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Pace Settings</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(paces).map(([label, sec]) => (
                <div key={label} className="flex items-center justify-between gap-3 border rounded-lg px-4 py-3">
                  <span className="capitalize font-medium">{label}</span>
                  <input
                    className="w-28 border rounded px-3 py-2 text-right font-mono"
                    value={fmtMinSec(sec)}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      // accept mm:ss
                      const m = v.match(/^(\d+):(\d{1,2})$/);
                      if (m) {
                        const total = parseInt(m[1]) * 60 + parseInt(m[2]);
                        setPaces((prev) => ({ ...prev, [label]: total }));
                      }
                    }}
                    placeholder="mm:ss"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-semibold">Race Time Calculator</h2>
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">5K time (mm:ss)</label>
                <input 
                  value={race5k} 
                  onChange={(e) => setRace5k(e.target.value)} 
                  className="border rounded px-3 py-2 w-28 font-mono" 
                  placeholder="20:00"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">10K time (mm:ss)</label>
                <input 
                  value={race10k} 
                  onChange={(e) => setRace10k(e.target.value)} 
                  className="border rounded px-3 py-2 w-28 font-mono" 
                  placeholder="42:00"
                />
              </div>
              <button 
                onClick={applyRaceTimes} 
                className="px-4 py-2 rounded-xl bg-blue-600 text-white shadow hover:bg-blue-700 transition-colors"
              >
                Auto-fill paces
              </button>
            </div>
            <p className="text-sm text-gray-600">
              Enter your race times above and click &quot;Auto-fill paces&quot; to automatically calculate your target paces.
            </p>
          </div>
        </div>
      </section>

      <footer className="text-xs text-gray-500 text-center">
        <p>Your pace settings are stored locally in your browser.</p>
      </footer>
    </div>
  );
} 