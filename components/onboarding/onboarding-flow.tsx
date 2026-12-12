"use client";

import { ArrowRight, Check, Mic, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { completeOnboarding, saveOnboardingProfile } from "@/app/onboarding/actions";
import { Waveform } from "@/components/brand/waveform";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { micErrorMessage } from "@/lib/audio/recorder";
import { PRIMARY_USES } from "@/lib/onboarding";
import { cn } from "@/lib/utils";

const BARS = 24;

/** Onboarding em 3 telas (spec 30.1): nome e uso → microfone → primeira ação. */
export function OnboardingFlow({ initialName, initialUse }: { initialName: string; initialUse: string | null }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [name, setName] = useState(initialName);
  const [use, setUse] = useState<string>(initialUse ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Teste do microfone
  const [micState, setMicState] = useState<"idle" | "testing" | "ok" | "error">("idle");
  const [micError, setMicError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.08));
  const heard = useRef(false);
  const stopRef = useRef<() => void>(() => {});

  useEffect(() => () => stopRef.current(), []);

  async function testMic() {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;
      const draw = () => {
        analyser.getByteFrequencyData(data);
        const step = Math.floor(data.length / BARS) || 1;
        const next = Array.from({ length: BARS }, (_, i) => Math.max(0.08, (data[i * step] ?? 0) / 255));
        setLevels(next);
        if (!heard.current && next.some((v) => v > 0.35)) {
          heard.current = true;
          setMicState("ok");
        }
        raf = requestAnimationFrame(draw);
      };
      draw();
      stopRef.current = () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
      };
      setMicState((s) => (s === "ok" ? s : "testing"));
    } catch (err) {
      setMicState("error");
      setMicError(micErrorMessage(err));
    }
  }

  function saveStep1(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!use) {
      setError("Escolha para que você mais vai usar o Grava Eu.");
      return;
    }
    startTransition(async () => {
      const res = await saveOnboardingProfile({ fullName: name, primaryUse: use });
      if (res.ok) setStep(2);
      else setError(res.error);
    });
  }

  function finish(href: string) {
    stopRef.current();
    startTransition(async () => {
      await completeOnboarding();
      router.push(href);
    });
  }

  return (
    <div className="space-y-7">
      <ol aria-label={`Passo ${step} de 3`} className="flex gap-2">
        {[1, 2, 3].map((n) => (
          <li
            key={n}
            aria-current={n === step ? "step" : undefined}
            className={cn("h-1.5 flex-1 rounded-full", n <= step ? "bg-primary" : "bg-muted")}
          />
        ))}
      </ol>

      {step === 1 ? (
        <form onSubmit={saveStep1} className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Boas-vindas ao Grava Eu</h1>
            <p className="text-muted-foreground">Dois detalhes rápidos para deixar tudo com a sua cara.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ob-name">Como você se chama?</Label>
            <Input
              id="ob-name"
              value={name}
              maxLength={120}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Para que você mais vai usar?</legend>
            <div className="grid grid-cols-2 gap-2">
              {PRIMARY_USES.map((u) => (
                <label
                  key={u.value}
                  className={cn(
                    "bg-card has-[:focus-visible]:ring-ring flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm transition-colors has-[:focus-visible]:ring-2",
                    use === u.value ? "border-primary bg-secondary font-medium" : "hover:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name="use"
                    value={u.value}
                    checked={use === u.value}
                    onChange={() => setUse(u.value)}
                    className="sr-only"
                  />
                  {use === u.value ? <Check className="text-primary size-4 shrink-0" aria-hidden /> : null}
                  {u.label}
                </label>
              ))}
            </div>
          </fieldset>
          {error ? (
            <Alert variant="error">
              <p>{error}</p>
            </Alert>
          ) : null}
          <Button type="submit" className="w-full" size="lg" disabled={pending}>
            Continuar <ArrowRight aria-hidden />
          </Button>
        </form>
      ) : null}

      {step === 2 ? (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Vamos testar o microfone</h1>
            <p className="text-muted-foreground">
              O navegador vai pedir permissão. Depois, fale algo e veja as barras se mexerem.
            </p>
          </div>
          <div className="bg-profundo text-gelo dark:bg-petroleo/60 flex flex-col items-center gap-5 rounded-3xl px-6 py-8">
            <Waveform
              levels={micState === "idle" || micState === "error" ? undefined : levels}
              animated={false}
              className={cn("text-limao h-16 w-full", micState === "idle" && "opacity-40")}
            />
            <p aria-live="polite" className="text-sm">
              {micState === "ok"
                ? "Ouvimos você! O microfone está funcionando."
                : micState === "testing"
                  ? "Fale alguma coisa…"
                  : "Microfone ainda não testado"}
            </p>
            {micState === "idle" || micState === "error" ? (
              <Button type="button" variant="accent" onClick={testMic}>
                <Mic aria-hidden /> Testar microfone
              </Button>
            ) : null}
          </div>
          {micError ? (
            <Alert variant="error">
              <p>{micError}</p>
            </Alert>
          ) : null}
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              size="lg"
              onClick={() => {
                stopRef.current();
                setStep(3);
              }}
            >
              {micState === "ok" ? "Continuar" : "Continuar sem testar"} <ArrowRight aria-hidden />
            </Button>
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>
              Voltar
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-semibold tracking-tight">Tudo pronto!</h1>
            <p className="text-muted-foreground">Como você quer começar?</p>
          </div>
          <div className="grid gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={() => finish("/recording")}
              className="bg-profundo text-gelo shadow-soft dark:bg-petroleo/60 flex items-center gap-4 rounded-2xl p-5 text-left transition-transform hover:scale-[1.01] disabled:opacity-60"
            >
              <span className="bg-record grid size-12 shrink-0 place-items-center rounded-full">
                <Mic className="size-5 text-white" aria-hidden />
              </span>
              <span>
                <span className="block font-semibold">Fazer minha primeira gravação</span>
                <span className="text-gelo/70 block text-sm">Uma reunião, ligação ou ideia rápida</span>
              </span>
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => finish("/import")}
              className="bg-card shadow-soft hover:bg-muted flex items-center gap-4 rounded-2xl border p-5 text-left transition-colors disabled:opacity-60"
            >
              <span className="bg-secondary text-primary grid size-12 shrink-0 place-items-center rounded-full">
                <Upload className="size-5" aria-hidden />
              </span>
              <span>
                <span className="block font-semibold">Importar um arquivo</span>
                <span className="text-muted-foreground block text-sm">Áudio do WhatsApp, ligação gravada ou vídeo</span>
              </span>
            </button>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            disabled={pending}
            onClick={() => finish("/dashboard")}
          >
            Ir para o início
          </Button>
        </div>
      ) : null}
    </div>
  );
}
