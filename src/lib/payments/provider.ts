import "server-only";
import {
  MercadoPagoConfig,
  Payment,
  PaymentRefund,
  Preference,
  User,
} from "mercadopago";
import { createOrdersClient } from "./orders";
import { orderIdPattern } from "./provider-ids";
import { paymentConfig } from "./config";
import {
  PaymentError,
  safeCheckoutUrl,
  type DonationInput,
  type ProviderPayment,
} from "./domain";

export function createProvider() {
  const config = paymentConfig();
  const client = new MercadoPagoConfig({
    accessToken: config.accessToken,
    options: { timeout: 12000, maxRetries: 1 },
  });
  const payment = new Payment(client);
  const preference = new Preference(client);
  const orders =
    process.env.MERCADOPAGO_CHECKOUT_API === "orders"
      ? createOrdersClient(config)
      : null;
  return {
    config,
    ordersEnabled: Boolean(orders),
    async verifyRecipient() {
      const account = await new User(client).get();
      if (
        String(account.id) !== config.collectorId ||
        account.site_id !== "MLB"
      )
        throw new PaymentError(
          503,
          "A conta de recebimento não corresponde à configuração da campanha.",
          "recipient_mismatch",
        );
    },
    getPayment: async (id: string): Promise<ProviderPayment> => {
      if (!orderIdPattern.test(id))
        return payment.get({ id }) as Promise<ProviderPayment>;
      if (!orders)
        throw new PaymentError(
          503,
          "Orders não está habilitado.",
          "orders_disabled",
        );
      return orders.getPayment(id);
    },
    async searchPayments(donationId: string, offset = 0) {
      return payment.search({
        options: {
          external_reference: donationId,
          sort: "date_last_updated",
          criteria: "desc",
          limit: 50,
          offset,
        },
      });
    },
    async createPix(
      input: DonationInput,
      donationId: string,
      campaignName: string,
      expiresAt: string,
    ) {
      if (!config.pixEnabled)
        throw new PaymentError(
          409,
          "Pix indisponível para esta integração. Escolha o checkout do Mercado Pago.",
          "pix_unavailable",
        );
      return payment.create({
        body: {
          transaction_amount: input.amount_cents / 100,
          description: campaignName.slice(0, 100),
          payment_method_id: "pix",
          external_reference: donationId,
          date_of_expiration: expiresAt,
          notification_url: `${config.siteUrl}/api/webhooks/mercadopago`,
          payer: {
            email: input.email!,
            identification: { type: "CPF", number: input.cpf! },
          },
          metadata: { donation_id: donationId },
        },
        requestOptions: { idempotencyKey: input.idempotency_key },
      }) as Promise<ProviderPayment>;
    },
    async createCheckout(
      input: DonationInput,
      donationId: string,
      campaignName: string,
      expiresAt: string,
      recovering = false,
      beforeSubmit?: () => Promise<void>,
    ) {
      if (orders)
        return orders.createCheckout(
          input,
          donationId,
          campaignName,
          expiresAt,
          recovering,
          beforeSubmit,
        );
      // Preference creation is not a charge. Search before retrying an uncertain response rather than issuing another preference.
      const existing = await preference.search({
        options: { external_reference: donationId, limit: 10 },
      });
      const matches = existing.elements?.filter(
        (item) =>
          item.external_reference === donationId &&
          String(item.collector_id) === config.collectorId,
      );
      if ((matches?.length ?? 0) > 1)
        throw new PaymentError(
          409,
          "Mais de uma preferência encontrada. Este checkout precisa de revisão.",
          "duplicate_preferences",
        );
      const found = matches?.[0];
      let result;
      if (found) result = await preference.get({ preferenceId: found.id });
      else {
        if (recovering)
          throw new PaymentError(
            409,
            "A criação anterior ainda está sendo conciliada. Tente novamente em alguns instantes.",
            "creation_uncertain",
          );
        const returnUrl = `${config.siteUrl}/obrigado?donation=${donationId}`;
        await beforeSubmit?.();
        result = await preference.create({
          body: {
            items: [
              {
                id: donationId,
                title: `Doação — ${campaignName}`.slice(0, 120),
                quantity: 1,
                currency_id: "BRL",
                unit_price: input.amount_cents / 100,
              },
            ],
            external_reference: donationId,
            back_urls: {
              success: returnUrl,
              pending: returnUrl,
              failure: returnUrl,
            },
            auto_return: "approved",
            notification_url: `${config.siteUrl}/api/webhooks/mercadopago`,
            expires: true,
            expiration_date_to: expiresAt,
            payment_methods: {
              excluded_payment_types: [
                { id: "ticket" },
                ...(config.pixEnabled ? [{ id: "bank_transfer" }] : []),
                { id: "atm" },
              ],
              installments: 1,
            },
            ...(input.email ? { payer: { email: input.email } } : {}),
            metadata: { donation_id: donationId },
          },
          requestOptions: {
            idempotencyKey: input.idempotency_key,
            maxRetries: 0,
          },
        });
      }
      if (
        !result.id ||
        String(result.collector_id) !== config.collectorId ||
        result.external_reference !== donationId
      )
        throw new PaymentError(
          502,
          "Preferência de pagamento inválida.",
          "preference_mismatch",
        );
      return {
        preferenceId: result.id,
        checkoutUrl: safeCheckoutUrl(
          config.liveMode ? result.init_point : result.sandbox_init_point,
        ),
        expiresAt: result.expiration_date_to ?? expiresAt,
      };
    },
    refund: async (
      paymentId: string,
      amountCents: number,
      idempotencyKey: string,
    ) => {
      if (orderIdPattern.test(paymentId)) {
        if (!orders)
          throw new PaymentError(
            503,
            "Orders não está habilitado.",
            "orders_disabled",
          );
        return orders.refund(paymentId, amountCents, idempotencyKey);
      }
      return new PaymentRefund(client).create({
        payment_id: paymentId,
        body: { amount: amountCents / 100 },
        requestOptions: { idempotencyKey },
      });
    },
    getRefund: async (paymentId: string, refundId: string) => {
      if (orderIdPattern.test(paymentId)) {
        if (!orders)
          throw new PaymentError(
            503,
            "Orders não está habilitado.",
            "orders_disabled",
          );
        return orders.getRefund(paymentId, refundId);
      }
      return new PaymentRefund(client).get({
        payment_id: paymentId,
        refund_id: refundId,
      });
    },
  };
}
export type PaymentProvider = ReturnType<typeof createProvider>;
