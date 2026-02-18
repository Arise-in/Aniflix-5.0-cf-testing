// Edge-compatible auth: only imports next-auth/jwt (uses Web Crypto, no Node.js crypto needed)
import { getToken } from "next-auth/jwt";

export const getAuthSessionEdge = async (req) => {
  try {
    const token = await getToken({
      req,
      secret: process.env.NEXTAUTH_SECRET,
    });
    if (!token) return null;
    return {
      user: {
        id: token.id,
        name: token.name,
        image: token.image,
        token: token.accessToken || token.token,
        createdAt: token.createdAt,
        list: token.list,
      },
    };
  } catch {
    return null;
  }
};
