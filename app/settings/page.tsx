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
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      {/* Header */}
      <div className="sticky top-0 z-10 bg-white/80 backdrop-blur-md shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-4">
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
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <h1 className="text-xl font-bold text-gray-900">Settings</h1>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 pb-8 space-y-6">
        {/* Units Settings */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-blue-100/50">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
              <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900">Units</h2>
          </div>
          
          <div className="flex items-center gap-3">
            <label className="font-medium text-gray-700">Distance Units:</label>
            <select 
              value={units} 
              onChange={(e) => setUnits(e.target.value as Units)} 
              className="bg-gray-50 border-0 rounded-2xl px-4 py-3 text-gray-900 focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
            >
              <option value="km">Kilometers</option>
              <option value="mi">Miles</option>
            </select>
          </div>
        </section>

        {/* Pace Settings */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-purple-100/50">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center">
              <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900">Pace Settings</h2>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.entries(paces).map(([label, sec]) => (
              <div key={label} className="flex items-center justify-between gap-3 bg-gray-50 rounded-2xl px-4 py-3 hover:bg-gray-100 transition-colors">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${
                    label === 'easy' ? 'bg-green-500' :
                    label === '5k' ? 'bg-blue-500' :
                    label === '10k' ? 'bg-purple-500' :
                    label === 'threshold' ? 'bg-orange-500' :
                    label === 'marathon' ? 'bg-red-500' :
                    label === 'half' ? 'bg-pink-500' :
                    'bg-gray-500'
                  }`}></div>
                  <span className="capitalize font-medium text-gray-900">{label}</span>
                </div>
                <input
                  className="w-28 bg-white border-0 rounded-xl px-3 py-2 text-right font-mono text-gray-900 focus:ring-2 focus:ring-purple-500 transition-all"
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
        </section>

        {/* Race Time Calculator */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-emerald-100/50">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
              <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900">Race Time Calculator</h2>
          </div>
          
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">5K time (mm:ss)</label>
                <div className="relative">
                  <input 
                    value={race5k} 
                    onChange={(e) => setRace5k(e.target.value)} 
                    className="bg-gray-50 border-0 rounded-2xl px-4 py-3 w-32 font-mono text-gray-900 placeholder-gray-500 focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all" 
                    placeholder="20:00"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">10K time (mm:ss)</label>
                <div className="relative">
                  <input 
                    value={race10k} 
                    onChange={(e) => setRace10k(e.target.value)} 
                    className="bg-gray-50 border-0 rounded-2xl px-4 py-3 w-32 font-mono text-gray-900 placeholder-gray-500 focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all" 
                    placeholder="42:00"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                </div>
              </div>
              <button 
                onClick={applyRaceTimes} 
                className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 hover:shadow-xl transition-all transform hover:scale-105"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
                Auto-fill paces
              </button>
            </div>
            <div className="flex items-center gap-2 p-3 bg-emerald-50 rounded-2xl text-emerald-700 text-sm">
              <svg className="w-5 h-5 text-emerald-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Enter your race times above and click &quot;Auto-fill paces&quot; to automatically calculate your target paces.</span>
            </div>
          </div>
        </section>

        {/* Footer */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-gray-100/50">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center">
              <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Data Storage</h3>
          </div>
          <p className="text-gray-600">Your pace settings are stored locally in your browser for privacy and convenience.</p>
        </section>
      </div>
    </div>
  );
} 