"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { copyLabels, readPageCopy, type PageCopy } from "@/lib/site-copy";
export function SiteCopyForm() {
  const [form, setForm] = useState<PageCopy>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/admin/site-copy")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (active) setForm(readPageCopy(data));
      })
      .catch(() => {
        if (active)
          setError(
            "Não foi possível carregar os textos. Reabra esta aba para tentar novamente.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/admin/site-copy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      toast.success("Textos da página atualizados.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível salvar.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={save}
      className="mt-10 space-y-5 rounded-2xl border border-border bg-white p-6"
    >
      <h3 className="text-xl font-semibold">Textos das seções do site</h3>
      <p className="text-sm text-muted-foreground">
        Personalize os títulos e introduções. Deixe um campo vazio para usar o
        texto padrão. O título principal e a história são configurados acima.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Carregando textos…</p>
      ) : (
        Object.entries(copyLabels).map(([key, label]) => (
          <label key={key} className="grid gap-2 text-sm font-medium">
            <span>{label}</span>
            <textarea
              className="input"
              rows={key.endsWith("_title") ? 2 : 3}
              maxLength={key.endsWith("_title") ? 160 : 800}
              value={form[key as keyof PageCopy] ?? ""}
              onChange={(event) =>
                setForm({ ...form, [key]: event.target.value })
              }
            />
          </label>
        ))
      )}
      <button
        className="button button-primary"
        disabled={loading || busy || Boolean(error)}
      >
        {busy ? "Salvando…" : "Salvar textos das seções"}
      </button>
    </form>
  );
}
