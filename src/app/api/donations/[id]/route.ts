import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/security";
import { readDonation } from "@/lib/payments/service";
import { paymentFailure, paymentJson } from "@/lib/payments/http";
import { PaymentError } from "@/lib/payments/domain";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const id = z
      .string()
      .uuid()
      .parse((await context.params).id);
    const token = request.headers
      .get("authorization")
      ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (!token)
      throw new PaymentError(404, "Doação não encontrada.", "not_found");
    await rateLimit(`donation-read:${clientIp(request)}`, 90, 60);
    return paymentJson(await readDonation(id, token));
  } catch (error) {
    return paymentFailure(error);
  }
}
