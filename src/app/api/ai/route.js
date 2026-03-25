import { NextResponse } from "next/server";
import { runAssistantRequest } from "@/lib/ai/assistantEngine";

export const runtime = "edge";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const formData = await request.formData();
    const prompt = String(formData.get("prompt") || "").trim();
    const imageUrl = String(formData.get("imageUrl") || "").trim();
    const sceneSearch = String(formData.get("sceneSearch") || "").toLowerCase() === "true";
    const imageFileValue = formData.get("image");
    const historyRaw = String(formData.get("history") || "[]");
    const history = JSON.parse(historyRaw);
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
