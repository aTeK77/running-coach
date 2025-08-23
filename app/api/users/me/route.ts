import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/auth';
import { findUserById, updateUserSettings } from '../../../../lib/db-utils';

export async function GET(_request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Not authenticated' 
        },
        { status: 401 }
      );
    }

    const user = await findUserById(session.user.id);
    
    if (!user) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'User not found' 
        },
        { status: 404 }
      );
    }

    // Don't return sensitive information
    const { password: _password, ...userWithoutPassword } = user.toObject();
    
    return NextResponse.json({ 
      success: true, 
      data: userWithoutPassword 
    });
  } catch (error) {
    console.error('Error fetching user profile:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to fetch user profile',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.id) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Not authenticated' 
        },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { units, paces, soundEnabled, soundVolume } = body;
    
    console.log('PUT /api/users/me - Received data:', body);
    console.log('Extracted sound settings:', { soundEnabled, soundVolume });

    // Validate the data
    if (units && !['km', 'mi'].includes(units)) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Invalid units value' 
        },
        { status: 400 }
      );
    }

    if (paces) {
      const validPaceKeys = ['easy', '5k', '10k', 'threshold', 'marathon', 'half', 'jogging'];
      for (const key of validPaceKeys) {
        if (paces[key] !== undefined && (typeof paces[key] !== 'number' || paces[key] < 0)) {
          return NextResponse.json(
            { 
              success: false, 
              message: `Invalid pace value for ${key}` 
            },
            { status: 400 }
          );
        }
      }
    }

    // Validate sound settings
    if (soundEnabled !== undefined && typeof soundEnabled !== 'boolean') {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Invalid soundEnabled value' 
        },
        { status: 400 }
      );
    }

    if (soundVolume !== undefined && (typeof soundVolume !== 'number' || soundVolume < 0 || soundVolume > 100)) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Invalid soundVolume value' 
        },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};
    if (units !== undefined) updateData.units = units;
    if (paces !== undefined) updateData.paces = paces;
    
    // Always include sound settings if they are provided, even if they are false/0
    if (soundEnabled !== undefined) {
      updateData.soundEnabled = soundEnabled;
      console.log('Including soundEnabled in update:', soundEnabled);
    }
    if (soundVolume !== undefined) {
      updateData.soundVolume = soundVolume;
      console.log('Including soundVolume in update:', soundVolume);
    }
    
    console.log('Final updateData being sent to database:', updateData);
    console.log('Updating user with ID:', session.user.id);

    const updatedUser = await updateUserSettings(session.user.id, updateData);
    
    if (!updatedUser) {
      console.log('updateUserSettings returned null/undefined');
      return NextResponse.json(
        { 
          success: false, 
          message: 'Failed to update user settings' 
        },
        { status: 500 }
      );
    }
    
    console.log('User updated successfully. Updated user data:', updatedUser.toObject());

    // Don't return sensitive information
    const { password: _password, ...userWithoutPassword } = updatedUser.toObject();
    
    return NextResponse.json({ 
      success: true, 
      data: userWithoutPassword,
      message: 'Settings updated successfully'
    });
  } catch (error) {
    console.error('Error updating user settings:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to update user settings',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
