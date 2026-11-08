import "server-only";
import { PaymentError } from "./domain";

export function paymentConfig() {
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  const collectorId = process.env.MERCADOPAGO_COLLECTOR_ID;
  const environment = process.env.MERCADOPAGO_ENVIRONMENT;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (
    !accessToken ||
    !webhookSecret ||
    !collectorId ||
    !/^\d+$/.test(collectorId) ||
    !["test", "production"].includes(environment ?? "") ||
    !siteUrl
  )
    throw new PaymentError(
      503,
      "As doações estão temporariamente indisponíveis. A configuração do processador precisa ser concluída.",
      "payments_not_configured",
    );
  const url = new URL(siteUrl);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new PaymentError(
      503,
      "O domínio HTTPS de pagamentos ainda não foi configurado.",
      "payments_not_configured",
    );
  return {
    accessToken,
    webhookSecret,
    collectorId,
    liveMode: environment === "production",
    siteUrl: url.origin,
    pixEnabled: process.env.MERCADOPAGO_PIX_ENABLED === "true",
  };
}
