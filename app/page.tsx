'use client'
import React from "react";
import Link from "next/link";

export default function RunningCoachApp() {
  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-6">
      <h1 className="text-2xl md:text-3xl font-bold">🏃‍♂️ Running Coach</h1>

      {/* Navigation */}
      <section className="grid md:grid-cols-2 gap-6">
        <Link href="/settings" className="block p-6 border rounded-2xl hover:border-blue-300 hover:shadow-md transition-all">
          <div className="text-center space-y-3">
            <div className="text-4xl">⚙️</div>
            <h2 className="text-xl font-semibold">Settings</h2>
            <p className="text-gray-600">Configure your pace targets, units, and race times</p>
          </div>
        </Link>

        <Link href="/workout" className="block p-6 border rounded-2xl hover:border-green-300 hover:shadow-md transition-all">
          <div className="text-center space-y-3">
            <div className="text-4xl">🏃‍♂️</div>
            <h2 className="text-xl font-semibold">Workout</h2>
            <p className="text-gray-600">Create and execute structured running workouts</p>
          </div>
        </Link>
      </section>

      {/* Welcome */}
      <section className="rounded-2xl p-6 border bg-gradient-to-r from-blue-50 to-green-50">
        <h2 className="text-xl font-semibold mb-3">Welcome to Running Coach</h2>
        <p className="text-gray-700 mb-4">
          Your personal running coach for structured workouts and pace training. Use the navigation cards above to:
        </p>
        <ul className="list-disc pl-6 space-y-1 text-gray-600">
          <li><strong>Settings:</strong> Set your target paces, choose units, and calculate paces from race times</li>
          <li><strong>Workout:</strong> Create custom workouts using our DSL and track your progress with GPS</li>
        </ul>
      </section>

      <footer className="text-xs text-gray-500 text-center">
        <p>Running Coach - Your personal running companion</p>
      </footer>
    </div>
  );
}
