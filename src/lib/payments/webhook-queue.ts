import "server-only";
import { randomUUID } from "node:crypto";
import { createServiceSupabase } from "@/lib/supabase/service";
import { PaymentError } from "./domain";
import type { PaymentProvider } from "./provider";
import { applyPayment } from "./service";

type Receipt = {
  provider_payment_id: string;
  live_mode: boolean;
  receipt_id: string;
  attempts: number;
};

export async function enqueueWebhook(
  paymentId: string,
  liveMode: boolean,
  db = createServiceSupabase(),
): Promise<Receipt> {
  const now = new Date().toISOString();
  const receipt = {
    provider_payment_id: paymentId,
    live_mode: liveMode,
    receipt_id: randomUUID(),
    attempts: 0,
  };
  const { error } = await db.from("payment_webhook_queue").upsert({
    ...receipt,
    received_at: now,
    next_attempt_at: now,
  });
  if (error)
    throw new PaymentError(
      503,
      "Não foi possível guardar o evento.",
      "webhook_queue_error",
    );
  return receipt;
}

export async function processWebhook(
  receipt: Receipt,
  provider: PaymentProvider,
  db = createServiceSupabase(),
): Promise<boolean> {
  const {
    provider_payment_id: id,
    live_mode: liveMode,
    receipt_id: receiptId,
  } = receipt;
  if (liveMode !== provider.config.liveMode) return false;
  try {
    await applyPayment(await provider.getPayment(id), db, provider);
  } catch (error) {
    if (!(
      error instanceof PaymentError &&
      ["not_found", "unrelated_payment"].includes(error.code)
    )) {
      const attempts = Math.min(20, receipt.attempts + 1);
      const delay = Math.min(86_400, 60 * 2 ** (attempts - 1));
      const result = await db
        .from("payment_webhook_queue")
        .update({
          attempts,
          next_attempt_at: new Date(Date.now() + delay * 1000).toISOString(),
        })
        .eq("provider_payment_id", id)
        .eq("live_mode", liveMode)
        .eq("receipt_id", receiptId);
      console.error("payment_webhook_deferred", {
        attempt: attempts,
        code: result.error
          ? "webhook_queue_error"
          : error instanceof PaymentError
            ? error.code
            : "provider_request_failed",
      });
      return false;
    }
  }
  // Only settle this receipt; a newer notification for the same payment remains queued.
  const { error } = await db
    .from("payment_webhook_queue")
    .delete()
    .eq("provider_payment_id", id)
    .eq("live_mode", liveMode)
    .eq("receipt_id", receiptId);
  return !error;
}

export async function processDueWebhooks(
  provider: PaymentProvider,
  db = createServiceSupabase(),
) {
  const { data, error } = await db
    .from("payment_webhook_queue")
    .select("provider_payment_id,live_mode,receipt_id,attempts,received_at")
    .eq("live_mode", provider.config.liveMode)
    .lte("next_attempt_at", new Date().toISOString())
    .order("next_attempt_at")
    .limit(20);
  if (error)
    throw new PaymentError(
      503,
      "Fila de notificações indisponível.",
      "webhook_queue_error",
    );
  const deadline = Date.now() + 40_000;
  let processed = 0;
  let pending = 0;
  for (const receipt of data ?? []) {
    if (Date.now() >= deadline) break;
    if (await processWebhook(receipt, provider, db)) processed++;
    else pending++;
  }
  return {
    processed,
    pending,
    selected: data?.length ?? 0,
    oldest_selected_at:
      data?.reduce<string | null>(
        (oldest, receipt) =>
          !oldest || receipt.received_at < oldest
            ? receipt.received_at
            : oldest,
        null,
      ) ?? null,
  };
}
