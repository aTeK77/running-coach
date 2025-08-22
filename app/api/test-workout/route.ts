import { NextResponse } from 'next/server';

export async function GET() {
  // Simple test workout with time-based intervals
  const testWorkout = {
    name: "Timer Test Workout",
    dsl: "5 min @ easy, 2 min rest, 3 min @ 5k",
    paces: {
      easy: 330,
      "5k": 220,
      "10k": 230,
      threshold: 240,
      marathon: 270,
      half: 255,
      jogging: 260
    }
  };

  return NextResponse.json({
    success: true,
    data: testWorkout
  });
}
