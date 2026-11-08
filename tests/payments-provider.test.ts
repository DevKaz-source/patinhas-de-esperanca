import { beforeEach, describe, expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({
  createPayment: vi.fn(),
  getPayment: vi.fn(),
  createPreference: vi.fn(),
  getPreference: vi.fn(),
  searchPreference: vi.fn(),
  user: vi.fn(),
  refund: vi.fn(),
  getRefund: vi.fn(),
}));
vi.mock("mercadopago", () => ({
  MercadoPagoConfig: class {},
  Payment: class {
    create = calls.createPayment;
    get = calls.getPayment;
    search = vi.fn();
  },
  Preference: class {
    create = calls.createPreference;
    get = calls.getPreference;
    search = calls.searchPreference;
  },
  User: class {
    get = calls.user;
  },
  PaymentRefund: class {
    create = calls.refund;
    get = calls.getRefund;
  },
}));
import { createProvider } from "@/lib/payments/provider";
import { type DonationInput } from "@/lib/payments/domain";

const id = "6f50bc8e-3098-4df7-bb03-a2ab854c9f32";
const input: DonationInput = {
  campaign_id: id,
  amount_cents: 2500,
  method: "pix",
  email: "person@example.test",
  cpf: "52998224725",
  access_token: "b".repeat(64),
  idempotency_key: "eeb70d07-dda0-4f40-b24f-90e6ea8236d9",
  is_anonymous: true,
  public_name_consent: false,
  public_amount_consent: false,
};
beforeEach(() => {
  vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "TEST-fixture");
  vi.stubEnv("MERCADOPAGO_WEBHOOK_SECRET", "fixture-secret");
  vi.stubEnv("MERCADOPAGO_COLLECTOR_ID", "9876");
  vi.stubEnv("MERCADOPAGO_ENVIRONMENT", "test");
  vi.stubEnv("MERCADOPAGO_PIX_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://campaign.example");
  calls.searchPreference.mockResolvedValue({ elements: [] });
  calls.user.mockResolvedValue({ id: 9876, site_id: "MLB" });
  calls.createPreference.mockResolvedValue({
    id: "pref-1",
    collector_id: 9876,
    external_reference: id,
    sandbox_init_point:
      "https://sandbox.mercadopago.com.br/checkout?pref_id=pref-1",
  });
});
describe("requisições ao SDK oficial", () => {
  it("envia cobrança Pix individual com idempotência e sem campos de cartão", async () => {
    const expires = "2026-11-07T12:00:00.000Z";
    await createProvider().createPix(input, id, "Campanha", expires);
    expect(calls.createPayment).toHaveBeenCalledWith({
      body: expect.objectContaining({
        transaction_amount: 25,
        external_reference: id,
        date_of_expiration: expires,
        payment_method_id: "pix",
        payer: {
          email: input.email,
          identification: { type: "CPF", number: input.cpf },
        },
      }),
      requestOptions: { idempotencyKey: input.idempotency_key },
    });
  });
  it("falha fechado se Pix não estiver habilitado", async () => {
    vi.stubEnv("MERCADOPAGO_PIX_ENABLED", "false");
    await expect(
      createProvider().createPix(input, id, "Campanha", "2026-11-07T12:00:00Z"),
    ).rejects.toThrow("Pix indisponível");
  });
  it("leaves hosted Pix available as fallback when direct Pix is disabled", async () => {
    vi.stubEnv("MERCADOPAGO_PIX_ENABLED", "false");
    await createProvider().createCheckout(
      { ...input, method: "card" },
      id,
      "Campanha",
      "2026-11-08T12:00:00Z",
    );
    const exclusions =
      calls.createPreference.mock.calls[0][0].body.payment_methods
        .excluded_payment_types;
    expect(exclusions).not.toContainEqual({ id: "bank_transfer" });
  });
  it("cria checkout hospedado com retornos informativos e sem PAN/CVV", async () => {
    const result = await createProvider().createCheckout(
      { ...input, method: "card" },
      id,
      "Campanha",
      "2026-11-08T12:00:00Z",
    );
    expect(result.checkoutUrl).toContain("sandbox.mercadopago");
    expect(calls.createPreference).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({
          external_reference: id,
          items: [
            expect.objectContaining({
              unit_price: 25,
              currency_id: "BRL",
              quantity: 1,
            }),
          ],
          back_urls: {
            success: `https://campaign.example/obrigado?donation=${id}`,
            pending: `https://campaign.example/obrigado?donation=${id}`,
            failure: `https://campaign.example/obrigado?donation=${id}`,
          },
        }),
      }),
    );
  });
  it("recupera preferência existente sem criar outra", async () => {
    calls.searchPreference.mockResolvedValue({
      elements: [{ id: "pref-1", external_reference: id, collector_id: 9876 }],
    });
    calls.getPreference.mockResolvedValue({
      id: "pref-1",
      external_reference: id,
      collector_id: 9876,
      sandbox_init_point:
        "https://sandbox.mercadopago.com.br/checkout?pref_id=pref-1",
    });
    await createProvider().createCheckout(
      input,
      id,
      "Campanha",
      "2026-11-08T12:00:00Z",
      true,
    );
    expect(calls.createPreference).not.toHaveBeenCalled();
  });
  it("não cria nova preferência se resposta anterior for incerta", async () => {
    await expect(
      createProvider().createCheckout(
        input,
        id,
        "Campanha",
        "2026-11-08T12:00:00Z",
        true,
      ),
    ).rejects.toThrow("conciliada");
    expect(calls.createPreference).not.toHaveBeenCalled();
  });
  it("verifica conta legítima antes de criar cobrança", async () => {
    calls.user.mockResolvedValue({ id: 123, site_id: "MLB" });
    await expect(createProvider().verifyRecipient()).rejects.toThrow(
      "conta de recebimento",
    );
  });
  it("reembolso usa API oficial e chave estável", async () => {
    await createProvider().refund("1234", 1000, input.idempotency_key);
    expect(calls.refund).toHaveBeenCalledWith({
      payment_id: "1234",
      body: { amount: 10 },
      requestOptions: { idempotencyKey: input.idempotency_key },
    });
  });
  it("exige configuração explícita de ambiente e HTTPS", () => {
    vi.stubEnv("MERCADOPAGO_ENVIRONMENT", "");
    expect(() => createProvider()).toThrow("configuração");
    vi.stubEnv("MERCADOPAGO_ENVIRONMENT", "test");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    expect(() => createProvider()).toThrow("HTTPS");
  });
});
