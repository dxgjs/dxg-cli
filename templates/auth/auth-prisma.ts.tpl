import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "{{ libAlias }}/prisma";
import { nextCookies } from "better-auth/next-js";

// Social providers are only registered when their credentials are set.
// Registering a provider with undefined credentials crashes the server
// the first time an auth route is hit.
function buildSocialProviders() {
  const providers: Record<string, { clientId: string; clientSecret: string }> =
    {};

  if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    providers.github = {
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    };
  }

  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    providers.google = {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    };
  }

  return providers;
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "{{ databaseProvider }}",
  }),
  emailAndPassword: { enabled: true },
  socialProviders: buildSocialProviders(),
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 60,
    },
  },
  plugins: [nextCookies()],
});
