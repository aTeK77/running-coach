import { NextResponse } from 'next/server';

export async function GET() {
  const googleConfig = {
    clientId: process.env.GOOGLE_CLIENT_ID ? 'Set' : 'Missing',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ? 'Set' : 'Missing',
    nextauthUrl: process.env.NEXTAUTH_URL || 'http://localhost:3000',
    redirectUri: `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/api/auth/callback/google`,
    signinUrl: `${process.env.NEXTAUTH_URL || 'http://localhost:3000'}/auth/signin`,
  };

  return NextResponse.json({
    success: true,
    googleConfig,
    message: 'Google OAuth configuration check',
    instructions: [
      '1. Make sure your Google OAuth app has these Authorized redirect URIs:',
      `   - ${googleConfig.redirectUri}`,
      `   - ${googleConfig.signinUrl}`,
      '2. Verify your client ID and secret are correct',
      '3. Check that OAuth consent screen is configured',
      '4. Ensure the app is published or in testing mode'
    ]
  });
}
