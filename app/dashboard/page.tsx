'use client';

import { useState, useEffect } from 'react';

interface Exercise {
  _id: string;
  name: string;
  description: string;
  category: string;
  difficulty: string;
  muscleGroups: string[];
}

interface Workout {
  _id: string;
  name: string;
  dsl: string;
  category: string;
  difficulty: string;
  estimatedDuration?: number;
  tags: string[];
}

export default function Dashboard() {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      
      // Fetch exercises
      const exercisesResponse = await fetch('/api/exercises');
      const exercisesData = await exercisesResponse.json();
      
      // Fetch workout templates
      const workoutsResponse = await fetch('/api/workouts?templates=true');
      const workoutsData = await workoutsResponse.json();
      
      if (exercisesData.success) {
        setExercises(exercisesData.data);
      }
      
      if (workoutsData.success) {
        setWorkouts(workoutsData.data);
      }
      
    } catch (err) {
      setError('Failed to fetch data');
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-xl">Loading database data...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-xl text-red-600">Error: {error}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Database Dashboard</h1>
        
        {/* Database Status */}
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 mb-8">
          <div className="flex items-center">
            <div className="w-3 h-3 bg-green-500 rounded-full mr-3"></div>
            <span className="text-green-800 font-medium">Database Connected Successfully</span>
          </div>
        </div>

        {/* Exercises Section */}
        <div className="bg-white rounded-lg shadow-md p-6 mb-8">
          <h2 className="text-2xl font-semibold text-gray-900 mb-4">
            Exercises ({exercises.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {exercises.map((exercise) => (
              <div key={exercise._id} className="border border-gray-200 rounded-lg p-4">
                <h3 className="font-semibold text-gray-900 mb-2">{exercise.name}</h3>
                <p className="text-gray-600 text-sm mb-3">{exercise.description}</p>
                <div className="flex flex-wrap gap-2">
                  <span className="px-2 py-1 bg-blue-100 text-blue-800 text-xs rounded-full">
                    {exercise.category}
                  </span>
                  <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded-full">
                    {exercise.difficulty}
                  </span>
                </div>
                <div className="mt-3">
                  <p className="text-xs text-gray-500">
                    Muscle Groups: {exercise.muscleGroups.join(', ')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Workouts Section */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-2xl font-semibold text-gray-900 mb-4">
            Workout Templates ({workouts.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workouts.map((workout) => (
              <div key={workout._id} className="border border-gray-200 rounded-lg p-4">
                <h3 className="font-semibold text-gray-900 mb-2">{workout.name}</h3>
                <p className="text-gray-600 text-sm mb-3 font-mono">{workout.dsl}</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  <span className="px-2 py-1 bg-purple-100 text-purple-800 text-xs rounded-full">
                    {workout.category}
                  </span>
                  <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded-full">
                    {workout.difficulty}
                  </span>

                  {workout.estimatedDuration && (
                    <span className="px-2 py-1 bg-orange-100 text-orange-800 text-xs rounded-full">
                      {workout.estimatedDuration} min
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {workout.tags.map((tag, index) => (
                    <span key={index} className="px-2 py-1 bg-gray-100 text-gray-600 text-xs rounded-full">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* API Test Section */}
        <div className="bg-white rounded-lg shadow-md p-6 mt-8">
          <h2 className="text-2xl font-semibold text-gray-900 mb-4">API Endpoints</h2>
          <div className="space-y-2 text-sm">
            <div className="flex items-center space-x-4">
              <span className="font-mono bg-gray-100 px-2 py-1 rounded">GET</span>
              <span className="font-mono text-blue-600">/api/test-db</span>
              <span className="text-gray-600">Test database connection</span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="font-mono bg-gray-100 px-2 py-1 rounded">GET</span>
              <span className="font-mono text-blue-600">/api/exercises</span>
              <span className="text-gray-600">Get all exercises</span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="font-mono bg-gray-100 px-2 py-1 rounded">GET</span>
              <span className="font-mono text-blue-600">/api/workouts?templates=true</span>
              <span className="text-gray-600">Get workout templates</span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="font-mono bg-green-100 px-2 py-1 rounded">POST</span>
              <span className="font-mono text-blue-600">/api/users</span>
              <span className="text-gray-600">Create new user</span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="font-mono bg-green-100 px-2 py-1 rounded">POST</span>
              <span className="font-mono text-blue-600">/api/exercises</span>
              <span className="text-gray-600">Create new exercise</span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="font-mono bg-green-100 px-2 py-1 rounded">POST</span>
              <span className="font-mono text-blue-600">/api/workouts</span>
              <span className="text-gray-600">Create new workout</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
