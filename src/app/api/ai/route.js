import { NextResponse } from "next/server";
import { getOptionalRequestContext } from "@cloudflare/next-on-pages";
import { runAssistantRequest } from "@/lib/ai/assistantEngine";
import { verifyFirebaseGoogleIdToken } from "@/lib/firebaseUserAuth";
import { getUserLibraryContext } from "@/lib/ai/userLibraryContext";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function getAiBinding() {
  if (typeof getOptionalRequestContext !== "function") return null;

  try {
    const ctx = getOptionalRequestContext();
    const ai = ctx?.env?.AI;
    if (!ai || typeof ai.run !== "function") return null;
    return ai;
  } catch {
    return null;
  }
}

function parseJsonField(value, fallback) {
  try {
    return JSON.parse(String(value || ""));
  } catch {
    return fallback;
  }
}

export async function POST(request) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
    const googleAccessToken = request.headers.get("x-google-access-token") || "";
    let authState = await verifyFirebaseGoogleIdToken(idToken);

    if (!authState.ok && process.env.NODE_ENV === "development") {
      console.warn("[/api/ai] Auth failed in dev mode, mocking user session to prevent 401.");
      authState = {
        ok: true,
        user: {
          uid: "dev-mock-uid",
          email: "dev@aniflix.local",
          displayName: "Dev User",
          providerIds: ["google.com"],
          isGoogleUser: true,
        },
      };
    }

    if (!authState.ok) {
      return NextResponse.json(
        { ok: false, error: authState.error || "Sign in with Google to use Aniflix Sense." },
        { status: 401 },
      );
    }

    if (!authState.user?.isGoogleUser) {
      return NextResponse.json(
        { ok: false, error: "Aniflix Sense is available only for Google sign-in users right now." },
        { status: 403 },
      );
    }

    let userLibrary = null;
    if (authState.user.uid === "dev-mock-uid") {
      userLibrary = {
        profile: { uid: "dev-mock-uid", displayName: "Dev User", email: "dev@aniflix.local" },
        shelves: { recentHistory: [], watching: [], completed: [], favorites: [] },
        interests: { topGenres: ["Action", "Sci-Fi"] }
      };
    } else {
      userLibrary = await getUserLibraryContext({
        idToken,
        uid: authState.user.uid,
        requester: authState.user,
      });
    }

    const formData = await request.formData();
    const prompt = String(formData.get("prompt") || "").trim();
    const imageUrl = String(formData.get("imageUrl") || "").trim();
    const sceneSearch = String(formData.get("sceneSearch") || "").toLowerCase() === "true";
    const imageFileValue = formData.get("image");
    const historyRaw = String(formData.get("history") || "[]");
    const liveContext = parseJsonField(formData.get("liveContext"), null);
    const userPreferences = parseJsonField(formData.get("userPreferences"), []);
    const history = parseJsonField(historyRaw, []);
    const conversationMemory = String(formData.get("conversationMemory") || "").trim();
    const personaId = String(formData.get("personaId") || "aniflix-oracle").trim();
    const imageFile =
      imageFileValue && typeof imageFileValue === "object" && typeof imageFileValue.arrayBuffer === "function"
        ? imageFileValue
        : null;

    if (!prompt && !imageUrl && !imageFile) {
      return NextResponse.json(
        { ok: false, error: "Send a prompt or an image." },
        { status: 400 },
      );
    }

    const result = await runAssistantRequest({
      prompt,
      history,
      sceneSearch,
      imageUrl,
      imageFile,
      aiBinding: getAiBinding(),
      liveContext,
      conversationMemory,
      userPreferences,
      requester: authState.user,
      userLibrary,
      personaId,
      googleAccessToken,
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[/api/ai]", error);
    return NextResponse.json(
      {
        ok: false,
        error: error?.message || "AI request failed",
      },
      { status: 500 },
    );
  }
}
