import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { assertSameOrigin, rateLimit } from "@/lib/security";
import { createServiceSupabase } from "@/lib/supabase/service";
import { createProvider } from "@/lib/payments/provider";
import { findDonation } from "@/lib/payments/service";
import { PaymentError } from "@/lib/payments/domain";
import { refundDonation } from "@/lib/payments/refunds";
import {
  paymentFailure,
  paymentJson,
  readPaymentJson,
} from "@/lib/payments/http";

export const runtime = "nodejs";
export const maxDuration = 60;
const resumeSchema = z
  .object({ resume_operation_id: z.string().uuid() })
  .strict();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { user } = await requireAdmin("owner");
    await rateLimit(`refund-status:${user.id}`, 60, 60);
    const id = z
      .string()
      .uuid()
      .parse((await context.params).id);
    const db = createServiceSupabase();
    const donation = await findDonation(id, db);
    if (donation.live_mode !== createProvider().config.liveMode)
      throw new PaymentError(
        409,
        "A doação pertence a outro ambiente.",
        "environment_mismatch",
      );
    const { data, error } = await db
      .from("refund_operations")
      .select(
        "id,provider_payment_id,amount_cents,status,provider_refund_id,submission_started_at,reflected_at",
      )
      .eq("donation_id", id)
      .is("reflected_at", null)
      .not("status", "in", "(rejected,failed)")
      .order("created_at", { ascending: false })
      .limit(25);
    if (error)
      throw new PaymentError(
        503,
        "Reembolsos indisponíveis.",
        "database_error",
      );
    return paymentJson({
      operations: (data ?? []).map(
        ({ submission_started_at, ...operation }) => ({
          ...operation,
          needs_review:
            !operation.provider_refund_id &&
            !!submission_started_at &&
            Date.now() - Date.parse(submission_started_at) >= 15 * 60_000,
        }),
      ),
    });
  } catch (error) {
    return paymentFailure(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireAdmin("owner");
    await rateLimit(`refund:${user.id}`, 10, 600);
    const id = z
      .string()
      .uuid()
      .parse((await context.params).id);
    const payload = await readPaymentJson(request);
    const resume = resumeSchema.safeParse(payload);
    if (!resume.success)
      return paymentJson(await refundDonation(id, payload, user.id));
    const db = createServiceSupabase();
    const { data, error } = await db
      .from("refund_operations")
      .select("provider_payment_id,amount_cents,idempotency_key")
      .eq("id", resume.data.resume_operation_id)
      .eq("donation_id", id)
      .maybeSingle();
    if (error)
      throw new PaymentError(
        503,
        "Reembolsos indisponíveis.",
        "database_error",
      );
    if (!data)
      throw new PaymentError(404, "Operação não encontrada.", "not_found");
    return paymentJson(
      await refundDonation(
        id,
        {
          payment_id: data.provider_payment_id,
          amount_cents: Number(data.amount_cents),
          idempotency_key: data.idempotency_key,
        },
        user.id,
        db,
      ),
    );
  } catch (error) {
    return paymentFailure(error);
  }
}
