import { assertSameOrigin, clientIp, rateLimit } from "@/lib/security";
import { createDonation } from "@/lib/payments/service";
import { paymentConfig } from "@/lib/payments/config";
import { isPortfolioMode } from "@/lib/publication-mode";
import { PaymentError } from "@/lib/payments/domain";
import {
  paymentFailure,
  paymentJson,
  readPaymentJson,
} from "@/lib/payments/http";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    if (isPortfolioMode())
      throw new PaymentError(
        503,
        "A campanha está em preparação. Doações ainda não estão disponíveis.",
        "portfolio_mode",
      );
    paymentConfig();
    await rateLimit(`donation-create:${clientIp(request)}`, 10, 600);
    return paymentJson(
      await createDonation(await readPaymentJson(request)),
      201,
    );
  } catch (error) {
    return paymentFailure(error);
  }
}
