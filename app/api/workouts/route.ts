import { NextRequest, NextResponse } from 'next/server';
import { createRunningWorkout, findRunningWorkoutsByUser, findRunningWorkoutTemplates } from '../../../lib/db-utils';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const templates = searchParams.get('templates');

    console.log('GET /api/workouts - userId:', userId, 'templates:', templates);
    console.log('userId type:', typeof userId, 'length:', userId?.length);

    let workouts;
    
    if (templates === 'true') {
      workouts = await findRunningWorkoutTemplates();
    } else if (userId) {
      workouts = await findRunningWorkoutsByUser(userId);
    } else {
      return NextResponse.json(
        { 
          success: false, 
          message: 'userId parameter is required for user workouts, or use templates=true for workout templates' 
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ 
      success: true, 
      data: workouts 
    });
  } catch (error) {
    console.error('Error fetching workouts:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to fetch workouts',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    
    console.log('Creating workout with data:', body);
    console.log('userId type:', typeof body.userId, 'value:', body.userId);
    
    // Validate required fields
    if (!body.name || !body.dsl) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Name and dsl are required' 
        },
        { status: 400 }
      );
    }

    // Validate userId is present for user workouts
    if (!body.userId) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'userId is required for user workouts' 
        },
        { status: 400 }
      );
    }

    const workout = await createRunningWorkout(body);
    
    return NextResponse.json({ 
      success: true, 
      data: workout 
    }, { status: 201 });
  } catch (error) {
    console.error('Error creating workout:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to create workout',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
