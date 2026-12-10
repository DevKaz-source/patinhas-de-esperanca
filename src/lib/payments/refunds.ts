import "server-only";
import { z } from "zod";
import { createServiceSupabase } from "@/lib/supabase/service";
import {
  MAX_DONATION_CENTS,
  PaymentError,
  providerMoneyToCents,
} from "./domain";
import { createProvider, type PaymentProvider } from "./provider";
import { paymentIdPattern } from "./provider-ids";
import { applyPayment, findDonation } from "./service";

// A final remainder can be below the minimum donation amount (for example R$ 0,50).
export const refundSchema = z
  .object({
    amount_cents: z.number().int().min(1).max(MAX_DONATION_CENTS),
    idempotency_key: z.string().uuid(),
    payment_id: z.string().regex(paymentIdPattern).optional(),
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
  if (String(payment.id) !== paymentId)
    throw new PaymentError(
      502,
      "O pagamento consultado não corresponde ao solicitado.",
      "provider_mismatch",
    );
  // Persist an authoritative snapshot before the database serializes competing reservations.
  await applyPayment(payment, db, provider);
  const { data: reservation, error: reserveError } = await db.rpc(
    "reserve_refund",
    {
      p_donation_id: donationId,
      p_payment_id: paymentId,
      p_idempotency_key: input.idempotency_key,
      p_amount_cents: input.amount_cents,
      p_actor_id: actorId,
    },
  );
  if (reserveError || !reservation)
    throw new PaymentError(
      503,
      "Não foi possível registrar o reembolso.",
      "database_error",
    );
  if (reservation.result === "conflict")
    throw new PaymentError(
      409,
      "A chave de reembolso já foi utilizada com outros dados.",
      "idempotency_conflict",
    );
  if (reservation.result === "balance")
    throw new PaymentError(
      409,
      "O valor supera o saldo disponível para reembolso.",
      "refund_balance",
    );
  const operation = reservation.operation as RefundOperation;
  let refund: Awaited<ReturnType<PaymentProvider["getRefund"]>>;
  if (operation.provider_refund_id) {
    refund = await provider.getRefund(paymentId, operation.provider_refund_id);
  } else {
    const { data: claimed, error: claimError } = await db.rpc(
      "claim_refund_submission",
      {
        p_idempotency_key: operation.idempotency_key,
      },
    );
    if (claimError)
      throw new PaymentError(
        503,
        "Não foi possível reservar o envio do reembolso.",
        "database_error",
      );
    if (!claimed)
      throw new PaymentError(
        409,
        "Reembolso em processamento ou pendente de revisão. Não inicie outro.",
        "refund_in_progress",
      );
    refund = await provider.refund(
      paymentId,
      input.amount_cents,
      operation.idempotency_key,
    );
  }
  const result = await saveObservation(operation, refund, db);
  // Only this verified GET adjusts the balance. A refund response alone never counts as a reflected debit.
  await applyPayment(await provider.getPayment(paymentId), db, provider);
  return { ok: true, donation_id: donationId, ...result };
}

type Database = ReturnType<typeof createServiceSupabase>;
type RefundOperation = {
  idempotency_key: string;
  provider_payment_id: string;
  provider_refund_id: string | null;
  amount_cents: number;
  status: string;
};
const knownStatuses = new Set([
  "approved",
  "completed",
  "pending",
  "in_process",
  "rejected",
  "failed",
]);

async function saveObservation(
  operation: RefundOperation,
  refund: Awaited<ReturnType<PaymentProvider["getRefund"]>>,
  db: Database,
) {
  if (
    !refund.id ||
    (operation.provider_refund_id &&
      String(refund.id) !== operation.provider_refund_id) ||
    String(refund.payment_id) !== operation.provider_payment_id ||
    providerMoneyToCents(refund.amount) !== Number(operation.amount_cents)
  )
    throw new PaymentError(
      502,
      "Resposta de reembolso inconsistente; concilie a transação.",
      "refund_mismatch",
    );
  const status =
    refund.status && knownStatuses.has(refund.status)
      ? refund.status
      : "in_process";
  const { data, error } = await db.rpc("record_refund_observation", {
    p_idempotency_key: operation.idempotency_key,
    p_refund_id: String(refund.id),
    p_status: status,
  });
  if (error || !data)
    throw new PaymentError(
      503,
      "Reembolso enviado. Reutilize a mesma solicitação para consultar o resultado.",
      "database_error",
    );
  return { refund_id: String(refund.id), status };
}

export async function reconcileRefundOperations(
  donationId: string,
  db = createServiceSupabase(),
  provider = createProvider(),
) {
  const { data, error } = await db
    .from("refund_operations")
    .select(
      "idempotency_key,provider_payment_id,provider_refund_id,amount_cents,status",
    )
    .eq("donation_id", donationId)
    .in("status", ["requested", "pending", "in_process"])
    .limit(25);
  if (error)
    throw new PaymentError(
      503,
      "Não foi possível consultar os reembolsos pendentes.",
      "database_error",
    );
  let updated = 0;
  let unresolved = 0;
  const deadline = Date.now() + 12_000;
  for (const operation of (data ?? []) as RefundOperation[]) {
    // A fuzzy match by amount or time is not authoritative. Never send a POST from the scheduler.
    if (!operation.provider_refund_id || Date.now() >= deadline) {
      unresolved++;
      continue;
    }
    try {
      // The caller already reconciled the donation and validated its environment.
      await saveObservation(
        operation,
        await provider.getRefund(
          operation.provider_payment_id,
          operation.provider_refund_id,
        ),
        db,
      );
      updated++;
    } catch {
      unresolved++;
    }
  }
  return { updated, unresolved };
}
