import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IWorkoutSessionExercise {
  exercise: Types.ObjectId;
  sets: {
    reps?: number;
    duration?: number;
    weight?: number;
    completed: boolean;
    notes?: string;
  }[];
  restTime: number;
}

export interface IWorkoutSession extends Document {
  userId: Types.ObjectId;
  workoutId: Types.ObjectId;
  exercises: IWorkoutSessionExercise[];
  startTime: Date;
  endTime?: Date;
  totalDuration: number; // in minutes
  caloriesBurned?: number;
  notes?: string;
  rating?: number; // 1-5 stars
  difficulty: 'easy' | 'just-right' | 'hard';
  createdAt: Date;
  updatedAt: Date;
}

const WorkoutSessionExerciseSchema: Schema = new Schema({
  exercise: {
    type: Schema.Types.ObjectId,
    ref: 'Exercise',
    required: true,
  },
  sets: [{
    reps: {
      type: Number,
      min: 0,
    },
    duration: {
      type: Number,
      min: 0,
    },
    weight: {
      type: Number,
      min: 0,
    },
    completed: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: String,
      trim: true,
    },
  }],
  restTime: {
    type: Number,
    min: 0,
  },
});

const WorkoutSessionSchema: Schema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  workoutId: {
    type: Schema.Types.ObjectId,
    ref: 'Workout',
    required: true,
  },
  exercises: [WorkoutSessionExerciseSchema],
  startTime: {
    type: Date,
    required: true,
    default: Date.now,
  },
  endTime: {
    type: Date,
  },
  totalDuration: {
    type: Number,
    min: 0,
  },
  caloriesBurned: {
    type: Number,
    min: 0,
  },
  notes: {
    type: String,
    trim: true,
  },
  rating: {
    type: Number,
    min: 1,
    max: 5,
  },
  difficulty: {
    type: String,
    enum: ['easy', 'just-right', 'hard'],
    default: 'just-right',
  },
}, {
  timestamps: true,
});

export default mongoose.models.WorkoutSession || mongoose.model<IWorkoutSession>('WorkoutSession', WorkoutSessionSchema);
