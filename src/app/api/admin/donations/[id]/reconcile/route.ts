import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { assertSameOrigin, rateLimit } from "@/lib/security";
import { reconcileRefundOperations } from "@/lib/payments/refunds";
import { reconcileDonation } from "@/lib/payments/service";
import { paymentFailure, paymentJson } from "@/lib/payments/http";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireAdmin("owner");
    await rateLimit(`reconcile:${user.id}`, 20, 60);
    const id = z
      .string()
      .uuid()
      .parse((await context.params).id);
    const donation = await reconcileDonation(id);
    return paymentJson({
      ...donation,
      refunds: await reconcileRefundOperations(id),
    });
  } catch (error) {
    return paymentFailure(error);
  }
}
