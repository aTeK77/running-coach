import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
  email: string;
  username?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  profilePicture?: string;
  googleId?: string;
  dateOfBirth?: Date;
  weight?: number;
  height?: number;
  fitnessLevel: 'beginner' | 'intermediate' | 'advanced';
  goals: string[];
  // Pace settings
  units: 'km' | 'mi';
  paces: {
    easy: number;
    '5k': number;
    '10k': number;
    threshold: number;
    marathon: number;
    half: number;
    jogging: number;
  };
  // Sound settings
  soundEnabled?: boolean;
  soundVolume?: number;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema: Schema = new Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  username: {
    type: String,
    unique: true,
    trim: true,
    sparse: true, // Allow multiple null values
  },
  password: {
    type: String,
    sparse: true, // Allow multiple null values
  },
  profilePicture: {
    type: String,
    trim: true,
  },
  googleId: {
    type: String,
    unique: true,
    sparse: true,
  },
  firstName: {
    type: String,
    trim: true,
  },
  lastName: {
    type: String,
    trim: true,
  },
  dateOfBirth: {
    type: Date,
  },
  weight: {
    type: Number,
    min: 0,
  },
  height: {
    type: Number,
    min: 0,
  },
  fitnessLevel: {
    type: String,
    enum: ['beginner', 'intermediate', 'advanced'],
    default: 'beginner',
  },
  goals: [{
    type: String,
    trim: true,
  }],
  // Pace settings
  units: {
    type: String,
    enum: ['km', 'mi'],
    default: 'km',
  },
  paces: {
    easy: {
      type: Number,
      default: 330, // 5:30/km
    },
    '5k': {
      type: Number,
      default: 220, // 3:40/km
    },
    '10k': {
      type: Number,
      default: 230, // 3:50/km
    },
    threshold: {
      type: Number,
      default: 240, // 4:00/km
    },
    marathon: {
      type: Number,
      default: 270, // 4:30/km
    },
    half: {
      type: Number,
      default: 255, // 4:15/km
    },
    jogging: {
      type: Number,
      default: 260, // 4:20/km
    },
  },
  // Sound settings
  soundEnabled: {
    type: Boolean,
    default: true,
  },
  soundVolume: {
    type: Number,
    min: 0,
    max: 100,
    default: 50,
  },
}, {
  timestamps: true,
});

export default mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
