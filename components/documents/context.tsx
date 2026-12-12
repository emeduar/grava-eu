"use client";

import { createContext, useContext } from "react";
import type { AudioPlayerHandle } from "@/components/meetings/audio-player";
import type { MeetingDocuments, Segment, Speaker } from "@/lib/data/documents";

export type DocsContextValue = {
  meetingId: string;
  docs: MeetingDocuments;
  canEdit: boolean;
  speakerById: Map<string, Speaker>;
  segmentById: Map<string, Segment>;
  player: React.RefObject<AudioPlayerHandle | null>;
  /** Vai para outra aba (ex.: da evidência para a transcrição). */
  goTo: (tab: string, segmentId?: string) => void;
};

export const DocsContext = createContext<DocsContextValue | null>(null);

export function useDocs(): DocsContextValue {
  const v = useContext(DocsContext);
  if (!v) throw new Error("useDocs fora do DocsContext");
  return v;
}

/** Mensagens de erro das ações, em português simples. */
export function errorMessage(code: string): string {
  switch (code) {
    case "forbidden":
      return "Você não tem permissão para alterar esta conversa.";
    case "name_required":
      return "Digite o nome ou escolha um participante.";
    case "invalid_email":
      return "Confira o e-mail.";
    case "self_share":
      return "Esse é o seu próprio e-mail.";
    case "not_latest":
      return "Desfaça primeiro a alteração mais recente.";
    case "no_transcript":
      return "A conversa ainda não tem transcrição.";
    case "invalid_split":
      return "Escolha um ponto no meio da fala.";
    default:
      return "Não foi possível concluir. Tente de novo.";
  }
}
