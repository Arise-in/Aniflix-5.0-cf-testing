"use client";
import React, { useState, useEffect, useRef } from "react";
import { Mic } from "lucide-react";

export default function VoiceSearch({ onResult, onStart, onEnd, className = "" }) {
    const [isListening, setIsListening] = useState(false);
    const recognitionRef = useRef(null);

    const [isWaitingPermission, setIsWaitingPermission] = useState(false);

    useEffect(() => {
        if (typeof window !== "undefined") {
            const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
            if (SpeechRecognition) {
                recognitionRef.current = new SpeechRecognition();
                recognitionRef.current.continuous = false;
                recognitionRef.current.interimResults = true;
                recognitionRef.current.lang = 'en-US';

                recognitionRef.current.onstart = () => {
                    setIsListening(true);
                    setIsWaitingPermission(false);
                    if (onStart) onStart();
                };

                recognitionRef.current.onresult = (event) => {
                    let finalTranscript = '';
                    let interimTranscript = '';

                    for (let i = event.resultIndex; i < event.results.length; ++i) {
                        if (event.results[i].isFinal) {
                            finalTranscript += event.results[i][0].transcript;
                        } else {
                            interimTranscript += event.results[i][0].transcript;
                        }
                    }

                    if (finalTranscript || interimTranscript) {
                        onResult(finalTranscript || interimTranscript);
                    }
                };

                recognitionRef.current.onerror = (event) => {
                    console.error("Speech recognition error:", event.error);
                    if (event.error === 'not-allowed') {
                        alert("Microphone blocked! Even if allowed in site settings, this happens if:\n1. Windows Privacy Settings are blocking your browser from using the mic.\n2. You are using Brave or an alternate Chromium browser that disables Google's Speech API.\n3. Another app is exclusively using your mic.");
                    } else if (event.error === 'audio-capture') {
                        alert("No microphone was detected by your browser.");
                    } else if (event.error === 'network') {
                        alert("Network error: Speech recognition requires an active internet connection to process voice.");
                    }
                    setIsListening(false);
                    setIsWaitingPermission(false);
                    if (onEnd) onEnd();
                };

                recognitionRef.current.onend = () => {
                    setIsListening(false);
                    setIsWaitingPermission(false);
                    if (onEnd) onEnd();
                };
            }
        }
        
        return () => {
            if (recognitionRef.current) {
                try { recognitionRef.current.stop(); } catch(e) {}
            }
        };
    }, [onResult, onStart, onEnd]);

    const toggleListen = (e) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        
        if (!recognitionRef.current) {
            alert("Voice search is not supported in this browser (try Chrome/Edge).");
            return;
        }

        if (isListening || isWaitingPermission) {
            try { recognitionRef.current.stop(); } catch(e) {}
            setIsListening(false);
            setIsWaitingPermission(false);
        } else {
            try {
                setIsWaitingPermission(true);
                recognitionRef.current.start();
            } catch (err) {
                console.error("Error starting recognition", err);
                setIsWaitingPermission(false);
            }
        }
    };

    if (typeof window !== "undefined" && !(window.SpeechRecognition || window.webkitSpeechRecognition)) {
        return null; // hide if not supported
    }

    return (
        <button
            type="button"
            onClick={toggleListen}
            className={`relative flex items-center justify-center p-2 rounded-full transition-colors ${
                isListening ? "bg-red-500/20 text-red-500 hover:bg-red-500/30" : "text-white/40 hover:text-white/80 hover:bg-white/5"
            } ${className}`}
            title={isListening ? "Stop listening" : "Search by voice"}
        >
            {isListening && (
                <>
                    <span className="absolute inset-0 rounded-full animate-ping bg-red-500/40" />
                    <span className="absolute -inset-2 rounded-full animate-pulse bg-red-500/20" />
                </>
            )}
            <Mic className={`w-5 h-5 ${isListening ? "animate-pulse" : (isWaitingPermission ? "opacity-50 animate-bounce" : "")}`} />
        </button>
    );
}
