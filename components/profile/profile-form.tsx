"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { updateProfile } from "@/app/(app)/profile/actions";
import { Field } from "@/components/auth/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { profileSchema, type ProfileFormInput, type ProfileInput } from "@/lib/validation/profile";

export function ProfileForm({ defaults }: { defaults: ProfileFormInput }) {
  const router = useRouter();
  const form = useForm<ProfileFormInput, unknown, ProfileInput>({ resolver: zodResolver(profileSchema), defaultValues: defaults });
  const { errors, isSubmitting, isDirty } = form.formState;

  async function onSubmit(values: ProfileInput) {
    const result = await updateProfile({
      fullName: values.fullName,
      displayName: values.displayName ?? "",
      phone: values.phone ?? "",
      company: values.company ?? "",
      jobTitle: values.jobTitle ?? "",
      city: values.city ?? "",
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Perfil atualizado.");
    form.reset(form.getValues());
    router.refresh();
  }

  const fields: { name: keyof ProfileFormInput; label: string; autoComplete?: string; type?: string }[] = [
    { name: "fullName", label: "Nome completo", autoComplete: "name" },
    { name: "displayName", label: "Como prefere ser chamado", autoComplete: "nickname" },
    { name: "phone", label: "Telefone (opcional)", autoComplete: "tel", type: "tel" },
    { name: "company", label: "Empresa (opcional)", autoComplete: "organization" },
    { name: "jobTitle", label: "Cargo (opcional)", autoComplete: "organization-title" },
    { name: "city", label: "Cidade (opcional)", autoComplete: "address-level2" },
  ];

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <Field key={f.name} id={f.name} label={f.label} error={errors[f.name]?.message}>
            <Input
              id={f.name}
              type={f.type ?? "text"}
              autoComplete={f.autoComplete}
              aria-invalid={!!errors[f.name]}
              {...form.register(f.name)}
            />
          </Field>
        ))}
      </div>
      <Button type="submit" disabled={isSubmitting || !isDirty}>
        {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Salvar alterações
      </Button>
    </form>
  );
}
