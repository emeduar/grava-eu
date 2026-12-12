"use client";

import { RefreshCw } from "lucide-react";
import { Component, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";

/** Isola falhas de uma seção para não derrubar a página inteira. */
export class SectionBoundary extends Component<{ children: ReactNode; label: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert variant="error">
        <div className="flex w-full items-center justify-between gap-3">
          <span>Não foi possível carregar {this.props.label}.</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
          >
            <RefreshCw className="size-3.5" aria-hidden /> Tentar de novo
          </button>
        </div>
      </Alert>
    );
  }
}
