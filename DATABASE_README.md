# Running Coach Database Setup

This project uses MongoDB Atlas as the cloud database with Mongoose ODM for data modeling and operations.

## Database Connection

The application connects to MongoDB Atlas using the connection string:
```
mongodb+srv://soroushrezaei7:0LL5qX6w6Byi58uW@runner.smp7vbj.mongodb.net/?retryWrites=true&w=majority&appName=Runner
```

## Database Models

### 1. User Model
- **Fields**: email, username, password, firstName, lastName, dateOfBirth, weight, height, fitnessLevel, goals
- **Collections**: `users`

### 2. Exercise Model
- **Fields**: name, description, category, muscleGroups, difficulty, equipment, instructions, tips, videoUrl, imageUrl, caloriesPerMinute
- **Collections**: `exercises`

### 3. Workout Model
- **Fields**: name, description, userId, exercises (array), category, difficulty, estimatedDuration, caloriesBurned, isTemplate, tags
- **Collections**: `workouts`

### 4. WorkoutSession Model
- **Fields**: userId, workoutId, exercises (with performance data), startTime, endTime, totalDuration, caloriesBurned, notes, rating, difficulty
- **Collections**: `workoutsessions`

## API Endpoints

### Test Database Connection
- **GET** `/api/test-db` - Test if database is connected

### Users
- **GET** `/api/users?email=user@example.com` - Get user by email
- **GET** `/api/users?id=userId` - Get user by ID
- **POST** `/api/users` - Create new user

### Exercises
- **GET** `/api/exercises` - Get all exercises
- **GET** `/api/exercises?category=cardio` - Get exercises by category
- **GET** `/api/exercises?difficulty=beginner` - Get exercises by difficulty
- **GET** `/api/exercises?search=running` - Search exercises
- **POST** `/api/exercises` - Create new exercise

### Workouts
- **GET** `/api/workouts?userId=userId` - Get workouts by user
- **GET** `/api/workouts?templates=true` - Get workout templates
- **POST** `/api/workouts` - Create new workout

## Database Utilities

The `lib/db-utils.ts` file contains utility functions for common database operations:

- User operations: createUser, findUserByEmail, findUserById
- Exercise operations: createExercise, findExercisesByCategory, findExercisesByDifficulty, searchExercises
- Workout operations: createWorkout, findWorkoutsByUser, findWorkoutTemplates, findWorkoutById
- Workout Session operations: createWorkoutSession, findWorkoutSessionsByUser, updateWorkoutSession
- Statistics: getUserStats

## Getting Started

1. **Install Dependencies**: The required packages (mongodb, mongoose) are already installed
2. **Environment Variables**: Create a `.env.local` file with your MongoDB connection string
3. **Test Connection**: Visit `/api/test-db` to verify database connectivity
4. **Create Data**: Use the API endpoints to create users, exercises, and workouts

## Sample Data

### Create a User
```json
POST /api/users
{
  "email": "user@example.com",
  "username": "runner123",
  "password": "securepassword",
  "firstName": "John",
  "lastName": "Doe",
  "fitnessLevel": "beginner",
  "goals": ["Improve endurance", "Lose weight"]
}
```

### Create an Exercise
```json
POST /api/exercises
{
  "name": "Running",
  "description": "Cardio exercise for endurance",
  "category": "cardio",
  "muscleGroups": ["legs", "cardiovascular"],
  "difficulty": "beginner",
  "equipment": ["running shoes"],
  "instructions": ["Start with a warm-up", "Maintain good posture"],
  "tips": ["Breathe rhythmically", "Start slow and build up"],
  "caloriesPerMinute": 10
}
```

### Create a Workout
```json
POST /api/workouts
{
  "name": "Beginner Running Workout",
  "description": "A simple running workout for beginners",
  "userId": "userId",
  "exercises": [
    {
      "exercise": "exerciseId",
      "sets": 1,
      "duration": 1800,
      "restTime": 300
    }
  ],
  "category": "cardio",
  "difficulty": "beginner",
  "estimatedDuration": 35,
  "isTemplate": true,
  "tags": ["running", "beginner", "cardio"]
}
```

## Database Schema Relationships

- **Users** can have multiple **Workouts**
- **Workouts** contain multiple **Exercises** with specific parameters
- **WorkoutSessions** track completed workouts with performance data
- **Exercises** can be reused across multiple workouts

## Security Notes

- Passwords should be hashed before storing (implement bcrypt)
- Consider implementing JWT authentication
- Add input validation and sanitization
- Implement rate limiting for API endpoints
