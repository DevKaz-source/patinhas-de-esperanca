import { after } from "next/server";
import { paymentConfig } from "@/lib/payments/config";
import { createProvider } from "@/lib/payments/provider";
import { enqueueWebhook, processWebhook } from "@/lib/payments/webhook-queue";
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
    const receipt = await enqueueWebhook(id, config.liveMode);
    after(async () => {
      try {
        await processWebhook(receipt, provider);
      } catch {
        // The receipt was persisted before acknowledgement and remains available to the cron.
        console.error("payment_webhook_background_failed");
      }
    });
    return paymentJson({ received: true });
  } catch (error) {
    console.error("payment_webhook_failed", {
      code:
        error instanceof PaymentError ? error.code : "provider_request_failed",
    });
    return paymentFailure(error);
  }
}
