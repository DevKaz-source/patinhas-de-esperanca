import "server-only";
import {
  PaymentError,
  providerMoneyToCents,
  safeCheckoutUrl,
  type DonationInput,
  type ProviderPayment,
} from "./domain";
import { paymentConfig } from "./config";

import { orderIdPattern } from "./provider-ids";
type Config = ReturnType<typeof paymentConfig>;
type Refund = {
  id?: string;
  transaction_id?: string;
  status?: string;
  amount?: string;
};
type Order = {
  id?: string;
  external_reference?: string;
  user_id?: string;
  currency?: string;
  total_amount?: string;
  total_paid_amount?: string;
  status?: string;
  status_detail?: string;
  checkout_url?: string;
  last_updated_date?: string;
  transactions?: {
    payments?: {
      id?: string;
      status?: string;
      status_detail?: string;
      payment_method?: { id?: string; type?: string };
    }[];
    refunds?: Refund[];
  };
};
function inconsistent(): never {
  throw new PaymentError(
    502,
    "Resposta de Orders inconsistente.",
    "order_mismatch",
  );
}
function validateOrder(order: Order, config: Config, expectedId?: string) {
  if (
    !order?.id ||
    !orderIdPattern.test(order.id) ||
    !order.id.startsWith("ORDTST") ||
    (expectedId && order.id !== expectedId) ||
    String(order.user_id) !== config.collectorId ||
    order.currency !== "BRL" ||
    !order.external_reference
  )
    inconsistent();
}
const decimal = (cents: number) => (cents / 100).toFixed(2);
const settled = (r: Refund) =>
  ["processed", "approved", "completed", "refunded"].includes(r.status ?? "");

export function toProviderPayment(
  order: Order,
  config: Config,
): ProviderPayment {
  validateOrder(order, config);
  const amount = providerMoneyToCents(order.total_amount);
  const paid = providerMoneyToCents(order.total_paid_amount ?? "0");
  const refundRows = (order.transactions?.refunds ?? []).filter(settled);
  const refunds = new Map<string, number>();
  for (const item of refundRows) {
    if (
      !item.id ||
      !/^REF[0-9A-Z]{20,50}$/.test(item.id) ||
      refunds.has(item.id)
    )
      inconsistent();
    refunds.set(item.id, providerMoneyToCents(item.amount));
  }
  const refunded = [...refunds.values()].reduce((sum, n) => sum + n, 0);
  const detail = order.status_detail;
  let status: string;
  switch (order.status) {
    case "created":
      status = "pending";
      break;
    case "processing":
      status = "in_process";
      break;
    case "action_required":
      status = detail === "waiting_capture" ? "authorized" : "in_process";
      break;
    case "failed":
      status = "rejected";
      break;
    case "expired":
    case "canceled":
    case "cancelled":
      status = "cancelled";
      break;
    case "charged_back":
      status = "charged_back";
      break;
    case "refunded":
      if (refunded !== amount) inconsistent();
      status = "refunded";
      break;
    case "processed":
      if (
        !["accredited", "partially_refunded"].includes(detail ?? "") ||
        paid !== amount ||
        (detail === "partially_refunded"
          ? refunded <= 0 || refunded >= amount
          : refunded !== 0)
      )
        inconsistent();
      status = "approved";
      break;
    default:
      return inconsistent();
  }
  if (refunded > amount) inconsistent();
  const payment = order.transactions?.payments?.find(
    (p) => p.status === "processed",
  );
  return {
    id: order.id,
    external_reference: order.external_reference,
    collector_id: order.user_id,
    currency_id: order.currency,
    live_mode: false,
    transaction_amount: order.total_amount,
    transaction_amount_refunded: decimal(refunded),
    refunds: [...refunds].map(([id, cents]) => ({
      id,
      amount: decimal(cents),
      status: "completed",
    })),
    status,
    status_detail: detail,
    date_last_updated: order.last_updated_date,
    payment_method_id: payment?.payment_method?.id,
    payment_type_id: payment?.payment_method?.type,
    // Checkout Orders does not expose actual settlement fees in its order snapshot.
    transaction_details: { net_received_amount: 0 },
  };
}

