"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Clock3,
  Copy,
  Heart,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils";
type Payment = {
  id: string;
  status: string;
  confirmed: boolean;
  amount_cents: number;
  refunded_cents?: number;
  method: string;
  pix?: { code: string; qr_base64: string; expires_at?: string };
  expires_at?: string;
};
export function PaymentStatus({
  id,
  message,
}: {
  id?: string;
  message: string;
}) {
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(id));
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const refresh = useCallback(async () => {
    if (!id) return;
    const token = sessionStorage.getItem(`donation:${id}`);
    if (!token) {
      setError(
        "Para proteger sua privacidade, o status só pode ser consultado no navegador em que você iniciou a doação. O retorno do checkout, sozinho, não confirma um pagamento.",
      );
      setLoading(false);
      return;
    }
    setRefreshing(true);
    try {
      const response = await fetch(`/api/donations/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Status temporariamente indisponível.");
      setPayment(data);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao consultar pagamento.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);
  useEffect(() => {
    const initial = setTimeout(() => void refresh(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 15000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
      clearInterval(tick);
    };
  }, [refresh]);
  const expires = payment?.pix?.expires_at || payment?.expires_at;
  const left = expires
    ? Math.max(0, Math.ceil((new Date(expires).getTime() - now) / 1000))
    : null;
  const terminalFailure =
    payment &&
    ["rejected", "cancelled", "expired", "refunded", "charged_back"].includes(
      payment.status,
    );
  const confirmed = payment?.confirmed && !terminalFailure;
  async function copy() {
    try {
      await navigator.clipboard.writeText(payment?.pix?.code || "");
      toast.success("Código Pix copiado.");
    } catch {
      toast.error("Não foi possível copiar. Selecione o código abaixo.");
    }
  }
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-border bg-white p-7 text-center sm:p-10">
      <div className="mx-auto mb-6 flex size-16 items-center justify-center rounded-full bg-secondary">
        {loading ? (
          <LoaderCircle size={28} className="animate-spin" />
        ) : confirmed ? (
          <Check size={30} className="text-[#52743b]" />
        ) : terminalFailure || error ? (
          <TriangleAlert size={27} className="text-[#b47b55]" />
        ) : (
          <Clock3 size={28} className="text-[#789363]" />
        )}
      </div>
      <p className="eyebrow mb-3 text-muted-foreground">
        {confirmed
          ? "Um gesto de cuidado recebido"
          : "Acompanhamento da sua doação"}
      </p>
      <h1 className="section-title">
        {loading
          ? "Consultando pagamento…"
          : confirmed
            ? "Sua ajuda chegou."
            : terminalFailure
              ? {
                  rejected: "Pagamento não aprovado",
                  cancelled: "Pagamento cancelado",
                  expired: "Cobrança expirada",
                  refunded: "Pagamento reembolsado",
                  charged_back: "Pagamento contestado",
                }[payment.status]
              : id
                ? "Aguardando confirmação"
                : "Obrigado por estar aqui."}
      </h1>
      <p className="mt-5 text-sm leading-7 text-muted-foreground">
        {confirmed
          ? message
          : terminalFailure
            ? "A arrecadação considera apenas os valores efetivamente confirmados após reembolsos e contestações."
            : "A confirmação aparece aqui somente após a consulta segura ao Mercado Pago. Você pode acompanhar nesta página."}
      </p>
      {payment && (
        <div className="mt-5 rounded-xl bg-[#f4f5ee] px-4 py-3">
          <p className="text-xl font-semibold">
            {formatMoney(payment.amount_cents)}
          </p>
          {Number(payment.refunded_cents) > 0 && (
            <p className="mt-1 text-xs">
              Reembolsado: {formatMoney(payment.refunded_cents || 0)}
            </p>
          )}
          <p className="mt-1 break-all text-[10px] text-muted-foreground">
            Identificador: {payment.id}
          </p>
        </div>
      )}
      {payment?.pix && !confirmed && !terminalFailure && (
        <div className="mt-6">
          <p className="mb-4 text-sm">
            Abra o aplicativo do seu banco e escaneie o QR Code ou use o Pix
            Copia e Cola.
          </p>
          {payment.pix.qr_base64 && (
            <Image
              width={220}
              height={220}
              alt="QR Code do seu pagamento Pix"
              src={`data:image/png;base64,${payment.pix.qr_base64}`}
              unoptimized
              className="mx-auto rounded-xl"
            />
          )}
          {left !== null && (
            <p role="status" className="my-4 text-xs text-muted-foreground">
              {left > 0
                ? `Expira em ${Math.floor(left / 60)}min ${left % 60}s`
                : "Prazo do QR Code encerrado. Consulte o status antes de iniciar outra doação."}
            </p>
          )}
          <label htmlFor="pix-code" className="field-label mt-5 text-left">
            Pix Copia e Cola
          </label>
          <textarea
            id="pix-code"
            readOnly
            value={payment.pix.code}
            rows={3}
            className="input break-all text-xs"
          />
          <Button className="mt-3 w-full" onClick={copy} disabled={left === 0}>
            <Copy size={16} /> Copiar código Pix
          </Button>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-[#faf2e9] p-4 text-left text-xs leading-6 text-[#7b654f]"
        >
          {error}
        </p>
      )}
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {id && (
          <Button
            variant="outline"
            onClick={() => void refresh()}
            disabled={refreshing}
          >
            <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} />{" "}
            Atualizar status
          </Button>
        )}
        <Button variant="secondary" asChild>
          <Link href="/">
            <Heart size={15} /> Voltar à campanha
          </Link>
        </Button>
      </div>
      <p className="mt-6 text-[10px] leading-5 text-muted-foreground">
        Este site não envia comprovante fiscal nem promete dedução tributária. O
        recibo de pagamento pode ser consultado no Mercado Pago.
      </p>
    </div>
  );
}
