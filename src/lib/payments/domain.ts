import { paymentIdPattern } from "./provider-ids";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export class PaymentError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = "payment_error",
  ) {
    super(message);
  }
}

export const MIN_DONATION_CENTS = 100;
export const MAX_DONATION_CENTS = 10_000_000;
export const centsSchema = z
  .number()
  .int()
  .min(MIN_DONATION_CENTS)
  .max(MAX_DONATION_CENTS);
export function validCpf(value: string) {
  if (!/^\d{11}$/.test(value) || /^(\d)\1{10}$/.test(value)) return false;
  const digits = [...value].map(Number);
  return [9, 10].every((position) => {
    const sum = digits
      .slice(0, position)
      .reduce(
        (total, digit, index) => total + digit * (position + 1 - index),
        0,
      );
    const check = (sum * 10) % 11;
    return (check === 10 ? 0 : check) === digits[position];
  });
}

export const donationInputSchema = z
  .object({
    campaign_id: z.string().uuid(),
    amount_cents: centsSchema,
    method: z.enum(["pix", "card"]),
    email: z.string().trim().toLowerCase().email().max(254).optional(),
    name: z.string().trim().min(2).max(80).optional(),
    cpf: z
      .string()
      .regex(/^\d{11}$/)
      .refine(validCpf, "CPF inválido.")
      .optional(),
    is_anonymous: z.boolean().default(true),
    public_name_consent: z.boolean().default(false),
    public_amount_consent: z.boolean().default(false),
    idempotency_key: z.string().uuid(),
    access_token: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.method === "pix" && (!value.email || !value.cpf))
      context.addIssue({
        code: "custom",
        message: "E-mail e CPF são necessários para gerar o Pix.",
        path: ["email"],
      });
    if (value.public_name_consent && (value.is_anonymous || !value.name))
      context.addIssue({
        code: "custom",
        message:
          "Informe seu nome e desative o anonimato para autorizar sua publicação.",
        path: ["name"],
      });
  });
export type DonationInput = z.infer<typeof donationInputSchema>;

export function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function tokenMatches(value: string, expected: string) {
  if (!/^[a-f0-9]{64}$/.test(value) || !/^[a-f0-9]{64}$/.test(expected))
    return false;
  return timingSafeEqual(
    Buffer.from(hashToken(value), "hex"),
    Buffer.from(expected, "hex"),
  );
}
export function requestFingerprint(value: DonationInput) {
  // CPF is intentionally never persisted, even as a hash. Retries cannot change the amount or payer e-mail.
  return hashToken(
    JSON.stringify([
      value.campaign_id,
      value.amount_cents,
      value.method,
      value.email ?? null,
      value.name ?? null,
      value.is_anonymous,
      value.public_name_consent,
      value.public_amount_consent,
    ]),
  );
}
export function providerMoneyToCents(value: unknown): number {
  const text =
    typeof value === "number" && Number.isFinite(value)
      ? value.toFixed(2)
      : String(value);
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text))
    throw new PaymentError(
      502,
      "Valor inválido recebido do processador.",
      "provider_amount",
    );
  const cents = Math.round(Number(text) * 100);
  if (
    !Number.isSafeInteger(cents) ||
    (typeof value === "number" && Math.abs(value * 100 - cents) > 0.000001)
  )
    throw new PaymentError(
      502,
      "Precisão inválida do processador.",
      "provider_amount",
    );
  return cents;
}

