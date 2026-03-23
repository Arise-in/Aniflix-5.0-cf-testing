import { getAppBaseUrl } from "@/lib/appIdentity";

// We fetch user profile via Firestore REST API to avoid Firebase Client SDK on Edge/Server
async function getUserProfileServer(id) {
  if (!id) return null;
  try {
    const projectId = "arise-crew";
    const apiKey = "AIzaSyBVoSnDKtVoLfjazYKBHBlDviB0JP59IVw"; // Matches config in src/lib/firebase.js
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery?key=${apiKey}`;

    const body = {
      structuredQuery: {
        from: [{ collectionId: "users" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "username" },
            op: "EQUAL",
            value: { stringValue: id.toLowerCase() }
          }
        },
        limit: 1
      }
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      next: { revalidate: 60 }
    });

    if (!res.ok) return null;
    const data = await res.json();

    if (data && data.length > 0 && data[0].document) {
      const doc = data[0].document;
      return parseFirestoreDocument(doc);
    }

    const docUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${id}?key=${apiKey}`;
    const docRes = await fetch(docUrl, { next: { revalidate: 60 } });

    if (docRes.ok) {
      const doc = await docRes.json();
      if (doc.fields) {
        return parseFirestoreDocument(doc);
      }
    }
  } catch (error) {
    console.error("Error fetching user profile server-side:", error);
  }
  return null;
}

function parseFirestoreDocument(doc) {
  if (!doc || !doc.fields) return {};
  const result = {};
  for (const [key, value] of Object.entries(doc.fields)) {
    if ('stringValue' in value) result[key] = value.stringValue;
    else if ('integerValue' in value) result[key] = parseInt(value.integerValue, 10);
    else if ('booleanValue' in value) result[key] = value.booleanValue;
  }
  return result;
}

export async function generateMetadata({ params }) {
  const { username } = params;
  const profile = await getUserProfileServer(username);

  if (!profile) {
    return {
      title: "User Profile - Aniflix",
    };
  }

  const displayName = profile.name || profile.username || "User";
  const bio = profile.bio || `Check out ${displayName}'s anime profile on Aniflix!`;
  const avatar = profile.avatarURL || `${getAppBaseUrl()}/ios/180.png`;

  const ogUrl = new URL("/api/og", getAppBaseUrl());
  ogUrl.searchParams.set("title", displayName);
  ogUrl.searchParams.set("description", bio);
  ogUrl.searchParams.set("image", avatar);
  ogUrl.searchParams.set("type", "profile");
  ogUrl.searchParams.set("username", profile.username);

  return {
    title: `${displayName} (@${profile.username}) - Aniflix`,
    description: bio,
    openGraph: {
      title: `${displayName} on Aniflix`,
      description: bio,
      images: [
        {
          url: ogUrl.toString(),
          width: 1200,
          height: 630,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${displayName} on Aniflix`,
      description: bio,
      images: [ogUrl.toString()],
    },
  };
}

export default function ProfileLayout({ children }) {
  return <>{children}</>;
}
