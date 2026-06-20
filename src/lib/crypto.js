const ENCRYPTION_KEY = process.env.TOKEN_SECRET || "aniflix_default_development_token_secret_stable_key_fallback";

/**
 * Signs a payload with HMAC-SHA256
 */
async function sign(payload, secret) {
  const encoder = new TextEncoder();
  const data = encoder.encode(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, data);
  const signatureArray = Array.from(new Uint8Array(signature));
  const signatureHex = signatureArray
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return signatureHex;
}

/**
 * Creates a signed token string
 */
export async function createToken(payload, expiresInMs = 3600000) {
  const expiry = Date.now() + expiresInMs;
  const data = { ...payload, exp: expiry };
  const signature = await sign(data, ENCRYPTION_KEY);
  const base64Data = btoa(JSON.stringify(data));
  return `${base64Data}.${signature}`;
}

/**
 * Verifies a signed token string
 */
export async function verifyToken(token) {
  try {
    const [base64Data, signature] = token.split(".");
    if (!base64Data || !signature) return null;

    const data = JSON.parse(atob(base64Data));
    const expectedSignature = await sign(data, ENCRYPTION_KEY);

    if (signature !== expectedSignature) {
      console.error("Token signature mismatch");
      return null;
    }

    if (Date.now() > data.exp) {
      console.error("Token expired");
      return null;
    }

    return data;
  } catch (error) {
    console.error("Token verification failed", error);
    return null;
  }
}
