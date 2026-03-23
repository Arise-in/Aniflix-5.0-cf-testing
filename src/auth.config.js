const log = (level, message, data = null) => {
  const timestamp = new Date().toISOString();
  const prefix = `[AniList Auth ${timestamp}]`;
  if (data) {
    console[level](`${prefix} ${message}`, JSON.stringify(data, null, 2));
  } else {
    console[level](`${prefix} ${message}`);
  }
};

const DEFAULT_BASE_URL = `http://localhost:${process.env.PORT || 3000}`;
const BASE_URL =
  process.env.ORIGIN_URL ||
  process.env.NEXTAUTH_URL ||
  process.env.AUTH_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
  DEFAULT_BASE_URL;
const ANILIST_PROXY_URL = `${String(BASE_URL).replace(/\/$/, "")}/api/anilist/proxy`;

/** @type {import("next-auth").NextAuthConfig} */
export const authConfig = {
  providers: [
    {
      id: "AniListProvider",
      name: "AniList",
      type: "oauth",
      authorization: {
        url: "https://anilist.co/api/v2/oauth/authorize",
        params: {
          response_type: "code",
        },
      },
      token: {
        url: "https://anilist.co/api/v2/oauth/token",
        async request({ params, provider }) {
          log("info", "=== TOKEN EXCHANGE START ===");
          log("info", "Client ID:", provider.clientId);
          log("info", "Callback URL:", provider.callbackUrl);
          log("info", "Authorization code received:", params.code ? "Yes" : "No");

          const redirect_uri = provider.callbackUrl;

          try {
            const response = await fetch("https://anilist.co/api/v2/oauth/token", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify({
                grant_type: "authorization_code",
                client_id: provider.clientId,
                client_secret: provider.clientSecret,
                redirect_uri: redirect_uri,
                code: params.code,
              }),
            });

            const tokens = await response.json();

            if (!response.ok) {
              log("error", "TOKEN EXCHANGE FAILED", {
                status: response.status,
                statusText: response.statusText,
                error: tokens.error,
                error_description: tokens.error_description,
                hint: tokens.hint,
              });
              throw new Error(
                `AniList Token Error: ${tokens.error || tokens.message || response.statusText}`
              );
            }

            log("info", "TOKEN EXCHANGE SUCCESS", {
              token_type: tokens.token_type,
              expires_in: tokens.expires_in,
              has_access_token: !!tokens.access_token,
            });

            return { tokens };
          } catch (error) {
            log("error", "TOKEN EXCHANGE EXCEPTION", {
              message: error.message,
              stack: error.stack,
            });
            throw error;
          }
        },
      },
      userinfo: {
        url: ANILIST_PROXY_URL,
        async request(context) {
          log("info", "=== USER INFO FETCH START ===");

          const tokens = context.tokens.tokens || context.tokens;
          const accessToken = tokens.access_token;

          log("info", "Token structure:", {
            has_tokens_wrapper: !!context.tokens.tokens,
            has_access_token: !!accessToken,
            token_type: tokens.token_type,
          });

          if (!accessToken) {
            log("error", "NO ACCESS TOKEN FOUND", { context_tokens: context.tokens });
            throw new Error("No access token found");
          }

          try {
            const response = await fetch(ANILIST_PROXY_URL, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
                Accept: "application/json",
              },
              body: JSON.stringify({
                query: `
                  query {
                    Viewer {
                      id
                      name
                      avatar {
                        large
                        medium
                      }
                      bannerImage
                      createdAt
                      mediaListOptions {
                        animeList {
                          customLists
                        }
                      }
                    }
                  }
                `,
              }),
            });

            const result = await response.json();

            if (!response.ok) {
              log("error", "GRAPHQL REQUEST FAILED", {
                status: response.status,
                errors: result.errors,
              });
              throw new Error("Failed to fetch user data from AniList");
            }

            if (result.errors) {
              log("error", "GRAPHQL ERRORS", { errors: result.errors });
              throw new Error(
                `GraphQL Error: ${result.errors[0]?.message || "Unknown error"}`
              );
            }

            const { data } = result;

            if (!data?.Viewer) {
              log("error", "NO VIEWER DATA", { result });
              throw new Error("Failed to fetch user data from AniList");
            }

            log("info", "USER INFO SUCCESS", {
              user_id: data.Viewer.id,
              username: data.Viewer.name,
              has_avatar: !!data.Viewer.avatar?.large,
              has_banner: !!data.Viewer.bannerImage,
            });

            const userLists = data.Viewer?.mediaListOptions?.animeList?.customLists || [];
            let customLists = [...userLists];

            if (!userLists.includes("Watched Via Aniflix")) {
              log("info", "Adding 'Watched Via Aniflix' custom list...");
              customLists.push("Watched Via Aniflix");

              try {
                const updateResponse = await fetch(ANILIST_PROXY_URL, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${accessToken}`,
                    Accept: "application/json",
                  },
                  body: JSON.stringify({
                    query: `
                      mutation($lists: [String]) {
                        UpdateUser(animeListOptions: { customLists: $lists }) {
                          id
                        }
                      }
                    `,
                    variables: { lists: customLists },
                  }),
                });
                const updateResult = await updateResponse.json();
                if (updateResult.errors) {
                  log("warn", "CUSTOM LIST UPDATE FAILED", { errors: updateResult.errors });
                } else {
                  log("info", "Custom list updated successfully");
                }
              } catch (e) {
                log("error", "CUSTOM LIST UPDATE EXCEPTION", { message: e.message });
              }
            }

            log("info", "=== USER INFO FETCH COMPLETE ===");

            return {
              token: accessToken,
              name: data.Viewer.name,
              sub: String(data.Viewer.id),
              image: data.Viewer.avatar,
              createdAt: data.Viewer.createdAt,
              list: customLists,
            };
          } catch (error) {
            log("error", "USER INFO EXCEPTION", {
              message: error.message,
              stack: error.stack,
            });
            throw error;
          }
        },
      },
      clientId: process.env.ANILIST_CLIENT_ID,
      clientSecret: process.env.ANILIST_CLIENT_SECRET,
      profile(profile) {
        log("info", "PROFILE CALLBACK", {
          id: profile.sub,
          name: profile.name,
          has_image: !!profile.image,
        });
        return {
          token: profile.token,
          id: String(profile.sub),
          name: profile.name,
          image: profile.image,
          createdAt: profile.createdAt,
          list: profile.list,
        };
      },
    },
  ],
  session: {
    strategy: "jwt",
    maxAge: 365 * 24 * 60 * 60,
  },
  callbacks: {
    async signIn({ user, account }) {
      log("info", "SIGNIN CALLBACK", {
        user_id: user?.id,
        user_name: user?.name,
        provider: account?.provider,
      });
      return true;
    },
    async redirect({ url, baseUrl }) {
      log("info", "REDIRECT CALLBACK", { url, baseUrl });

      if (url.startsWith("/")) {
        const finalUrl = `${baseUrl}${url}`;
        log("info", "Redirecting to relative URL:", finalUrl);
        return finalUrl;
      }

      try {
        const urlObj = new URL(url);
        const baseObj = new URL(baseUrl);

        if (urlObj.hostname === baseObj.hostname) {
          log("info", "Redirecting to same origin:", url);
          return url;
        }

        if (urlObj.hostname.includes("vercel.app")) {
          log("info", "Redirecting to Vercel URL:", url);
          return url;
        }
      } catch (e) {
        log("error", "REDIRECT URL PARSE ERROR", { message: e.message });
      }

      log("info", "Fallback redirect to baseUrl:", baseUrl);
      return baseUrl;
    },
    async jwt({ token, user, account }) {
      if (account && user) {
        log("info", "JWT CALLBACK - New sign in", {
          user_id: user.id,
          provider: account.provider,
        });
        return {
          ...token,
          ...user,
          accessToken: account.access_token,
        };
      }
      return token;
    },
    async session({ session, token }) {
      session.user = {
        ...session.user,
        id: token.id,
        name: token.name,
        image: token.image,
        token: token.accessToken || token.token,
        createdAt: token.createdAt,
        list: token.list,
      };
      return session;
    },
  },
  pages: {
    error: "/auth/error",
  },
  debug: process.env.NODE_ENV === "development",
};