export type ProviderPayment = {
  id?: string | number;
  external_reference?: string;
  collector_id?: string | number;
  currency_id?: string;
  live_mode?: boolean;
  transaction_amount?: number | string;
  transaction_amount_refunded?: number | string;
  refunds?: {
    id?: number | string;
    amount?: number | string;
    status?: string;
  }[];
  status?: string;
  status_detail?: string;
  date_last_updated?: string;
  date_approved?: string | null;
  date_of_expiration?: string | null;
  payment_method_id?: string;
  payment_type_id?: string;
  fee_details?: { amount?: number; type?: string }[];
  transaction_details?: { net_received_amount?: number };
  point_of_interaction?: {
    transaction_data?: { qr_code?: string; qr_code_base64?: string };
  };
};
export const providerStatuses = [
  "pending",
  "approved",
  "authorized",
  "in_process",
  "in_mediation",
  "rejected",
  "cancelled",
  "refunded",
  "charged_back",
] as const;
export type NormalizedPayment = ReturnType<typeof normalizePayment>;
export function normalizePayment(
  payment: ProviderPayment,
  donation: { id: string; amount_cents: number | string },
  config: { collectorId: string; liveMode: boolean },
) {
  if (
    !payment.id ||
    !paymentIdPattern.test(String(payment.id)) ||
    (typeof payment.id === "number" && !Number.isSafeInteger(payment.id))
  )
    throw new PaymentError(
      502,
      "Identificador inválido do processador.",
      "provider_id",
    );
  if (
    payment.external_reference !== donation.id ||
    String(payment.collector_id) !== config.collectorId ||
    payment.currency_id !== "BRL" ||
    payment.live_mode !== config.liveMode
  )
    throw new PaymentError(
      409,
      "A transação não corresponde a esta campanha.",
      "provider_mismatch",
    );
  const amount = providerMoneyToCents(payment.transaction_amount);
  if (amount !== Number(donation.amount_cents))
    throw new PaymentError(
      409,
      "O valor da transação não corresponde à doação.",
      "amount_mismatch",
    );
  const refunded = providerMoneyToCents(
    payment.transaction_amount_refunded ?? 0,
  );
  if (
    refunded > amount ||
    !providerStatuses.includes(
      payment.status as (typeof providerStatuses)[number],
    )
  )
    throw new PaymentError(
      502,
      "Estado financeiro inválido do processador.",
      "provider_status",
    );
  if (
    !payment.date_last_updated ||
    !Number.isFinite(Date.parse(payment.date_last_updated))
  )
    throw new PaymentError(
      502,
      "Data inválida do processador.",
      "provider_date",
    );
  if (
    payment.date_approved &&
    !Number.isFinite(Date.parse(payment.date_approved))
  )
    throw new PaymentError(
      502,
      "Data inválida do processador.",
      "provider_date",
    );
  const fee = (payment.fee_details ?? []).reduce(
    (sum, item) => sum + providerMoneyToCents(item.amount ?? 0),
    0,
  );
  const received =
    payment.status === "approved"
      ? providerMoneyToCents(
          payment.transaction_details?.net_received_amount ??
            Math.max(0, amount - refunded - fee) / 100,
        )
      : 0;
  const activeAmount =
    payment.status === "approved" ? Math.max(0, amount - refunded) : 0;
  return {
    p_donation_id: donation.id,
    p_provider_payment_id: String(payment.id),
    p_status: payment.status!,
    p_amount_cents: amount,
    p_refunded_cents: payment.status === "refunded" ? amount : refunded,
    p_fee_cents: fee,
    p_net_cents: Math.min(activeAmount, received),
    p_provider_updated_at: new Date(payment.date_last_updated).toISOString(),
    p_approved_at: payment.date_approved
      ? new Date(payment.date_approved).toISOString()
      : null,
    p_metadata: {
      status_detail: (payment.status_detail ?? "").slice(0, 120),
      payment_method_id: (payment.payment_method_id ?? "").slice(0, 60),
      payment_type_id: (payment.payment_type_id ?? "").slice(0, 60),
      live_mode: payment.live_mode,
    },
  };
}

export function confirmedAmount(payment: {
  status: string;
  amount_cents: number;
  refunded_cents: number;
}) {
  return payment.status === "approved"
    ? Math.max(0, payment.amount_cents - payment.refunded_cents)
    : 0;
}

export function safeCheckoutUrl(value: unknown) {
  if (typeof value !== "string")
    throw new PaymentError(
      502,
      "O processador não retornou o link de pagamento.",
      "checkout_url",
    );
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    ![
      "www.mercadopago.com.br",
      "mercadopago.com.br",
      "sandbox.mercadopago.com.br",
      "sandbox.mercadopago.com",
      "www.mercadopago.com",
    ].includes(url.hostname)
  )
    throw new PaymentError(502, "Link de pagamento inválido.", "checkout_url");
  return url.toString();
}
