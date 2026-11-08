"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function LoginForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error ?? "Não foi possível entrar.");
      router.replace("/admin");
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-5">
      <label className="block text-sm font-medium">
        E-mail
        <input
          className="input mt-2 w-full"
          type="email"
          name="email"
          required
          autoComplete="username"
          maxLength={200}
        />
      </label>
      <label className="block text-sm font-medium">
        Senha
        <input
          className="input mt-2 w-full"
          type="password"
          name="password"
          required
          autoComplete="current-password"
          maxLength={200}
        />
      </label>
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      <button
        className="button button-primary w-full justify-center"
        disabled={busy}
      >
        {busy ? "Entrando…" : "Entrar no painel"}
      </button>
      <p className="text-xs leading-5 text-stone-500">
        O cadastro é feito pela responsável pela plataforma. Para recuperar o
        acesso, solicite a recuperação da conta no Supabase Auth ao
        administrador.
      </p>
    </form>
  );
}
