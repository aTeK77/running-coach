import connectDB from '../lib/mongodb';
import { Exercise, RunningWorkout } from '../models';

async function seedDatabase() {
  try {
    await connectDB();
    console.log('Connected to database');

    // Sample exercises
    const exercises = [
      {
        name: 'Running',
        description: 'Cardio exercise for endurance and cardiovascular health',
        category: 'cardio',
        muscleGroups: ['legs', 'cardiovascular'],
        difficulty: 'beginner',
        equipment: ['running shoes'],
        instructions: [
          'Start with a 5-minute warm-up walk',
          'Maintain good posture with shoulders relaxed',
          'Land midfoot and roll forward',
          'Keep arms at 90-degree angle'
        ],
        tips: [
          'Breathe rhythmically',
          'Start slow and build up gradually',
          'Stay hydrated',
          'Listen to your body'
        ],
        caloriesPerMinute: 10
      },
      {
        name: 'Push-ups',
        description: 'Bodyweight exercise for upper body strength',
        category: 'strength',
        muscleGroups: ['chest', 'shoulders', 'triceps'],
        difficulty: 'beginner',
        equipment: [],
        instructions: [
          'Start in plank position',
          'Lower body until chest nearly touches ground',
          'Push back up to starting position',
          'Keep body in straight line'
        ],
        tips: [
          'Keep core engaged',
          'Breathe steadily',
          'Start with modified push-ups if needed',
          'Focus on form over quantity'
        ],
        caloriesPerMinute: 8
      },
      {
        name: 'Squats',
        description: 'Lower body strength exercise',
        category: 'strength',
        muscleGroups: ['quadriceps', 'glutes', 'hamstrings'],
        difficulty: 'beginner',
        equipment: [],
        instructions: [
          'Stand with feet shoulder-width apart',
          'Lower body as if sitting back into a chair',
          'Keep knees behind toes',
          'Return to standing position'
        ],
        tips: [
          'Keep chest up',
          'Weight in heels',
          'Go as low as comfortable',
          'Maintain good posture'
        ],
        caloriesPerMinute: 6
      },
      {
        name: 'Jumping Jacks',
        description: 'Full body cardio exercise',
        category: 'cardio',
        muscleGroups: ['full body', 'cardiovascular'],
        difficulty: 'beginner',
        equipment: [],
        instructions: [
          'Start standing with arms at sides',
          'Jump feet apart while raising arms overhead',
          'Jump back to starting position',
          'Repeat continuously'
        ],
        tips: [
          'Land softly',
          'Keep core engaged',
          'Maintain rhythm',
          'Modify intensity as needed'
        ],
        caloriesPerMinute: 12
      }
    ];

    // Clear existing exercises
    await Exercise.deleteMany({});
    console.log('Cleared existing exercises');

    // Insert exercises
    const createdExercises = await Exercise.insertMany(exercises);
    console.log(`Created ${createdExercises.length} exercises`);

    // Sample running workout templates
    const runningWorkoutTemplates = [
      {
        name: 'Beginner 5K Training',
        dsl: '10 min @ easy, 2 km @ 5k, 6 min @ 5k, 4 x (1 km @ 10k, 90s @ rest), 8 min @ easy',
        userId: null, // Template workouts don't belong to specific users
        category: 'cardio',
        difficulty: 'beginner',
        estimatedDuration: 45,
        isTemplate: true,
        tags: ['running', 'cardio', 'beginner', '5k', 'intervals']
      },
      {
        name: 'Threshold Workout',
        dsl: '1 mi @ threshold, 3 x (2 min @ 5k, 1 min rest), 10 min @ easy',
        userId: null,
        category: 'cardio',
        difficulty: 'intermediate',
        estimatedDuration: 35,
        isTemplate: true,
        tags: ['running', 'cardio', 'intermediate', 'threshold', 'tempo']
      },
      {
        name: 'Long Run',
        dsl: '30 min @ easy, 20 min @ marathon, 10 min @ easy',
        userId: null,
        category: 'cardio',
        difficulty: 'beginner',
        estimatedDuration: 60,
        isTemplate: true,
        tags: ['running', 'cardio', 'beginner', 'endurance', 'long-run']
      }
    ];

    // Clear existing running workout templates
    await RunningWorkout.deleteMany({ isTemplate: true });
    console.log('Cleared existing running workout templates');

    // Insert running workout templates
    const createdRunningWorkouts = await RunningWorkout.insertMany(runningWorkoutTemplates);
    console.log(`Created ${createdRunningWorkouts.length} running workout templates`);

    console.log('Database seeded successfully!');
    process.exit(0);
  } catch (error) {
    console.error('Error seeding database:', error);
    process.exit(1);
  }
}

seedDatabase();
