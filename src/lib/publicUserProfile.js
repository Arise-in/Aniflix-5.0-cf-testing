import "server-only";

const FIRESTORE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || "arise-crew";
const FIREBASE_PUBLIC_API_KEY =
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || "";

function parseFirestoreValue(value) {
  if (!value || typeof value !== "object") return null;
  if (Object.prototype.hasOwnProperty.call(value, "stringValue")) return value.stringValue;
  if (Object.prototype.hasOwnProperty.call(value, "integerValue")) return Number.parseInt(value.integerValue, 10);
  if (Object.prototype.hasOwnProperty.call(value, "doubleValue")) return Number(value.doubleValue);
  if (Object.prototype.hasOwnProperty.call(value, "booleanValue")) return Boolean(value.booleanValue);
  if (Object.prototype.hasOwnProperty.call(value, "nullValue")) return null;
  if (value.timestampValue) return value.timestampValue;
  if (value.mapValue?.fields) {
    const result = {};
    for (const [key, nestedValue] of Object.entries(value.mapValue.fields)) {
      result[key] = parseFirestoreValue(nestedValue);
    }
    return result;
  }
  if (Array.isArray(value.arrayValue?.values)) {
    return value.arrayValue.values.map(parseFirestoreValue);
  }
  return null;
}

function parseFirestoreDocument(doc) {
  if (!doc?.fields) return null;

  const result = {
    uid: doc.name?.split("/").pop() || null,
  };

  for (const [key, value] of Object.entries(doc.fields)) {
    result[key] = parseFirestoreValue(value);
  }

  return result;
}

async function runUserQueryByUsername(username) {
  if (!FIREBASE_PUBLIC_API_KEY) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents:runQuery?key=${FIREBASE_PUBLIC_API_KEY}`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: "users" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "username" },
          op: "EQUAL",
          value: { stringValue: String(username || "").toLowerCase() },
        },
      },
      limit: 1,
    },
  };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    next: { revalidate: 60 },
  });

  if (!response.ok) return null;
  const data = await response.json();
  return data?.[0]?.document ? parseFirestoreDocument(data[0].document) : null;
}

async function fetchUserDocumentById(id) {
  if (!FIREBASE_PUBLIC_API_KEY) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(id)}?key=${FIREBASE_PUBLIC_API_KEY}`;
  const response = await fetch(url, { next: { revalidate: 60 } });
  if (!response.ok) return null;
  const data = await response.json();
  return data?.fields ? parseFirestoreDocument(data) : null;
}

export async function getPublicUserProfile(identifier) {
  const value = String(identifier || "").trim();
  if (!value) return null;

  try {
    const byUsername = await runUserQueryByUsername(value);
    if (byUsername) return byUsername;

    return await fetchUserDocumentById(value);
  } catch (error) {
    console.error("Failed to fetch public user profile:", error);
    return null;
  }
}
