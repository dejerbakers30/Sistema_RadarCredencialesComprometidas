import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Mic, MicOff, Send, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/authStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function ChatbotWidget() {
  const { t, i18n } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const lang: "es" | "en" = i18n.language?.startsWith("en") ? "en" : "es";
  const storageKey = `radar-chat-${user?.id ?? "anon"}`;

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [micError, setMicError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved) as ChatMessage[];
    } catch {
      // ignore
    }
    return [
      {
        id: "welcome",
        role: "assistant",
        content: t("chatbot.welcome", { name: user?.nombre ?? "" }),
        timestamp: new Date().toISOString(),
      },
    ];
  });

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {
      // ignore
    }
    endRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages, storageKey]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speak = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "en" ? "en-US" : "es-ES";
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  const sendMessage = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-u`,
      role: "user",
      content: text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!rawText) setInput("");
    setMicError(null);
    setLoading(true);

    try {
      const { data } = await api.post<{ reply: string }>("/chatbot/ask", {
        message: text,
        language: lang,
      });
      const botMsg: ChatMessage = {
        id: `${Date.now()}-a`,
        role: "assistant",
        content: data.reply,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, botMsg]);
      if (voiceEnabled) {
        speak(data.reply);
      }
    } catch {
      const errMsg: ChatMessage = {
        id: `${Date.now()}-e`,
        role: "assistant",
        content: t("chatbot.errorReply"),
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const toggleMic = () => {
    setMicError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicError(t("chatbot.micUnsupported"));
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = lang === "en" ? "en-US" : "es-ES";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput(transcript);
          void sendMessage(transcript);
        }
      };

      recognition.onerror = (event) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setMicError(t("chatbot.micPermissionDenied"));
        } else {
          setMicError(t("chatbot.micError"));
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      setMicError(t("chatbot.micError"));
      setListening(false);
    }
  };

  const clearHistory = () => {
    stopSpeaking();
    const initial: ChatMessage[] = [
      {
        id: `welcome-${Date.now()}`,
        role: "assistant",
        content: t("chatbot.welcome", { name: user?.nombre ?? "" }),
        timestamp: new Date().toISOString(),
      },
    ];
    setMessages(initial);
  };

  const suggestions = t("chatbot.suggestions", { returnObjects: true }) as string[];

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {open ? (
        <section
          aria-label={t("chatbot.title")}
          className="flex h-[520px] w-[360px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-border bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold leading-tight">{t("chatbot.title")}</h2>
                <p className="text-[11px] opacity-85">{t("chatbot.subtitle")}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-primary-foreground hover:bg-white/15 hover:text-primary-foreground"
                onClick={() => {
                  if (voiceEnabled) stopSpeaking();
                  setVoiceEnabled((v) => !v);
                }}
                aria-label={voiceEnabled ? t("chatbot.audioOn") : t("chatbot.audioOff")}
                title={voiceEnabled ? t("chatbot.audioOn") : t("chatbot.audioOff")}
              >
                {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-primary-foreground hover:bg-white/15 hover:text-primary-foreground"
                onClick={clearHistory}
                aria-label={t("chatbot.clear")}
                title={t("chatbot.clear")}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-primary-foreground hover:bg-white/15 hover:text-primary-foreground"
                onClick={() => {
                  stopSpeaking();
                  setOpen(false);
                }}
                aria-label={t("chatbot.close")}
                title={t("chatbot.close")}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-muted text-foreground"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.role === "assistant" && (
                    <div className="mt-1.5 flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => speak(m.content)}
                        className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                        aria-label={t("chatbot.speak")}
                        title={t("chatbot.speak")}
                      >
                        <Volume2 className="h-3 w-3" />
                        <span>{t("chatbot.speak")}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t("chatbot.thinking")}</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {Array.isArray(suggestions) && messages.length <= 2 && (
            <div className="flex flex-wrap gap-1.5 border-t border-border px-3 py-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void sendMessage(s)}
                  className="rounded-full border border-border bg-muted/60 px-2.5 py-1 text-[11px] text-foreground transition hover:bg-muted"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {listening && (
            <div role="status" className="border-t border-border bg-blue-50 px-3 py-1.5 text-xs font-medium text-primary">
              {t("chatbot.listening")}
            </div>
          )}

          {micError && (
            <div role="alert" className="border-t border-border bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
              {micError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 border-t border-border p-3"
          >
            <Button
              type="button"
              variant={listening ? "destructive" : "outline"}
              size="icon"
              onClick={toggleMic}
              aria-label={listening ? t("chatbot.micStop") : t("chatbot.micStart")}
              title={listening ? t("chatbot.micStop") : t("chatbot.micStart")}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t("chatbot.placeholder")}
              aria-label={t("chatbot.placeholder")}
              className="h-9 flex-1 text-xs"
            />
            <Button
              type="submit"
              size="icon"
              disabled={!input.trim() || loading}
              aria-label={t("chatbot.send")}
              title={t("chatbot.send")}
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </section>
      ) : (
        <Button
          type="button"
          onClick={() => setOpen(true)}
          className="h-12 gap-2 rounded-full px-4 shadow-lg"
          aria-label={t("chatbot.open")}
        >
          <Bot className="h-5 w-5" />
          <span className="text-sm font-semibold">{t("chatbot.title")}</span>
        </Button>
      )}
    </div>
  );
}
