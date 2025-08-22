'use client'
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';

export default function TestTimerPage() {
  const [running, setRunning] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);

  const steps = [
    { name: "5 min easy", duration: 300 },
    { name: "2 min rest", duration: 120 },
    { name: "3 min 5k pace", duration: 180 }
  ];

  const startWorkout = () => {
    console.log('Starting test workout...');
    setRunning(true);
    setStepIndex(0);
    
    // Set initial remaining time for the first step to trigger timer immediately
    const firstStep = steps[0];
    if (firstStep) {
      setRemainingSec(firstStep.duration);
    } else {
      setRemainingSec(null);
    }
  };

  const stopWorkout = () => {
    console.log('Stopping test workout...');
    setRunning(false);
    setRemainingSec(null);
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (startTimeRef.current) {
      startTimeRef.current = null;
    }
  };

  // Timer effect
  useEffect(() => {
    console.log('Timer effect running:', { running, stepIndex, hasTimer: !!timerRef.current });
    
    if (!running) return;
    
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
      name: current.name,
      duration: current.duration,
      remainingSec
    });

    const dur = current.duration;
    
    // Start the timer from now with the full duration
    startTimeRef.current = Date.now();
    setRemainingSec(dur);
    
    timerRef.current = window.setInterval(() => {
      if (!startTimeRef.current) return;
      
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
      const remain = Math.max(0, Math.round(dur - elapsed));
      setRemainingSec(remain);
      
      // Debug logging every few seconds
      if (elapsed % 5 === 0) {
        console.log('Timer tick:', { elapsed, remain, stepIndex });
      }
      
      if (elapsed >= dur) {
        console.log('Step completed, advancing to next step');
        window.clearInterval(timerRef.current!);
        timerRef.current = null;
        startTimeRef.current = null;
        
        // Advance to next step
        setStepIndex((idx) => {
          const next = idx + 1;
          if (next >= steps.length) {
            console.log('Workout complete');
            setRunning(false);
            return idx;
          }
          return next;
        });
      }
    }, 250);

    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      startTimeRef.current = null;
    };
  }, [running, stepIndex, steps]);

  const current = steps[stepIndex];

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50 p-8">
      <div className="max-w-2xl mx-auto">
        <div className="mb-8">
          <Link href="/workout" className="text-blue-600 hover:text-blue-800">
            ← Back to Workout
          </Link>
        </div>
        
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Timer Test</h1>
        
        <div className="bg-white rounded-3xl p-8 shadow-lg">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-semibold text-gray-800 mb-4">
              {current ? current.name : 'No step'}
            </h2>
            
            <div className="text-6xl font-bold text-blue-600 mb-4">
              {remainingSec !== null ? `${Math.floor(remainingSec / 60)}:${(remainingSec % 60).toString().padStart(2, '0')}` : '--:--'}
            </div>
            
            <div className="text-sm text-gray-600">
              Step {stepIndex + 1} of {steps.length}
            </div>
          </div>
          
          <div className="flex justify-center gap-4">
            {!running ? (
              <button
                onClick={startWorkout}
                className="px-8 py-3 bg-green-600 text-white rounded-2xl hover:bg-green-700 transition-colors"
              >
                Start Workout
              </button>
            ) : (
              <button
                onClick={stopWorkout}
                className="px-8 py-3 bg-red-600 text-white rounded-2xl hover:bg-red-700 transition-colors"
              >
                Stop Workout
              </button>
            )}
          </div>
          
          <div className="mt-8 p-4 bg-gray-50 rounded-2xl">
            <h3 className="font-semibold text-gray-800 mb-2">Debug Info:</h3>
            <div className="text-sm text-gray-600 space-y-1">
              <div>Running: {running.toString()}</div>
              <div>Step Index: {stepIndex}</div>
              <div>Remaining Sec: {remainingSec}</div>
              <div>Has Timer: {!!timerRef.current}</div>
              <div>Has Start Time: {!!startTimeRef.current}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
