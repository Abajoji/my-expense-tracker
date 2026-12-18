"use client";
import { useEffect, useRef, useState } from "react";

type Rec = { lang: string; interimResults: boolean; maxAlternatives: number; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
type Ctor = new () => Rec;

/** Browser speech-to-text (no server, no key). `onText` receives the running transcript. */
export function useSpeech(onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Rec | null>(null);
  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
    if (w.SpeechRecognition || w.webkitSpeechRecognition) queueMicrotask(() => setSupported(true));
    return () => rec.current?.stop();
  }, []);
  function toggle() {
    if (listening) { rec.current?.stop(); return; }
    const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
    const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!C) return;
    try {
      const r = new C();
      r.lang = navigator.language?.startsWith("en") ? "en-IN" : navigator.language || "en-IN";
      r.interimResults = true;
      r.maxAlternatives = 1;
      r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0]?.transcript ?? "").join(" ").slice(0, 500));
      r.onend = () => { setListening(false); rec.current = null; };
      r.onerror = () => { setListening(false); rec.current = null; };
      rec.current = r;
      setListening(true);
      r.start();
    } catch {
      setListening(false);
    }
  }
  return { supported, listening, toggle };
}