export function createOrdersClient(config: Config) {
  const requiresSandboxIdentity = config.accessToken.startsWith("APP_USR-");
  if (
    config.liveMode ||
    process.env.VERCEL_ENV === "production" ||
    (!requiresSandboxIdentity && !config.accessToken.startsWith("TEST-"))
  )
    throw new PaymentError(
      503,
      "Orders está restrito a credenciais de teste.",
      "orders_test_only",
    );
  async function verifySandboxIdentity() {
    if (!requiresSandboxIdentity) return;
    const response = await fetch("https://api.mercadolibre.com/users/me", {
      headers: { Authorization: `Bearer ${config.accessToken}`, Accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const user = response.ok
      ? ((await response.json()) as { id?: number | string; site_id?: string; tags?: unknown })
      : null;
    if (
      !user ||
      String(user.id) !== config.collectorId ||
      user.site_id !== "MLB" ||
      !Array.isArray(user.tags) ||
      !user.tags.includes("test_user")
    )
      throw new PaymentError(
        503,
        "Não foi possível confirmar a conta de teste do Mercado Pago.",
        "orders_test_identity_unverified",
      );
  }
  async function request<T>(
    path: string,
    body?: object,
    key?: string,
  ): Promise<T> {
    const response = await fetch(
      `https://api.mercadopago.com/v1/orders${path}`,
      {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(key ? { "X-Idempotency-Key": key } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      },
    );
    if (!response.ok)
      throw new PaymentError(
        502,
        "Mercado Pago não concluiu a operação.",
        `orders_http_${response.status}`,
      );
    return (await response.json()) as T;
  }
  async function get(id: string) {
    if (!orderIdPattern.test(id) || !id.startsWith("ORDTST")) inconsistent();
    await verifySandboxIdentity();
    const result = await request<Order>(`/${id}`);
    validateOrder(result, config, id);
    return result;
  }
  function checkoutResult(
    result: Order,
    donationId: string,
    cents: number,
    expiresAt: string,
  ) {
    validateOrder(result, config);
    if (
      result.external_reference !== donationId ||
      providerMoneyToCents(result.total_amount) !== cents
    )
      inconsistent();
    const checkoutUrl = safeCheckoutUrl(result.checkout_url);
    const url = new URL(checkoutUrl);
    if (
      url.username ||
      url.password ||
      url.port ||
      url.pathname !== "/checkout/v1/redirect" ||
      url.searchParams.getAll("order_id").length !== 1 ||
      url.searchParams.get("order_id") !== result.id
    )
      inconsistent();
    return { preferenceId: result.id!, checkoutUrl, expiresAt };
  }
  type RefundObservation = {
    id?: string | number;
    payment_id?: string | number;
    amount?: number;
    status?: string;
  };
  function refundObservation(orderId: string, r: Refund): RefundObservation {
    return {
      id: r.id,
      payment_id: orderId,
      amount: providerMoneyToCents(r.amount) / 100,
      status: settled(r) ? "completed" : r.status,
    };
  }
  return {
    async createCheckout(
      input: DonationInput,
      donationId: string,
      campaign: string,
      expiresAt: string,
      recovering = false,
      beforeSubmit?: () => Promise<void>,
    ) {
      // On an uncertain send, don't create another order. Checkout Pro's sandbox may
      // not support search; use a separately verified order response or webhook.
      if (recovering)
        throw new PaymentError(
          409,
          "A criação anterior precisa ser conciliada antes de repetir.",
          "creation_uncertain",
        );
      const seconds = Math.floor((Date.parse(expiresAt) - Date.now()) / 1000);
      if (!Number.isFinite(seconds) || seconds < 60)
        throw new PaymentError(
          409,
          "O prazo deste checkout expirou.",
          "checkout_expired",
        );
      const total = decimal(input.amount_cents);
      const back = `${config.siteUrl}/obrigado?donation=${donationId}`;
      await verifySandboxIdentity();
      await beforeSubmit?.();
      const result = await request<Order>(
        "",
        {
          type: "online",
          processing_mode: "manual",
          total_amount: total,
          external_reference: donationId,
          expiration_time: `PT${seconds}S`,
          ...(input.email ? { payer: { email: input.email } } : {}),
          items: [
            {
              title: `Doação — ${campaign}`.slice(0, 120),
              quantity: 1,
              unit_price: total,
            },
          ],
          config: {
            online: {
              success_url: back,
              failure_url: back,
              pending_url: back,
              auto_return: "approved",
              retries: { allowed: false },
            },
            payment_method: {
              max_installments: 1,
              not_allowed_types: [
                "ticket",
                "atm",
                ...(config.pixEnabled ? ["bank_transfer"] : []),
              ],
            },
          },
        },
        input.idempotency_key,
      );
      return checkoutResult(result, donationId, input.amount_cents, expiresAt);
    },
    async getPayment(id: string) {
      return toProviderPayment(await get(id), config);
    },
    async getRefund(id: string, refundId: string) {
      const order = await get(id);
      const matches =
        order.transactions?.refunds?.filter((r) => r.id === refundId) ?? [];
      if (matches.length !== 1) inconsistent();
      return refundObservation(id, matches[0]);
    },
    async refund(id: string, cents: number, key: string) {
      const order = await get(id);
      const snapshot = toProviderPayment(order, config);
      const pay =
        order.transactions?.payments?.filter((p) => p.status === "processed") ??
        [];
      const paymentId = pay[0]?.id;
      if (
        snapshot.status !== "approved" ||
        pay.length !== 1 ||
        !paymentId ||
        !/^PAY[0-9A-Z]{20,50}$/.test(paymentId)
      )
        inconsistent();
      const seen = new Set(order.transactions?.refunds?.map((r) => r.id) ?? []);
      const result = await request<Order>(
        `/${id}/refund`,
        { transactions: [{ id: paymentId, amount: decimal(cents) }] },
        key,
      );
      if (result.id !== id) inconsistent();
      const matches =
        result.transactions?.refunds?.filter(
          (r) =>
            r.id &&
            !seen.has(r.id) &&
            r.transaction_id === paymentId &&
            providerMoneyToCents(r.amount) === cents,
        ) ?? [];
      if (matches.length !== 1) inconsistent();
      return refundObservation(id, matches[0]);
    },
  };
}
