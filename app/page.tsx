'use client'
import React, { useEffect, useState } from "react";
import Link from "next/link";

interface SavedWorkoutEntry {
  id: string;
  name: string;
  dsl: string;
  units: 'km' | 'mi';
  createdAt: number;
}

export default function WorkoutsListPage() {
  const [workouts, setWorkouts] = useState<SavedWorkoutEntry[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('createdWorkouts');
      const list: SavedWorkoutEntry[] = raw ? JSON.parse(raw) : [];
      setWorkouts(Array.isArray(list) ? list : []);
    } catch {
      setWorkouts([]);
    }
  }, []);

  const deleteWorkout = (id: string) => {
    const updated = workouts.filter(w => w.id !== id);
    setWorkouts(updated);
    localStorage.setItem('createdWorkouts', JSON.stringify(updated));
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
                <h1 className="text-xl font-bold text-gray-900">Your Workouts</h1>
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
        {workouts.length === 0 ? (
          <section className="bg-white rounded-3xl p-6 shadow-lg shadow-blue-100/50 text-center">
            <div className="text-5xl mb-3">📭</div>
            <h2 className="text-xl font-semibold mb-2">No workouts yet</h2>
            <p className="text-gray-600 mb-4">Create your first workout to get started.</p>
            <Link href="/workout" className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 hover:shadow-xl transition-all">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v8m4-4H8" />
              </svg>
              Create Workout
            </Link>
          </section>
        ) : (
          <section className="bg-white rounded-3xl p-6 shadow-lg shadow-blue-100/50">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-semibold text-gray-900">Saved Workouts</h2>
              <Link href="/workout" className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-600 text-white text-sm hover:bg-emerald-700 transition-all shadow-lg hover:shadow-xl">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v8m4-4H8" />
                </svg>
                New Workout
              </Link>
            </div>
            <div className="space-y-3">
              {workouts.map((w) => (
                <div key={w.id} className="flex items-center gap-4 p-4 bg-gray-50 rounded-2xl hover:bg-gray-100 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-gray-900 truncate">{w.name}</div>
                    <div className="text-sm text-gray-600 mt-1">{new Date(w.createdAt).toLocaleString()} • Units: {w.units}</div>
                  </div>
                  <Link 
                    href={`/workout/execute?name=${encodeURIComponent(w.name)}&dsl=${encodeURIComponent(w.dsl)}&units=${w.units}`}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-600 text-white text-sm hover:bg-emerald-700 transition-all shadow"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.828 14.828a4 4 0 01-5.656 0M9 10h1m4 0h1m-6 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Start
                  </Link>
                  <button onClick={() => deleteWorkout(w.id)} className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-gray-200 hover:bg-gray-300 text-gray-800 text-sm transition-all">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}


