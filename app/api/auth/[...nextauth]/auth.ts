import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { MongoDBAdapter } from "@auth/mongodb-adapter";
import clientPromise from "../../../../lib/mongodb-adapter";
import User from "../../../../models/User";
import connectDB from "../../../../lib/mongodb";

// Extend the Profile type to include Google-specific properties
interface GoogleProfile {
  sub: string;
  email: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || "dummy-client-id",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "dummy-client-secret",
    }),
  ],
  adapter: MongoDBAdapter(clientPromise),
  session: {
    strategy: "jwt" as const,
  },
  callbacks: {
    async signIn({ user, account: _account, profile: _profile }) {
      const googleProfile = _profile as GoogleProfile;
      console.log("SignIn callback triggered:", { 
        provider: _account?.provider, 
        userEmail: user?.email,
        hasProfile: !!googleProfile,
        account: _account ? { provider: _account.provider, type: _account.type } : null,
        profile: googleProfile ? { 
          sub: googleProfile.sub, 
          email: googleProfile.email,
          given_name: googleProfile.given_name,
          family_name: googleProfile.family_name,
          picture: googleProfile.picture ? 'Set' : 'Missing'
        } : null
      });
      
      // Temporarily allow all sign-ins to isolate the issue
      return true;
    },
    async session({ session, token, user }) {
      console.log("Session callback triggered:", { 
        hasToken: !!token, 
        tokenSub: token?.sub,
        hasSession: !!session,
        hasUser: !!user,
        userId: user?.id
      });
      
      // For MongoDB adapter with JWT strategy, we need to get the user ID from the database
      if (session.user?.email) {
        try {
          await connectDB();
          const dbUser = await User.findOne({ email: session.user.email });
          if (dbUser && session.user) {
            session.user.id = dbUser._id.toString();
            console.log("Set session user ID to MongoDB ID:", dbUser._id.toString());
          }
        } catch (error) {
          console.error("Error fetching user from database:", error);
        }
      }
      
      return session;
    },
    async jwt({ token, user, account, profile }) {
      console.log("JWT callback triggered:", { 
        hasToken: !!token, 
        hasUser: !!user,
        userId: user?.id,
        tokenSub: token?.sub
      });
      
      // Store the MongoDB user ID in the token
      if (user) {
        token.sub = user.id; // This should be the MongoDB ObjectId
      }
      return token;
    },
  },
  pages: {
    signIn: "/auth/signin",
  },
  debug: process.env.NODE_ENV === "development",
};
