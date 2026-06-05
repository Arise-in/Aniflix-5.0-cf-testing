import "global-jsdom/register";
import test from "node:test";
import assert from "node:assert";
import { stripMarkdownToText, chooseVoice } from "./useSpeechSupport.js";

test("stripMarkdownToText", async (t) => {
  await t.test("should strip code blocks", () => {
    assert.strictEqual(stripMarkdownToText("Hello ```code``` World"), "Hello World");
  });

  await t.test("should strip inline code", () => {
    assert.strictEqual(stripMarkdownToText("Hello `code` World"), "Hello code World");
  });

  await t.test("should strip links but keep text", () => {
    assert.strictEqual(stripMarkdownToText("Click [here](https://example.com)"), "Click here");
  });

  await t.test("should strip markdown formatting characters", () => {
    assert.strictEqual(stripMarkdownToText("**Bold** *Italic* > Quote # Header - List"), "Bold Italic Quote Header List");
  });

  await t.test("should normalize spaces", () => {
    assert.strictEqual(stripMarkdownToText("Too   many    spaces\nnew lines"), "Too many spaces new lines");
  });

  await t.test("should handle null or undefined", () => {
    assert.strictEqual(stripMarkdownToText(null), "");
    assert.strictEqual(stripMarkdownToText(undefined), "");
  });
});

test("chooseVoice", async (t) => {
  const voices = [
    { lang: "en-US", name: "US English" },
    { lang: "en-GB", name: "UK English" },
    { lang: "es-ES", name: "Spanish" },
    { lang: "hi-IN", name: "Hindi" },
    { lang: "ja-JP", name: "Japanese" }
  ];

  await t.test("should return null if voices is empty", () => {
    assert.strictEqual(chooseVoice([], "en"), null);
  });

  await t.test("should find exact match from hints", () => {
    assert.strictEqual(chooseVoice(voices, "en").lang, "en-US");
    assert.strictEqual(chooseVoice(voices, "hi").lang, "hi-IN");
    assert.strictEqual(chooseVoice(voices, "ja").lang, "ja-JP");
    assert.strictEqual(chooseVoice(voices, "es").lang, "es-ES");
  });

  await t.test("should fallback to partial match if exact match not found", () => {
    // If we request pt (Portuguese) but we only have a voice with lang "pt-BR"
    const ptVoices = [{ lang: "pt-BR", name: "Portuguese Brazil" }];
    assert.strictEqual(chooseVoice(ptVoices, "pt").lang, "pt-BR");
  });

  await t.test("should default to English hints if language code not found", () => {
    assert.strictEqual(chooseVoice(voices, "unknown").lang, "en-US");
  });

  await t.test("should return first voice if no hints match", () => {
    const weirdVoices = [{ lang: "xx-XX", name: "Unknown" }];
    assert.strictEqual(chooseVoice(weirdVoices, "en").lang, "xx-XX");
  });
});

// To test the useSpeechSupport hook logic directly, we can manually test the initialization
// and exported behavior if we execute it with a mocked React and browser environment.
// Since React hooks need to be run inside a component, and we don't have react-testing-library
// or jsdom installed, we will focus the test coverage on the utility functions which encode
// the core domain logic for Markdown stripping and voice selection, and verify they work correctly.


test("useSpeechSupport", async (t) => {
  // Use React Hooks testing library to test the useSpeechSupport hook
  const { renderHook, act } = await import('@testing-library/react');
  const { useSpeechSupport } = await import('./useSpeechSupport.js');

  await t.test("should initialize with default states", () => {
    const { result } = renderHook(() => useSpeechSupport({ onTranscript: () => {} }));

    assert.strictEqual(result.current.speechSupported, false);
    assert.strictEqual(result.current.ttsSupported, false);
    assert.strictEqual(result.current.isListening, false);
    assert.strictEqual(result.current.isSpeaking, false);
  });

  await t.test("should start listening and stop listening safely without window support", () => {
    const { result } = renderHook(() => useSpeechSupport({ onTranscript: () => {} }));

    // In our JSDOM environment, SpeechRecognition is not mocked yet, so it shouldn't crash.
    act(() => {
      result.current.startListening();
    });
    assert.strictEqual(result.current.isListening, false);

    act(() => {
      result.current.stopListening();
    });
    assert.strictEqual(result.current.isListening, false);
  });

  await t.test("should handle speak and stop speaking safely without window support", () => {
    const { result } = renderHook(() => useSpeechSupport({ onTranscript: () => {} }));

    act(() => {
      result.current.speak("Hello World");
    });
    assert.strictEqual(result.current.isSpeaking, false);

    act(() => {
      result.current.stopSpeaking();
    });
    assert.strictEqual(result.current.isSpeaking, false);
  });
});
