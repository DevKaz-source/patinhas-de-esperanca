import { timingSafeEqual } from "node:crypto";
import { createServiceSupabase } from "@/lib/supabase/service";
import { processDueWebhooks } from "@/lib/payments/webhook-queue";
import { reconcileRefundOperations } from "@/lib/payments/refunds";
import { reconcileDonation } from "@/lib/payments/service";
import { createProvider } from "@/lib/payments/provider";
import { paymentFailure, paymentJson } from "@/lib/payments/http";
import { PaymentError } from "@/lib/payments/domain";

export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const expected = `Bearer ${secret ?? ""}`;
    const actual = request.headers.get("authorization") ?? "";
    if (
      !secret ||
      secret.length < 32 ||
      actual.length !== expected.length ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
    )
      throw new PaymentError(401, "Não autorizado.", "unauthorized");
    const db = createServiceSupabase();
    const provider = createProvider();
    const webhooks = await processDueWebhooks(provider, db);
    // Oldest checked rows first: every donation, including approved/refunded, is eventually revisited.
    const { data, error } = await db
      .from("donations")
      .select("id")
      .eq("live_mode", provider.config.liveMode)
      .order("last_reconciled_at", { ascending: true, nullsFirst: true })
      .order("created_at", { ascending: true })
      .limit(
        Math.min(
          250,
          Math.max(25, Number(process.env.RECONCILE_BATCH_SIZE) || 100),
        ),
      );
    if (error)
      throw new PaymentError(
        503,
        "Conciliação indisponível.",
        "database_error",
      );
    const started = Date.now();
    let reconciled = 0;
    let failed = 0;
    let refundsReconciled = 0;
    let refundsUnresolved = 0;
    for (const donation of data ?? []) {
      if (Date.now() - started > 220_000) break;
      try {
        await reconcileDonation(donation.id, db, provider);
        reconciled++;
        if (Date.now() - started > 200_000) continue;
        const refunds = await reconcileRefundOperations(
          donation.id,
          db,
          provider,
        );
        refundsReconciled += refunds.updated;
        refundsUnresolved += refunds.unresolved;
      } catch (error) {
        failed++;
        console.error("scheduled_reconciliation_failed", {
          donation_id: donation.id,
          code:
            error instanceof PaymentError
              ? error.code
              : "provider_request_failed",
        });
        // Rotate failures too so one bad record cannot permanently starve the queue.
        await db
          .from("donations")
          .update({ last_reconciled_at: new Date().toISOString() })
          .eq("id", donation.id);
      }
    }
    return paymentJson(
      {
        reconciled,
        failed,
        refundsReconciled,
        refundsUnresolved,
        selected: data?.length ?? 0,
        webhooks,
      },
      failed ? 207 : 200,
    );
  } catch (error) {
    return paymentFailure(error);
  }
}
