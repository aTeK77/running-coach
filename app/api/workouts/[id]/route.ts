import { NextRequest, NextResponse } from 'next/server';
import { findRunningWorkoutById } from '../../../../lib/db-utils';
import connectDB from '../../../../lib/mongodb';
import RunningWorkout from '../../../../models/Workout';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const workout = await findRunningWorkoutById(id);
    
    if (!workout) {
      return NextResponse.json(
        { success: false, message: 'Workout not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: workout });
  } catch (error) {
    console.error('Error fetching workout:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to fetch workout',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    await connectDB();
    
    const workout = await RunningWorkout.findByIdAndDelete(id);
    
    if (!workout) {
      return NextResponse.json(
        { success: false, message: 'Workout not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, message: 'Workout deleted successfully' });
  } catch (error) {
    console.error('Error deleting workout:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to delete workout',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
