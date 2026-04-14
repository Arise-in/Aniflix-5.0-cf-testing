const FIREBASE_WEB_API_KEY =
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || "";

const LOOKUP_ENDPOINT = FIREBASE_WEB_API_KEY
  ? `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`
  : "";

export async function verifyFirebaseGoogleIdToken(idToken) {
  if (!LOOKUP_ENDPOINT) {
    return { ok: false, error: "Firebase auth is not configured for server verification." };
  }

  if (!idToken) {
    return { ok: false, error: "Missing Firebase session token." };
  }

  try {
    const response = await fetch(LOOKUP_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ idToken }),
      cache: "no-store",
    });

    const payload = await response.json().catch(() => null);
    const user = payload?.users?.[0];

    if (!response.ok || !user?.localId) {
      return {
        ok: false,
        error: payload?.error?.message || "Invalid Firebase session.",
      };
    }

    const providerIds = Array.isArray(user.providerUserInfo)
      ? user.providerUserInfo.map((provider) => provider?.providerId).filter(Boolean)
      : [];

    return {
      ok: true,
      user: {
        uid: user.localId,
        email: user.email || "",
        displayName: user.displayName || "",
        photoUrl: user.photoUrl || "",
        providerIds,
        isGoogleUser: providerIds.includes("google.com"),
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error?.message || "Could not verify Firebase session.",
    };
  }
}
