'use client'
import React, { useCallback, useState, useEffect } from "react";
import Link from "next/link";
import { useSession, signIn, signOut } from "next-auth/react";
import Header from "../../components/Header";

// ===================== Types =====================
type PaceLabel = "jogging" | "easy" | "marathon" | "half" | "10k" | "5k" | "threshold" | (string & {});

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
  const { data: session, status } = useSession();
  
  // Settings
  const [units, setUnits] = useState<Units>("km");
  const [paces, setPaces] = useState<UserPaces>({
    jogging: 360, // 6:00/km
    easy: 330, // 5:30/km
    "5k": 220, // 3:40/km
    "10k": 230,
    threshold: 240,
    marathon: 270,
    half: 255,
  });

  // Track input values separately from pace values
  const [paceInputs, setPaceInputs] = useState<Record<PaceLabel, string>>({
    jogging: "6:00",
    easy: "5:30",
    "5k": "3:40",
    "10k": "3:50",
    threshold: "4:00",
    marathon: "4:30",
    half: "4:15",
  });

  // Race inputs for autofill
  const [race5k, setRace5k] = useState("20:00");
  const [race10k, setRace10k] = useState("42:00");
  const [raceHalf, setRaceHalf] = useState("1:30:00");
  const [raceMarathon, setRaceMarathon] = useState("3:00:00");

  // Sound settings
  const [soundEnabled, setSoundEnabled] = useState<boolean | null>(null);
  const [soundVolume, setSoundVolume] = useState<number | null>(null);

  // Loading and saving states
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");

  // Load user settings from database
  useEffect(() => {
    if (session?.user?.id) {
      loadUserSettings();
    }
  }, [session?.user?.id]);

  const loadUserSettings = async () => {
    try {
      const response = await fetch('/api/users/me');
      if (response.ok) {
        const data = await response.json();
        if (data.success && data.data) {
          const user = data.data;
          console.log('Loaded user data:', user);
          console.log('Sound settings from DB:', { soundEnabled: user.soundEnabled, soundVolume: user.soundVolume });
          if (user.units) setUnits(user.units);
          if (user.paces) {
            setPaces(user.paces);
            // Initialize input values based on loaded paces
            const newInputs: Record<PaceLabel, string> = {} as Record<PaceLabel, string>;
            Object.entries(user.paces).forEach(([label, sec]) => {
              if (typeof sec === 'number') {
                newInputs[label as PaceLabel] = fmtMinSec(sec);
              }
            });
            setPaceInputs(newInputs);
          }
          if (user.soundEnabled !== undefined) {
            console.log('Setting soundEnabled to:', user.soundEnabled);
            setSoundEnabled(user.soundEnabled);
          } else {
            console.log('No soundEnabled in DB, setting default: true');
            setSoundEnabled(true);
          }
          if (user.soundVolume !== undefined) {
            console.log('Setting soundVolume to:', user.soundVolume);
            setSoundVolume(user.soundVolume);
          } else {
            console.log('No soundVolume in DB, setting default: 50');
            setSoundVolume(50);
          }
        }
      }
    } catch (error) {
      console.error('Failed to load user settings:', error);
    } finally {
      // setIsLoading(false); // This line was removed
    }
  };

  // Save user settings to database
  const saveUserSettings = async () => {
    if (!session?.user?.id) return;
    
    try {
      setIsSaving(true);
      setSaveMessage("");
      
      const saveData = { units, paces, soundEnabled, soundVolume };
      console.log('Saving user settings:', saveData);
      
      const response = await fetch('/api/users/me', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(saveData),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setSaveMessage("Settings saved successfully!");
          setTimeout(() => setSaveMessage(""), 3000);
        } else {
          setSaveMessage("Failed to save settings");
        }
      } else {
        setSaveMessage("Failed to save settings");
      }
    } catch (error) {
      console.error('Failed to save user settings:', error);
      setSaveMessage("Failed to save settings");
    } finally {
      setIsSaving(false);
    }
  };

  const applyRaceTimes = useCallback(() => {
    const p5 = racePaceSecPerKm(race5k, 5);
    const p10 = racePaceSecPerKm(race10k, 10);
    const pHalf = racePaceSecPerKm(raceHalf, 21.1);
    const pMarathon = racePaceSecPerKm(raceMarathon, 42.2);
    
    setPaces((prev) => ({ 
      ...prev, 
      "5k": Math.round(p5), 
      "10k": Math.round(p10),
      "half": Math.round(pHalf),
      "marathon": Math.round(pMarathon)
    }));
    
    // Also update the input values
    setPaceInputs(prev => ({
      ...prev,
      "5k": fmtMinSec(Math.round(p5)),
      "10k": fmtMinSec(Math.round(p10)),
      "half": fmtMinSec(Math.round(pHalf)),
      "marathon": fmtMinSec(Math.round(pMarathon))
    }));
  }, [race5k, race10k, raceHalf, raceMarathon]);

  // Handle pace input change with better parsing
  const handlePaceChange = (label: PaceLabel, value: string) => {
    // Update the input value immediately for responsive UI
    setPaceInputs(prev => ({ ...prev, [label]: value }));
    
    const trimmedValue = value.trim();
    
    // Handle mm:ss format - improved regex to be more flexible
    const mmssMatch = trimmedValue.match(/^(\d{1,2}):(\d{1,2})$/);
    if (mmssMatch) {
      const minutes = parseInt(mmssMatch[1], 10);
      const seconds = parseInt(mmssMatch[2], 10);
      
      // Validate ranges
      if (minutes >= 0 && minutes < 60 && seconds >= 0 && seconds < 60) {
        const totalSeconds = minutes * 60 + seconds;
        setPaces(prev => ({ ...prev, [label]: totalSeconds }));
        return;
      }
    }
    
    // Handle just seconds (fallback)
    const secondsOnly = parseInt(trimmedValue, 10);
    if (!isNaN(secondsOnly) && secondsOnly >= 0) {
      setPaces(prev => ({ ...prev, [label]: secondsOnly }));
    }
  };

  // Handle pace input blur - ensure proper formatting when user leaves the field
  const handlePaceBlur = (label: PaceLabel) => {
    const inputValue = paceInputs[label];
    const trimmedValue = inputValue.trim();
    
    // If the input is empty or invalid, reset to current pace value
    if (!trimmedValue) {
      setPaceInputs(prev => ({ ...prev, [label]: fmtMinSec(paces[label]) }));
      return;
    }
    
    // Try to parse the input
    const mmssMatch = trimmedValue.match(/^(\d{1,2}):(\d{1,2})$/);
    if (mmssMatch) {
      const minutes = parseInt(mmssMatch[1], 10);
      const seconds = parseInt(mmssMatch[2], 10);
      
      if (minutes >= 0 && minutes < 60 && seconds >= 0 && seconds < 60) {
        const totalSeconds = minutes * 60 + seconds;
        setPaces(prev => ({ ...prev, [label]: totalSeconds }));
        // Update input to show formatted value
        setPaceInputs(prev => ({ ...prev, [label]: fmtMinSec(totalSeconds) }));
        return;
      }
    }
    
    // If parsing failed, try to interpret as just seconds
    const secondsOnly = parseInt(trimmedValue, 10);
    if (!isNaN(secondsOnly) && secondsOnly >= 0) {
      setPaces(prev => ({ ...prev, [label]: secondsOnly }));
      // Update input to show formatted value
      setPaceInputs(prev => ({ ...prev, [label]: fmtMinSec(secondsOnly) }));
      return;
    }
    
    // If all parsing failed, reset to current pace value
    setPaceInputs(prev => ({ ...prev, [label]: fmtMinSec(paces[label]) }));
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      <Header title="Settings" showSettings={false} backLink="/" />

      <div className="max-w-4xl mx-auto px-4 pb-8 space-y-6">
        {/* Google Login Section */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-blue-100/50">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center">
              <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900">Account</h2>
          </div>
          
          {status === "loading" ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-6 h-6 border-2 border-gray-300 border-t-blue-600 rounded-full animate-spin"></div>
            </div>
          ) : session ? (
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 bg-blue-50 rounded-2xl">
                {session.user?.profilePicture ? (
                  <img 
                    src={session.user.profilePicture} 
                    alt="Profile" 
                    className="w-12 h-12 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-gradient-to-r from-blue-500 to-purple-600 flex items-center justify-center">
                    <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                )}
                <div className="flex-1">
                  <h3 className="font-semibold text-gray-900">
                    {session.user?.firstName && session.user?.lastName 
                      ? `${session.user.firstName} ${session.user.lastName}`
                      : session.user?.name || 'User'
                    }
                  </h3>
                  <p className="text-sm text-gray-600">{session.user?.email}</p>
                </div>
                <button
                  onClick={() => signOut()}
                  className="px-4 py-2 rounded-2xl bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                >
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="text-center py-4">
                <p className="text-gray-600 mb-4">Sign in with Google to sync your workout data across devices</p>
                <button
                  onClick={() => signIn('google')}
                  className="inline-flex items-center gap-3 px-6 py-3 rounded-2xl bg-white border-2 border-gray-200 hover:border-gray-300 hover:shadow-md transition-all"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  <span className="text-gray-700 font-medium">Sign in with Google</span>
                </button>
              </div>
              <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-2xl text-blue-700 text-sm">
                <svg className="w-5 h-5 text-blue-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Sign in to save your settings and workout data to the cloud.</span>
              </div>
            </div>
          )}
        </section>

        {/* Pace Settings */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-purple-100/50">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center">
                <svg className="w-5 h-5 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h2 className="text-xl font-semibold text-gray-900">Pace Settings</h2>
            </div>
            
            {session?.user?.id && (
              <button
                onClick={saveUserSettings}
                disabled={isSaving}
                className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {isSaving ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                )}
                {isSaving ? 'Saving...' : 'Save Settings'}
              </button>
            )}
          </div>
          
          {saveMessage && (
            <div className={`mb-4 p-3 rounded-2xl text-sm ${
              saveMessage.includes('successfully') 
                ? 'bg-green-50 text-green-700' 
                : 'bg-red-50 text-red-700'
            }`}>
              {saveMessage}
            </div>
          )}
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.entries(paces).map(([label, _sec]) => (
              <div key={label} className="flex items-center justify-between gap-3 bg-gray-50 rounded-2xl px-4 py-3 hover:bg-gray-100 transition-colors">
                <div className="flex items-center gap-2">
                  <div className={`w-3 h-3 rounded-full ${
                    label === 'jogging' ? 'bg-gray-500' :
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
                  value={paceInputs[label as PaceLabel]}
                  onChange={(e) => handlePaceChange(label as PaceLabel, e.target.value)}
                  onBlur={() => handlePaceBlur(label as PaceLabel)}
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
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Half Marathon time (mm:ss)</label>
                <div className="relative">
                  <input 
                    value={raceHalf} 
                    onChange={(e) => setRaceHalf(e.target.value)} 
                    className="bg-gray-50 border-0 rounded-2xl px-4 py-3 w-32 font-mono text-gray-900 placeholder-gray-500 focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all" 
                    placeholder="1:30:00"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Marathon time (mm:ss)</label>
                <div className="relative">
                  <input 
                    value={raceMarathon} 
                    onChange={(e) => setRaceMarathon(e.target.value)} 
                    className="bg-gray-50 border-0 rounded-2xl px-4 py-3 w-32 font-mono text-gray-900 placeholder-gray-500 focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all" 
                    placeholder="3:00:00"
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

        {/* Sound Settings */}
        <section className="bg-white rounded-3xl p-6 shadow-lg shadow-orange-100/50">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center">
                <svg className="w-5 h-5 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                </svg>
              </div>
              <h2 className="text-xl font-semibold text-gray-900">Sound Settings</h2>
            </div>
            
            {session?.user?.id && (
              <button
                onClick={saveUserSettings}
                disabled={isSaving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all text-sm"
              >
                {isSaving ? (
                  <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                )}
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            )}
          </div>
          
          {saveMessage && (
            <div className={`mb-4 p-3 rounded-2xl text-sm ${
              saveMessage.includes('successfully') 
                ? 'bg-green-50 text-green-700' 
                : 'bg-red-50 text-red-700'
            }`}>
              {saveMessage}
            </div>
          )}
          
          <div className="space-y-4">
            {/* Loading State */}
            {soundEnabled === null && (
              <div className="flex items-center justify-center py-4">
                <div className="w-5 h-5 border-2 border-orange-300 border-t-orange-600 rounded-full animate-spin"></div>
                <span className="ml-2 text-sm text-gray-500">Loading sound settings...</span>
              </div>
            )}
            
            {/* Sound Enable/Disable Toggle */}
            <div className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl hover:bg-gray-100 transition-colors">
              <div className="flex items-center gap-3">
                <div className={`w-3 h-3 rounded-full ${soundEnabled === null ? 'bg-gray-300' : soundEnabled ? 'bg-green-500' : 'bg-gray-400'}`}></div>
                <span className="font-medium text-gray-900">Sound Notifications</span>
              </div>
              <button
                onClick={() => setSoundEnabled(!soundEnabled)}
                disabled={soundEnabled === null}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  soundEnabled === null ? 'bg-gray-200 cursor-not-allowed' :
                  soundEnabled ? 'bg-orange-600' : 'bg-gray-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    soundEnabled === null ? 'translate-x-1' :
                    soundEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Volume Control */}
            <div className="p-4 bg-gray-50 rounded-2xl">
              <div className="flex items-center justify-between mb-3">
                <span className="font-medium text-gray-900">Volume</span>
                <span className="text-sm text-gray-600">
                  {soundVolume === null ? '...' : `${soundVolume}%`}
                </span>
              </div>
              <div className="relative">
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={soundVolume || 50}
                  onChange={(e) => setSoundVolume(Number(e.target.value))}
                  disabled={!soundEnabled || soundEnabled === null}
                  className={`w-full h-2 rounded-lg appearance-none cursor-pointer ${
                    soundEnabled === null || !soundEnabled
                      ? 'bg-gray-200 cursor-not-allowed' 
                      : 'bg-orange-200 slider-orange' 
                  }`}
                  style={{
                    background: soundEnabled && soundEnabled !== null
                      ? `linear-gradient(to right, #ea580c 0%, #ea580c ${soundVolume || 50}%, #fed7aa ${soundVolume || 50}%, #fed7aa 100%)`
                      : undefined
                  }}
                />
                <div className="flex justify-between text-xs text-gray-500 mt-1">
                  <span>0%</span>
                  <span>100%</span>
                </div>
              </div>
            </div>

            {/* Sound Preview */}
            {soundEnabled && soundVolume !== null && (
              <div className="flex items-center gap-2 p-3 bg-orange-50 rounded-2xl text-orange-700 text-sm">
                <svg className="w-5 h-5 text-orange-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>Sound notifications will play at {soundVolume}% volume during workouts.</span>
              </div>
            )}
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
          <p className="text-gray-600">
            {session?.user?.id 
              ? "Your pace settings are automatically saved to the cloud and synced across devices."
              : "Your pace settings are stored locally in your browser for privacy and convenience."
            }
          </p>
        </section>
      </div>
    </div>
  );
} 