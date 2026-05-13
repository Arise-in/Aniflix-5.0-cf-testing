// Edge-compatible session reading via next-auth v5 auth()
// auth() uses Web Crypto (not Node crypto) so it works on Cloudflare Pages.
import { auth } from "@/auth";

export const getAuthSessionEdge = async () => {
  try {
    return await auth();
  } catch {
    return null;
  }
};
