import { NextResponse } from 'next/server';

export async function GET() {
  const config = {
    googleClientId: process.env.GOOGLE_CLIENT_ID ? 'Set' : 'Missing',
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET ? 'Set' : 'Missing',
    nextauthSecret: process.env.NEXTAUTH_SECRET ? 'Set' : 'Missing',
    nextauthUrl: process.env.NEXTAUTH_URL || 'http://localhost:3000',
    nodeEnv: process.env.NODE_ENV,
    mongodbUri: process.env.MONGODB_URI ? 'Set' : 'Missing',
  };

  return NextResponse.json({
    success: true,
    config,
    message: 'NextAuth configuration check'
  });
}
