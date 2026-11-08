import { describe, expect, it } from "vitest";
import {
  confirmedAmount,
  donationInputSchema,
  hashToken,
  normalizePayment,
  providerMoneyToCents,
  requestFingerprint,
  safeCheckoutUrl,
  tokenMatches,
  validCpf,
  type ProviderPayment,
} from "@/lib/payments/domain";

const id = "6f50bc8e-3098-4df7-bb03-a2ab854c9f32";
const input = {
  campaign_id: id,
  amount_cents: 2500,
  method: "pix" as const,
  email: "doador@example.com",
  cpf: "52998224725",
  idempotency_key: "eeb70d07-dda0-4f40-b24f-90e6ea8236d9",
  access_token: "b".repeat(64),
  is_anonymous: true,
  public_name_consent: false,
  public_amount_consent: false,
};
const payment: ProviderPayment = {
  id: 1234,
  external_reference: id,
  collector_id: 9876,
  currency_id: "BRL",
  live_mode: false,
  transaction_amount: 25,
  transaction_amount_refunded: 0,
  status: "approved",
  date_last_updated: "2026-11-07T10:00:00.000Z",
  date_approved: "2026-11-07T09:00:00.000Z",
  fee_details: [{ amount: 1.25 }],
  transaction_details: { net_received_amount: 23.75 },
};
const donor = { id, amount_cents: 2500 };
const config = { collectorId: "9876", liveMode: false };

describe("validação de doações em centavos", () => {
  it("aceita valor inteiro e CPF com dígitos verificadores corretos", () =>
    expect(donationInputSchema.parse(input).amount_cents).toBe(2500));
  it.each([-100, 0, 99, 2500.5, 10_000_001, NaN, Infinity, "2500"])(
    "rejeita valor %s",
    (amount_cents) =>
      expect(
        donationInputSchema.safeParse({ ...input, amount_cents }).success,
      ).toBe(false),
  );
  it("não aceita campos de confirmação financeira ou cartão", () =>
    expect(
      donationInputSchema.safeParse({
        ...input,
        status: "approved",
        card_number: "123",
      }).success,
    ).toBe(false));
  it("exige e-mail e CPF apenas para Pix", () => {
    expect(
      donationInputSchema.safeParse({ ...input, email: undefined }).success,
    ).toBe(false);
    expect(
      donationInputSchema.safeParse({
        ...input,
        method: "card",
        email: undefined,
        cpf: undefined,
      }).success,
    ).toBe(true);
  });
  it("rejeita consentimento incompatível com anonimato", () =>
    expect(
      donationInputSchema.safeParse({
        ...input,
        public_name_consent: true,
        name: "Pessoa",
      }).success,
    ).toBe(false));
  it("valida CPF sem guardar valores repetidos ou inválidos", () => {
    expect(validCpf("11111111111")).toBe(false);
    expect(validCpf("52998224724")).toBe(false);
  });
  it("vincula chave ao corpo e protege o token com hash", () => {
    expect(requestFingerprint(input)).not.toBe(
      requestFingerprint({ ...input, amount_cents: 5000 }),
    );
    expect(hashToken(input.access_token)).not.toBe(input.access_token);
    expect(
      tokenMatches(input.access_token, hashToken(input.access_token)),
    ).toBe(true);
    expect(tokenMatches("c".repeat(64), hashToken(input.access_token))).toBe(
      false,
    );
    expect(tokenMatches("bad", hashToken(input.access_token))).toBe(false);
  });
});

describe("confirmação por dados oficiais", () => {
  it("removes refunded revenue regardless of non-spendable provider net balance", () => {
    const normalized = normalizePayment(
      {
        ...payment,
        status: "refunded",
        transaction_amount_refunded: 25,
        transaction_details: { net_received_amount: -1.25 },
      },
      donor,
      config,
    );
    expect(normalized.p_net_cents).toBe(0);
    expect(normalized.p_refunded_cents).toBe(2500);
  });
  it("normaliza aprovado e taxa sem dados de pagador", () => {
    const normalized = normalizePayment(payment, donor, config);
    expect(normalized).toMatchObject({
      p_amount_cents: 2500,
      p_fee_cents: 125,
      p_net_cents: 2375,
      p_status: "approved",
    });
    expect(Object.keys(normalized.p_metadata).sort()).toEqual([
      "live_mode",
      "payment_method_id",
      "payment_type_id",
      "status_detail",
    ]);
  });
  it.each([
    "pending",
    "in_process",
    "rejected",
    "cancelled",
    "in_mediation",
    "charged_back",
  ])("não contabiliza %s como recebido", (status) => {
    expect(
      normalizePayment({ ...payment, status }, donor, config).p_net_cents,
    ).toBe(0);
    expect(
      confirmedAmount({ status, amount_cents: 2500, refunded_cents: 0 }),
    ).toBe(0);
  });
  it("desconta reembolso parcial do total confirmado", () => {
    expect(
      confirmedAmount({
        status: "approved",
        amount_cents: 2500,
        refunded_cents: 1000,
      }),
    ).toBe(1500);
    expect(
      normalizePayment(
        { ...payment, transaction_amount_refunded: 10 },
        donor,
        config,
      ).p_net_cents,
    ).toBe(1500);
  });
  it("reembolso total zera arrecadação mesmo se campo cumulativo vier zero", () => {
    const value = normalizePayment(
      { ...payment, status: "refunded" },
      donor,
      config,
    );
    expect(value.p_refunded_cents).toBe(2500);
    expect(value.p_net_cents).toBe(0);
  });
  it.each([
    { external_reference: "outra" },
    { collector_id: 1 },
    { currency_id: "USD" },
    { live_mode: true },
    { transaction_amount: 26 },
    { transaction_amount_refunded: 30 },
    { status: "inventado" },
    { date_last_updated: "bad" },
    { id: "../secret" },
  ])("rejeita correspondência ou dados inválidos %j", (change) =>
    expect(() =>
      normalizePayment({ ...payment, ...change }, donor, config),
    ).toThrow(),
  );
  it.each(["1.001", -1, Infinity, 1.001, null, "nan"])(
    "rejeita valores financeiros ambíguos %s",
    (value) => expect(() => providerMoneyToCents(value)).toThrow(),
  );
  it("converte decimal sem erro binário", () =>
    expect(providerMoneyToCents(0.29)).toBe(29));
  it("aceita somente redirects HTTPS oficiais", () => {
    expect(
      safeCheckoutUrl(
        "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=abc",
      ),
    ).toContain("mercadopago");
    expect(() =>
      safeCheckoutUrl("https://mercadopago.com.br.evil.test"),
    ).toThrow();
    expect(() => safeCheckoutUrl("http://www.mercadopago.com.br")).toThrow();
  });
});
