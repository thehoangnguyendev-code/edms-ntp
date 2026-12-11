import { useCallback, useEffect, useRef, useState } from "react";

/** The part of the browser's speech recognition used here. Chrome and Edge send the sound to their maker's servers to turn it into words. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const recognitionOf = (): (new () => Recognition) | undefined => {
  const host = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition;
};

/** Speaking instead of typing. onWords gets everything heard since the start; cancel gives nothing back to the caller. */
export function useSpeech(lang: string, onWords: (words: string) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const active = useRef<Recognition | null>(null);

  const end = useCallback((method: "stop" | "abort") => {
    const recognition = active.current;
    if (!recognition) return;
    if (method === "abort") recognition.onresult = null;
    recognition[method]();
    setListening(false);
  }, []);

  useEffect(() => () => active.current?.abort(), []);

  const start = () => {
    const Recognizer = recognitionOf();
    if (!Recognizer) return;
    setProblem(null);
    const recognition = new Recognizer();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = (event) => onWords(Array.from(event.results, (result) => result[0].transcript).join(""));
    recognition.onerror = (event) => {
      if (event.error !== "aborted") setProblem(event.error === "not-allowed" ? "The browser was not allowed to use the microphone." : "The speech could not be heard. Try again.");
    };
    recognition.onend = () => { active.current = null; setListening(false); };
    active.current = recognition;
    recognition.start();
    setListening(true);
  };

  return { supported: Boolean(recognitionOf()), listening, problem, clearProblem: () => setProblem(null), start, stop: () => end("stop"), cancel: () => end("abort") };
}
