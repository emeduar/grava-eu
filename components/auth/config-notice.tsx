import { TriangleAlert } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { isSupabaseConfigured } from "@/lib/env";

/** Mostra um aviso claro quando o Supabase ainda não foi configurado no ambiente. */
export function ConfigNotice() {
  if (isSupabaseConfigured()) return null;
  return (
    <Alert variant="warning" className="mb-6">
      <TriangleAlert aria-hidden />
      <div>
        <p className="font-medium">Autenticação ainda não configurada</p>
        <p className="text-muted-foreground">
          Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY no ambiente para ativar o login.
        </p>
      </div>
    </Alert>
  );
}
