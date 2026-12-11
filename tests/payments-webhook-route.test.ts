import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentError } from "@/lib/payments/domain";

const calls = vi.hoisted(() => ({
  after: vi.fn(),
  verify: vi.fn(),
  enqueue: vi.fn(),
  process: vi.fn(),
}));
vi.mock("next/server", () => ({ after: calls.after }));
vi.mock("@/lib/payments/config", () => ({
  paymentConfig: () => ({ liveMode: false, webhookSecret: "test-only" }),
}));
vi.mock("@/lib/payments/provider", () => ({ createProvider: () => ({}) }));
vi.mock("@/lib/payments/webhook", () => ({ verifyWebhook: calls.verify }));
vi.mock("@/lib/payments/webhook-queue", () => ({
  enqueueWebhook: calls.enqueue,
  processWebhook: calls.process,
}));
import { POST } from "@/app/api/webhooks/mercadopago/route";

const request = () =>
  new Request("https://fixture.invalid/api/webhooks/mercadopago", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
beforeEach(() => {
  vi.clearAllMocks();
  calls.verify.mockReturnValue("123");
  calls.enqueue.mockResolvedValue({ receipt_id: "fixture" });
});
describe("webhook receipt durability", () => {
  it("persists before acknowledging and processes the receipt after responding", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(calls.enqueue).toHaveBeenCalledWith("123", false);
    expect(calls.enqueue.mock.invocationCallOrder[0]).toBeLessThan(
      calls.after.mock.invocationCallOrder[0],
    );
    expect(calls.process).not.toHaveBeenCalled();
    await calls.after.mock.calls[0][0]();
    expect(calls.process).toHaveBeenCalledWith({ receipt_id: "fixture" }, {});
  });
  it("does not acknowledge an event when storage is unavailable", async () => {
    calls.enqueue.mockRejectedValueOnce(
      new PaymentError(503, "Storage unavailable", "webhook_queue_error"),
    );
    expect((await POST(request())).status).toBe(503);
    expect(calls.after).not.toHaveBeenCalled();
  });
});
