import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IRunningWorkout extends Document {
  name: string;
  dsl: string; // Domain Specific Language for the workout
  userId?: Types.ObjectId; // Store MongoDB user ID for referential integrity
  category: 'cardio' | 'strength' | 'flexibility' | 'mixed';
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  estimatedDuration?: number; // in minutes, calculated from DSL
  isTemplate: boolean;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

const RunningWorkoutSchema: Schema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  dsl: {
    type: String,
    required: true,
    trim: true,
  },
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: false, // Make it optional since we'll handle validation in the API
  },
  category: {
    type: String,
    enum: ['cardio', 'strength', 'flexibility', 'mixed'],
    default: 'cardio', // Running workouts are typically cardio
  },
  difficulty: {
    type: String,
    enum: ['beginner', 'intermediate', 'advanced'],
    default: 'beginner',
  },
  estimatedDuration: {
    type: Number,
    min: 1,
  },
  isTemplate: {
    type: Boolean,
    default: false,
  },
  tags: [{
    type: String,
    trim: true,
  }],
}, {
  timestamps: true,
});

export default mongoose.models.RunningWorkout || mongoose.model<IRunningWorkout>('RunningWorkout', RunningWorkoutSchema);
