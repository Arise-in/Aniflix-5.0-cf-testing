"use client";

import { useEffect, useRef, useState } from "react";

export function stripMarkdownToText(value) {
  return String(value || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/[*_>#-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function chooseVoice(voices, languageCode) {
  if (!voices.length) return null;

  const languageHints = {
    hi: ["hi-IN", "hi"],
    "hi-en": ["hi-IN", "en-IN", "en-US"],
    ja: ["ja-JP", "ja"],
    ar: ["ar", "ar-SA"],
    es: ["es", "es-ES", "es-MX"],
    fr: ["fr", "fr-FR"],
    pt: ["pt", "pt-BR", "pt-PT"],
    id: ["id", "id-ID"],
    en: ["en-IN", "en-US", "en-GB"],
  };

  const hints = languageHints[languageCode] || languageHints.en;
  for (const hint of hints) {
    const exact = voices.find((voice) => voice.lang === hint);
    if (exact) return exact;
  }

  for (const hint of hints) {
    const partial = voices.find((voice) =>
      voice.lang?.toLowerCase().startsWith(hint.toLowerCase().slice(0, 2)),
    );
    if (partial) return partial;
  }

  return voices[0] || null;
}

export function useSpeechSupport({ onTranscript }) {
  const recognitionRef = useRef(null);
  const [voices, setVoices] = useState([]);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    const canSpeak = "speechSynthesis" in window;

    setSpeechSupported(Boolean(Recognition));
    setTtsSupported(canSpeak);

    if (Recognition) {
      const recognition = new Recognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.lang = navigator.language || "en-US";

      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((result) => result[0]?.transcript || "")
          .join(" ")
          .trim();

        if (transcript && onTranscriptRef.current) {
          onTranscriptRef.current(
            transcript,
            event.results[event.results.length - 1]?.isFinal === true,
          );
        }
      };

      recognition.onstart = () => setIsListening(true);
      recognition.onend = () => setIsListening(false);
      recognition.onerror = () => setIsListening(false);
      recognitionRef.current = recognition;
    }

    if (canSpeak) {
      const syncVoices = () => setVoices(window.speechSynthesis.getVoices());
      syncVoices();
      window.speechSynthesis.onvoiceschanged = syncVoices;
      return () => {
        window.speechSynthesis.onvoiceschanged = null;
        window.speechSynthesis.cancel();
      };
    }

    return undefined;
  }, []);

  const startListening = () => {
    if (!recognitionRef.current || isListening) return;
    recognitionRef.current.start();
  };

  const stopListening = () => {
    if (!recognitionRef.current || !isListening) return;
    recognitionRef.current.stop();
  };

  const speak = (text, languageCode = "en") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const plainText = stripMarkdownToText(text);
    if (!plainText) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(plainText);
    const voice = chooseVoice(voices, languageCode);

    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }

    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  return {
    speechSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
