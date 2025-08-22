# Google Authentication Setup

This guide will help you set up Google OAuth authentication for your Running Coach application.

## Prerequisites

1. A Google Cloud Console account
2. Your application running locally or deployed

## Step 1: Create Google OAuth Credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the Google+ API
4. Go to "Credentials" in the left sidebar
5. Click "Create Credentials" → "OAuth 2.0 Client IDs"
6. Choose "Web application" as the application type
7. Add authorized redirect URIs:
   - For development: `http://localhost:3000/api/auth/callback/google`
   - For production: `https://yourdomain.com/api/auth/callback/google`
8. Copy the Client ID and Client Secret

## Step 2: Environment Variables

Create a `.env.local` file in your project root with the following variables:

```bash
# MongoDB Connection
MONGODB_URI=mongodb+srv://soroushrezaei7:0LL5qX6w6Byi58uW@runner.smp7vbj.mongodb.net/?retryWrites=true&w=majority&appName=Runner

# NextAuth Configuration
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your-secret-key-here

# Google OAuth Credentials
GOOGLE_CLIENT_ID=your-google-client-id
GOOGLE_CLIENT_SECRET=your-google-client-secret
```

## Step 3: Generate NextAuth Secret

Generate a secure random string for NEXTAUTH_SECRET:

```bash
# On macOS/Linux
openssl rand -base64 32

# On Windows (PowerShell)
[System.Web.Security.Membership]::GeneratePassword(32, 10)
```

## Step 4: Test the Setup

1. Start your development server: `npm run dev`
2. Navigate to `/settings` page
3. Click "Sign in with Google"
4. Complete the Google OAuth flow
5. You should be redirected back and see your profile information

## Features

- **Google Sign-in**: Users can sign in with their Google account
- **Profile Display**: Shows user's name, email, and profile picture
- **Session Management**: Handles authentication state across the app
- **Data Sync**: When signed in, workout data can be synced to the cloud
- **Sign Out**: Users can sign out from the settings page

## Security Notes

- Never commit your `.env.local` file to version control
- Use strong, unique secrets for production
- Regularly rotate your OAuth credentials
- Monitor your Google Cloud Console for any suspicious activity

## Troubleshooting

### Common Issues

1. **"Invalid redirect URI" error**
   - Ensure the redirect URI in Google Cloud Console matches exactly
   - Check for trailing slashes or protocol mismatches

2. **"Invalid client" error**
   - Verify your Google Client ID and Secret are correct
   - Ensure the credentials are for the correct project

3. **Session not persisting**
   - Check that NEXTAUTH_SECRET is set
   - Verify the MongoDB connection is working

4. **Profile picture not loading**
   - Some Google accounts may not have profile pictures
   - The app will show a default avatar in such cases

### Getting Help

If you encounter issues:
1. Check the browser console for error messages
2. Verify all environment variables are set correctly
3. Ensure your Google Cloud project has the necessary APIs enabled
4. Check that your MongoDB connection is working properly
