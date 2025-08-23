import connectDB from './mongodb';
import { User, Exercise, RunningWorkout, WorkoutSession } from '../models';

// Define proper types for user data
interface UserData {
  email: string;
  firstName?: string;
  lastName?: string;
  profilePicture?: string;
  googleId?: string;
  fitnessLevel?: string;
  goals?: string[];
  units?: string;
  paces?: Record<string, number>;
  soundEnabled?: boolean;
  soundVolume?: number;
}

// Define proper types for Google profile
interface GoogleProfile {
  email: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  sub: string;
}

// Define proper types for exercise data
interface ExerciseData {
  name: string;
  category: string;
  difficulty: string;
  description?: string;
  instructions?: string[];
  equipment?: string[];
  muscleGroups?: string[];
}

// Define proper types for workout steps
interface WorkoutStep {
  idx: number;
  mode: 'time' | 'distance' | 'rest';
  durationSec?: number;
  targetDistanceKm?: number;
  text: string;
  pace?: string;
  targetPace?: string;
}

// Define proper types for workout data
interface WorkoutData {
  name: string;
  description?: string;
  steps: WorkoutStep[];
  userId?: string;
  isPublic?: boolean;
  tags?: string[];
}

// Define proper types for workout session data
interface WorkoutSessionData {
  workoutId: string;
  userId: string;
  startTime: Date;
  endTime?: Date;
  steps: WorkoutStep[];
  totalDistance?: number;
  totalTime?: number;
  averagePace?: number;
  caloriesBurned?: number;
  notes?: string;
}

// User operations
export async function createUser(userData: UserData) {
  await connectDB();
  const user = new User(userData);
  return await user.save();
}

export async function findOrCreateGoogleUser(googleProfile: GoogleProfile) {
  await connectDB();
  
  let user = await User.findOne({ email: googleProfile.email });
  
  if (!user) {
    user = new User({
      email: googleProfile.email,
      firstName: googleProfile.given_name,
      lastName: googleProfile.family_name,
      profilePicture: googleProfile.picture,
      googleId: googleProfile.sub,
      fitnessLevel: 'beginner',
      goals: [],
      // Default pace settings
      units: 'km',
      paces: {
        easy: 330, // 5:30/km
        '5k': 220, // 3:40/km
        '10k': 230, // 3:50/km
        threshold: 240, // 4:00/km
        marathon: 270, // 4:30/km
        half: 255, // 4:15/km
        jogging: 260, // 4:20/km
      },
      // Default sound settings
      soundEnabled: true,
      soundVolume: 50,
    });
    await user.save();
  } else {
    // Update existing user with Google data
    user.profilePicture = googleProfile.picture;
    user.googleId = googleProfile.sub;
    if (googleProfile.given_name) user.firstName = googleProfile.given_name;
    if (googleProfile.family_name) user.lastName = googleProfile.family_name;
    
    // Ensure pace settings exist for existing users
    if (!user.paces) {
      user.paces = {
        easy: 330,
        '5k': 220,
        '10k': 230,
        threshold: 240,
        marathon: 270,
        half: 255,
        jogging: 260,
      };
    }
    if (!user.units) {
      user.units = 'km';
    }
    
    await user.save();
  }
  
  return user;
}

export async function findUserByEmail(email: string) {
  await connectDB();
  return await User.findOne({ email });
}

export async function findUserById(id: string) {
  await connectDB();
  return await User.findById(id);
}

export async function updateUserSettings(userId: string, updateData: Partial<UserData>) {
  await connectDB();
  console.log('updateUserSettings called with:', { userId, updateData });
  
  const result = await User.findByIdAndUpdate(
    userId, 
    updateData, 
    { new: true, runValidators: true }
  );
  
  console.log('updateUserSettings result:', result);
  return result;
}

// Exercise operations
export async function createExercise(exerciseData: ExerciseData) {
  await connectDB();
  const exercise = new Exercise(exerciseData);
  return await exercise.save();
}

export async function findExercisesByCategory(category: string) {
  await connectDB();
  return await Exercise.find({ category });
}

export async function findExercisesByDifficulty(difficulty: string) {
  await connectDB();
  return await Exercise.find({ difficulty });
}

export async function searchExercises(query: string) {
  await connectDB();
  return await Exercise.find({
    $or: [
      { name: { $regex: query, $options: 'i' } },
      { description: { $regex: query, $options: 'i' } },
      { muscleGroups: { $in: [new RegExp(query, 'i')] } }
    ]
  });
}

// Workout operations
export async function createRunningWorkout(workoutData: WorkoutData) {
  await connectDB();
  const workout = new RunningWorkout(workoutData);
  return await workout.save();
}

export async function findRunningWorkoutsByUser(userId: string) {
  await connectDB();
  console.log('findRunningWorkoutsByUser - userId:', userId, 'type:', typeof userId);
  
  // First try to find workouts with the exact userId (for new workouts with MongoDB IDs)
  let workouts = await RunningWorkout.find({ userId });
  
  // If no workouts found and userId looks like a Google OAuth ID (long numeric string),
  // try to find the user by Google ID and then find workouts by their MongoDB ID
  if (workouts.length === 0 && userId.length > 20 && /^\d+$/.test(userId)) {
    console.log('No workouts found with userId, trying to find user by Google ID:', userId);
    const user = await User.findOne({ googleId: userId });
    if (user) {
      console.log('Found user by Google ID, searching workouts with MongoDB ID:', user._id);
      workouts = await RunningWorkout.find({ userId: user._id });
    }
  }
  
  return workouts;
}

export async function findRunningWorkoutTemplates() {
  await connectDB();
  return await RunningWorkout.find({ isTemplate: true });
}

export async function findRunningWorkoutById(id: string) {
  await connectDB();
  return await RunningWorkout.findById(id);
}

// Workout Session operations
export async function createWorkoutSession(sessionData: WorkoutSessionData) {
  await connectDB();
  const session = new WorkoutSession(sessionData);
  return await session.save();
}

export async function findWorkoutSessionsByUser(userId: string) {
  await connectDB();
  return await WorkoutSession.find({ userId })
    .populate('workoutId')
    .populate('exercises.exercise')
    .sort({ startTime: -1 });
}

export async function updateWorkoutSession(id: string, updateData: Partial<WorkoutSessionData>) {
  await connectDB();
  return await WorkoutSession.findByIdAndUpdate(id, updateData, { new: true });
}

// Statistics and analytics
export async function getUserStats(userId: string) {
  await connectDB();
  const sessions = await WorkoutSession.find({ userId });
  
  const totalWorkouts = sessions.length;
  const totalDuration = sessions.reduce((sum, session) => sum + (session.totalDuration || 0), 0);
  const totalCalories = sessions.reduce((sum, session) => sum + (session.caloriesBurned || 0), 0);
  
  return {
    totalWorkouts,
    totalDuration,
    totalCalories,
    averageDuration: totalWorkouts > 0 ? totalDuration / totalWorkouts : 0,
    averageCalories: totalWorkouts > 0 ? totalCalories / totalWorkouts : 0,
  };
}
