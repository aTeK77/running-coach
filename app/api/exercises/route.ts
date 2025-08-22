import { NextRequest, NextResponse } from 'next/server';
import { createExercise, findExercisesByCategory, findExercisesByDifficulty, searchExercises } from '../../../lib/db-utils';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const difficulty = searchParams.get('difficulty');
    const search = searchParams.get('search');

    let exercises;
    
    if (search) {
      exercises = await searchExercises(search);
    } else if (category) {
      exercises = await findExercisesByCategory(category);
    } else if (difficulty) {
      exercises = await findExercisesByDifficulty(difficulty);
    } else {
      // Return all exercises if no filters
      exercises = await searchExercises('');
    }

    return NextResponse.json({ 
      success: true, 
      data: exercises 
    });
  } catch (error) {
    console.error('Error fetching exercises:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to fetch exercises',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    
    // Validate required fields
    if (!body.name || !body.description || !body.category) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Name, description, and category are required' 
        },
        { status: 400 }
      );
    }

    const exercise = await createExercise(body);
    
    return NextResponse.json({ 
      success: true, 
      data: exercise 
    }, { status: 201 });
  } catch (error) {
    console.error('Error creating exercise:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to create exercise',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
