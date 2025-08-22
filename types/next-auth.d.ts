import NextAuth from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      firstName?: string;
      lastName?: string;
      profilePicture?: string;
    };
  }

  interface User {
    id: string;
    firstName?: string;
    lastName?: string;
    profilePicture?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    sub: string;
  }
}
