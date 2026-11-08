import "server-only";
import { z } from "zod";
import { createServiceSupabase } from "@/lib/supabase/service";
import {
  MAX_DONATION_CENTS,
  normalizePayment,
  PaymentError,
  providerMoneyToCents,
} from "./domain";
import { createProvider } from "./provider";
import { applyPayment, findDonation } from "./service";

// A final remainder can be below the minimum donation amount (for example R$ 0,50).
export const refundSchema = z
  .object({
    amount_cents: z.number().int().min(1).max(MAX_DONATION_CENTS),
    idempotency_key: z.string().uuid(),
    payment_id: z
      .string()
      .regex(/^\d{1,30}$/)
      .optional(),
  })
  .strict();
export async function refundDonation(
  donationId: string,
  value: unknown,
  actorId: string,
  db = createServiceSupabase(),
  provider = createProvider(),
) {
  const input = refundSchema.parse(value);
  const donation = await findDonation(donationId, db);
  if (donation.live_mode !== provider.config.liveMode)
    throw new PaymentError(
      409,
      "A doação pertence a outro ambiente de pagamentos.",
      "environment_mismatch",
    );
  const { data: previous, error: previousError } = await db
    .from("refund_operations")
    .select("*")
    .eq("idempotency_key", input.idempotency_key)
    .maybeSingle();
  if (previousError)
    throw new PaymentError(
      503,
      "Não foi possível verificar esta operação.",
      "database_error",
    );
  if (
    previous &&
    (previous.donation_id !== donationId ||
      Number(previous.amount_cents) !== input.amount_cents ||
      (input.payment_id && previous.provider_payment_id !== input.payment_id))
  )
    throw new PaymentError(
      409,
      "A chave de reembolso já foi utilizada com outros dados.",
      "idempotency_conflict",
    );
  let paymentId = previous?.provider_payment_id as string | undefined;
  if (!paymentId) {
    const { data: transactions, error } = await db
      .from("payment_transactions")
      .select("provider_payment_id")
      .eq("donation_id", donationId)
      .eq("status", "approved");
    if (error)
      throw new PaymentError(
        503,
        "Não foi possível consultar os pagamentos.",
        "database_error",
      );
    const matches = (transactions ?? []).filter(
      (item: { provider_payment_id: string }) =>
        !input.payment_id || item.provider_payment_id === input.payment_id,
    );
    if (matches.length !== 1)
      throw new PaymentError(
        409,
        "Selecione uma transação aprovada para reembolsar.",
        "select_payment",
      );
    paymentId = String(matches[0].provider_payment_id);
  }
  const payment = await provider.getPayment(paymentId);
  const normalized = normalizePayment(payment, donation, provider.config);
  await applyPayment(payment, db, provider);
  // When retrying an uncertain provider call, its original key is replayed, even if the balance already changed.
  if (
    !previous &&
    (payment.status !== "approved" ||
      input.amount_cents >
        normalized.p_amount_cents - normalized.p_refunded_cents)
  )
    throw new PaymentError(
      409,
      "O valor supera o saldo disponível para reembolso.",
      "refund_balance",
    );
  if (!previous) {
    const { error } = await db.from("refund_operations").insert({
      donation_id: donationId,
      provider_payment_id: paymentId,
      idempotency_key: input.idempotency_key,
      amount_cents: input.amount_cents,
      actor_id: actorId,
      status: "requested",
    });
    if (error) {
      if (error.code === "23505")
        throw new PaymentError(
          409,
          "O reembolso está sendo processado. Reutilize a mesma solicitação.",
          "refund_in_progress",
        );
      throw new PaymentError(
        503,
        "Não foi possível registrar o reembolso.",
        "database_error",
      );
    }
  }
  const refund = previous?.provider_refund_id
    ? await provider.getRefund(paymentId, String(previous.provider_refund_id))
    : await provider.refund(
        paymentId,
        input.amount_cents,
        input.idempotency_key,
      );
  if (
    !refund.id ||
    String(refund.payment_id) !== paymentId ||
    providerMoneyToCents(refund.amount) !== input.amount_cents
  )
    throw new PaymentError(
      502,
      "Resposta de reembolso inconsistente; concilie a transação.",
      "refund_mismatch",
    );
  const { error: saveError } = await db
    .from("refund_operations")
    .update({
      provider_refund_id: String(refund.id),
      status: refund.status ?? "in_process",
      updated_at: new Date().toISOString(),
    })
    .eq("idempotency_key", input.idempotency_key);
  if (saveError)
    throw new PaymentError(
      503,
      "Reembolso enviado. Reutilize a mesma solicitação para consultar o resultado.",
      "database_error",
    );
  // Only this verified GET adjusts the balance. A refund request itself does not manufacture a financial result.
  await applyPayment(await provider.getPayment(paymentId), db, provider);
  return {
    ok: true,
    donation_id: donationId,
    refund_id: String(refund.id),
    status: refund.status ?? "in_process",
  };
}
