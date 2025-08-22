import mongoose, { Schema, Document } from 'mongoose';

export interface IExercise extends Document {
  name: string;
  description: string;
  category: 'cardio' | 'strength' | 'flexibility' | 'balance' | 'sports';
  muscleGroups: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  equipment: string[];
  instructions: string[];
  tips: string[];
  videoUrl?: string;
  imageUrl?: string;
  caloriesPerMinute?: number;
  createdAt: Date;
  updatedAt: Date;
}

const ExerciseSchema: Schema = new Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  description: {
    type: String,
    required: true,
    trim: true,
  },
  category: {
    type: String,
    enum: ['cardio', 'strength', 'flexibility', 'balance', 'sports'],
    required: true,
  },
  muscleGroups: [{
    type: String,
    trim: true,
  }],
  difficulty: {
    type: String,
    enum: ['beginner', 'intermediate', 'advanced'],
    default: 'beginner',
  },
  equipment: [{
    type: String,
    trim: true,
  }],
  instructions: [{
    type: String,
    trim: true,
  }],
  tips: [{
    type: String,
    trim: true,
  }],
  videoUrl: {
    type: String,
    trim: true,
  },
  imageUrl: {
    type: String,
    trim: true,
  },
  caloriesPerMinute: {
    type: Number,
    min: 0,
  },
}, {
  timestamps: true,
});

export default mongoose.models.Exercise || mongoose.model<IExercise>('Exercise', ExerciseSchema);
