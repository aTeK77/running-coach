import { NextRequest, NextResponse } from 'next/server';
import { createUser, findUserByEmail, findUserById } from '../../../lib/db-utils';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const email = searchParams.get('email');
    const id = searchParams.get('id');

    let user;
    
    if (id) {
      user = await findUserById(id);
    } else if (email) {
      user = await findUserByEmail(email);
    } else {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Either email or id parameter is required' 
        },
        { status: 400 }
      );
    }

    if (!user) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'User not found' 
        },
        { status: 404 }
      );
    }

    return NextResponse.json({ 
      success: true, 
      data: user 
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to fetch user',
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
    if (!body.email || !body.username || !body.password) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'Email, username, and password are required' 
        },
        { status: 400 }
      );
    }

    // Check if user already exists
    const existingUser = await findUserByEmail(body.email);
    if (existingUser) {
      return NextResponse.json(
        { 
          success: false, 
          message: 'User with this email already exists' 
        },
        { status: 409 }
      );
    }

    const user = await createUser(body);
    
    // Don't return the password in the response
    const { password: _password, ...userWithoutPassword } = user.toObject();
    
    return NextResponse.json({ 
      success: true, 
      data: userWithoutPassword 
    }, { status: 201 });
  } catch (error) {
    console.error('Error creating user:', error);
    return NextResponse.json(
      { 
        success: false, 
        message: 'Failed to create user',
        error: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}
