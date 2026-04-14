// Backwards-compat shim for next-auth v5
// All callers of getAuthSession() and signIn/signOut now go through src/auth.js
export { auth as getAuthSession, signIn, signOut } from "@/auth";
