// Edge-compatible session reading via next-auth v5 auth()
// auth() uses Web Crypto (not Node crypto) so it works on Cloudflare Pages.
// The optional arg is accepted for backwards-compat but ignored — v5 reads cookies automatically.
import { auth } from "@/auth";

export const getAuthSessionEdge = async (_options) => {
  try {
    return await auth();
  } catch {
    return null;
  }
};
