import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { assertSameOrigin, rateLimit } from "@/lib/security";
import { refundDonation } from "@/lib/payments/refunds";
import {
  paymentFailure,
  paymentJson,
  readPaymentJson,
} from "@/lib/payments/http";

export const runtime = "nodejs";
export const maxDuration = 60;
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
    return paymentJson(
      await refundDonation(id, await readPaymentJson(request), user.id),
    );
  } catch (error) {
    return paymentFailure(error);
  }
}
