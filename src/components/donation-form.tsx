"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CreditCard,
  Heart,
  LoaderCircle,
  LockKeyhole,
  QrCode,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn, formatMoney } from "@/lib/utils";
import type { CampaignStatus } from "@/lib/types";
const amounts = [1000, 2500, 5000, 10000, 20000];
function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
export function DonationForm({
  campaignId,
  available,
  pixEnabled,
  status,
}: {
  campaignId: string;
  available: boolean;
  pixEnabled: boolean;
  status: CampaignStatus;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<number | null>(5000);
  const [custom, setCustom] = useState("");
  const [method, setMethod] = useState<"pix" | "card">(
    pixEnabled ? "pix" : "card",
  );
  const [anonymous, setAnonymous] = useState(true);
  const [publicAmount, setPublicAmount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const customCents = /^\d{1,6}([,.]\d{1,2})?$/.test(custom.trim())
    ? Math.round(Number(custom.replace(",", ".")) * 100)
    : 0;
  const cents = selected ?? customCents;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!available || busy) return;
    setError("");
    if (!Number.isSafeInteger(cents) || cents < 100 || cents > 10000000) {
      setError(
        "Informe um valor de R$ 1,00 até R$ 100.000,00, com até duas casas decimais.",
      );
      return;
    }
    const fields = new FormData(e.currentTarget);
    const body = {
      campaign_id: campaignId,
      amount_cents: cents,
      method,
      email: String(fields.get("email") || "").trim() || undefined,
      name: !anonymous ? String(fields.get("name") || "").trim() : undefined,
      cpf:
        method === "pix"
          ? String(fields.get("cpf") || "").replace(/\D/g, "")
          : undefined,
      is_anonymous: anonymous,
      public_name_consent: !anonymous,
      public_amount_consent: publicAmount,
    };
    setBusy(true);
    try {
      // Only opaque secrets and a salted request digest are retained, never donor form data.
      let prior: { key: string; token: string; digest: string } | null = null;
      try {
        prior = JSON.parse(
          sessionStorage.getItem("donation-attempt") || "null",
        );
      } catch {
        /* reset malformed browser-local state */
      }
      const token = prior?.token || randomToken();
      const digest = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(token + JSON.stringify(body)),
          ),
        ),
        (n) => n.toString(16).padStart(2, "0"),
      ).join("");
      const attempt =
        prior?.digest === digest
          ? prior
          : { key: crypto.randomUUID(), token, digest };
      sessionStorage.setItem("donation-attempt", JSON.stringify(attempt));
      const response = await fetch("/api/donations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...body,
          idempotency_key: attempt.key,
          access_token: attempt.token,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (result.code === "expired")
          sessionStorage.removeItem("donation-attempt");
        throw new Error(
          result.error ||
            "Não foi possível iniciar o pagamento. Tente novamente.",
        );
      }
      sessionStorage.setItem(`donation:${result.id}`, attempt.token);
      sessionStorage.removeItem("donation-attempt");
      if (result.checkout_url) {
        const checkout = new URL(result.checkout_url);
        if (
          checkout.protocol !== "https:" ||
          ![
            "www.mercadopago.com.br",
            "mercadopago.com.br",
            "sandbox.mercadopago.com.br",
            "sandbox.mercadopago.com",
            "www.mercadopago.com",
          ].includes(checkout.hostname)
        )
          throw new Error("Endereço de pagamento inválido.");
        window.location.assign(checkout.toString());
      } else router.push(`/obrigado?donation=${encodeURIComponent(result.id)}`);
    } catch (err) {
      const text =
        err instanceof Error
          ? err.message
          : "Não foi possível conectar. Tente novamente.";
      setError(text);
      toast.error(text);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rounded-[26px] border border-white bg-[#fdfdfb] p-6 shadow-[0_16px_50px_#3c573a0a] sm:p-9">
      <div className="mb-7 flex items-center justify-between">
        <div>
          <h3 className="text-xl font-semibold tracking-tight">
            Um gesto que faz diferença
          </h3>
          <p className="mt-2 text-xs text-muted-foreground">
            Escolha como você quer ajudar.
          </p>
        </div>
        <Heart
          size={23}
          strokeWidth={1.4}
          className="shrink-0 text-[#bc8366]"
        />
      </div>
      <form onSubmit={submit} className="space-y-6">
        <fieldset>
          <legend className="field-label mb-3">
            Qual valor você gostaria de doar?
          </legend>
          <div className="grid grid-cols-3 gap-2">
            {amounts.map((amount) => (
              <button
                key={amount}
                type="button"
                aria-pressed={selected === amount}
                onClick={() => setSelected(amount)}
                className={cn(
                  "min-h-12 rounded-xl border px-2 py-3 text-sm font-medium transition-colors",
                  selected === amount
                    ? "border-primary bg-primary text-white"
                    : "border-border hover:border-[#8a9e7b]",
                )}
              >
                {formatMoney(amount).replace(",00", "")}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={selected === null}
              onClick={() => setSelected(null)}
              className={cn(
                "min-h-12 rounded-xl border px-2 py-3 text-sm font-medium",
                selected === null
                  ? "border-primary bg-primary text-white"
                  : "border-border",
              )}
            >
              Outro valor
            </button>
          </div>
          {selected === null && (
            <div className="mt-3">
              <label htmlFor="custom-amount" className="field-label">
                Valor em reais
              </label>
              <input
                id="custom-amount"
                className="input"
                inputMode="decimal"
                placeholder="Ex.: 35,00"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                required
              />
            </div>
          )}
        </fieldset>
        <fieldset>
          <legend className="field-label mb-3">Forma de pagamento</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {pixEnabled && (
              <button
                type="button"
                aria-pressed={method === "pix"}
                onClick={() => setMethod("pix")}
                className={cn(
                  "flex min-h-14 items-center justify-center gap-2 rounded-xl border text-sm",
                  method === "pix"
                    ? "border-[#71925b] bg-[#f0f4e9]"
                    : "border-border",
                )}
              >
                <QrCode size={18} /> Pix
              </button>
            )}
            <button
              type="button"
              aria-pressed={method === "card"}
              onClick={() => setMethod("card")}
              className={cn(
                "flex min-h-14 items-center justify-center gap-2 rounded-xl border px-3 text-xs",
                method === "card"
                  ? "border-[#71925b] bg-[#f0f4e9]"
                  : "border-border",
                !pixEnabled && "sm:col-span-2",
              )}
            >
              <CreditCard size={18} /> Cartão / Mercado Pago
            </button>
          </div>
          {!pixEnabled && (
            <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
              As formas disponíveis são apresentadas no checkout oficial.
            </p>
          )}
        </fieldset>
        {available && (
          <>
            <div>
              <label htmlFor="donor-email" className="field-label">
                E-mail{" "}
                {method === "card" && (
                  <span className="font-normal">(opcional)</span>
                )}
              </label>
              <input
                className="input"
                id="donor-email"
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                required={method === "pix"}
                placeholder="voce@exemplo.com"
              />
              <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                Usado para processar o pagamento. Nunca será publicado.
              </p>
            </div>
            {method === "pix" && (
              <div>
                <label htmlFor="donor-cpf" className="field-label">
                  CPF do pagador
                </label>
                <input
                  className="input"
                  id="donor-cpf"
                  name="cpf"
                  inputMode="numeric"
                  maxLength={14}
                  placeholder="000.000.000-00"
                  required
                />
                <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                  Enviado ao Mercado Pago para gerar o Pix. Não é armazenado por
                  este site.
                </p>
              </div>
            )}
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 text-xs leading-5">
                <input
                  type="checkbox"
                  checked={anonymous}
                  onChange={(e) => setAnonymous(e.target.checked)}
                  className="mt-1 size-4 accent-primary"
                />{" "}
                Prefiro doar anonimamente
              </label>
              {!anonymous && (
                <>
                  <label htmlFor="donor-name" className="field-label">
                    Nome que autorizo divulgar
                  </label>
                  <input
                    className="input"
                    id="donor-name"
                    name="name"
                    maxLength={80}
                    required
                    placeholder="Seu nome"
                  />
                  <p className="text-[11px] leading-5 text-muted-foreground">
                    Ao preencher, você autoriza a exibição deste nome como
                    apoiador. Pode revogar a autorização pelo contato da
                    campanha.
                  </p>
                </>
              )}
              <label className="flex items-start gap-2.5 text-xs leading-5">
                <input
                  type="checkbox"
                  checked={publicAmount}
                  onChange={(e) => setPublicAmount(e.target.checked)}
                  className="mt-1 size-4 accent-primary"
                />{" "}
                Autorizo a divulgação do valor individual da minha contribuição
                (opcional).
              </label>
            </div>
          </>
        )}
        {!available && (
          <div
            role="status"
            className="rounded-xl border border-[#e1ddcb] bg-[#f7f3e8] p-4 text-xs leading-6 text-[#75674e]"
          >
            {status === "paused"
              ? "As doações estão temporariamente pausadas pela responsável."
              : status === "closed"
                ? "Esta campanha foi encerrada. Obrigado por fazer parte desta história."
                : "As doações ainda não estão abertas. A responsável está concluindo as informações e a configuração de recebimento."}
          </div>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-red-50 p-3 text-sm text-red-800"
          >
            {error}
          </p>
        )}
        <Button className="w-full" disabled={!available || busy} type="submit">
          {busy ? (
            <LoaderCircle className="animate-spin" size={16} />
          ) : (
            <Heart size={16} />
          )}
          {busy
            ? "Preparando seu pagamento…"
            : available
              ? `Doar ${cents ? formatMoney(cents) : ""}`
              : "Doações em breve"}
          {!busy && <ArrowUpRight size={17} />}
        </Button>
        <p className="flex items-center justify-center gap-1.5 text-center text-[10px] text-muted-foreground">
          <LockKeyhole size={12} /> Dados de cartão informados somente no
          Mercado Pago.
        </p>
        <p className="text-center text-[10px] leading-5 text-muted-foreground">
          Ao continuar, consulte como seus dados são tratados na{" "}
          <a href="/privacidade" className="text-link">
            Política de Privacidade
          </a>
          .
        </p>
      </form>
    </div>
  );
}
