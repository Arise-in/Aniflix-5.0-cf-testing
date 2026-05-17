import { buildSystemPrompt } from "./systemPrompt";
import {
  getBuffer,
  getRecentContext,
  getUserPreferences,
} from "@/skills/responseBuffer";

function toInjectedBlock(label, value) {
  if (!value) return null;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (!text) return null;
  return `[${label}]\n${text}\n[END_${label}]`;
}

export async function generateGeminiContent(
  apiKey,
  messages,
  contextData = null,
  liveContext = null,
) {
  if (!apiKey)
    throw new Error("Missing Gemini API Key. Please add it in Settings.");

  const geminiHistory = messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [{ text: message.content || "" }],
  }));

  const finalUserMessage = geminiHistory.pop();
  const conversationMemory = getRecentContext();
  const userPreferences = getBuffer().length >= 10 ? getUserPreferences() : [];

  const injectedBlocks = [
    toInjectedBlock("CATALOG_CONTEXT", contextData),
    toInjectedBlock("JIKAN_LIVE_DATA", liveContext?.jikan),
    toInjectedBlock("JIKAN_GENRE_DATA", liveContext?.genre),
    toInjectedBlock("WEB_SEARCH_DATA", liveContext?.web),
  ].filter(Boolean);

  if (finalUserMessage && injectedBlocks.length > 0) {
    finalUserMessage.parts[0].text = `
${injectedBlocks.join("\n\n")}

User Query: ${finalUserMessage.parts[0].text}
`;
  }

  const payload = {
    systemInstruction: {
      parts: [
        {
          text: buildSystemPrompt({
            conversationMemory,
            userPreferences,
          }),
        },
      ],
    },
    contents: [...geminiHistory, finalUserMessage],
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1024,
    },
  };

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );

  const json = await response.json();

  if (!response.ok) {
    throw new Error(json?.error?.message || "Gemini API request failed.");
  }

  return json?.candidates?.[0]?.content?.parts?.[0]?.text || "";
}
