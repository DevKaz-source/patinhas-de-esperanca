import { paymentConfig } from "@/lib/payments/config";
import { createProvider } from "@/lib/payments/provider";
import { applyPayment } from "@/lib/payments/service";
import {
  paymentFailure,
  paymentJson,
  readPaymentJson,
} from "@/lib/payments/http";
import { verifyWebhook } from "@/lib/payments/webhook";
import { PaymentError } from "@/lib/payments/domain";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    const config = paymentConfig();
    const id = verifyWebhook(
      request,
      await readPaymentJson(request),
      config.webhookSecret,
    );
    if (!id) return paymentJson({ received: true, ignored: true });
    const provider = createProvider();
    await applyPayment(await provider.getPayment(id), undefined, provider);
    return paymentJson({ received: true });
  } catch (error) {
    // Other legitimate payments belonging to the same receiver are outside this campaign.
    if (
      error instanceof PaymentError &&
      ["not_found", "unrelated_payment"].includes(error.code)
    )
      return paymentJson({ received: true, ignored: true });
    console.error("payment_webhook_failed", {
      code:
        error instanceof PaymentError ? error.code : "provider_request_failed",
    });
    return paymentFailure(error);
  }
}
