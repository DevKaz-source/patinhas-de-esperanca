import assert from "node:assert/strict";
import { test } from "vitest";
import { makeApprovalWorker } from "../supabase/functions/patinhas-orders-test/reconcile";

const id = "ORDTST1234567890ABCDEFGHIJKLMNO";
const donationId = "733898a7-5187-488b-849f-3ae88fd75b50";
const receipt = "fadb03c1-d49c-4d55-a376-b581dd545def";
const config = {
  projectUrl: "https://sobqfyyacfjuvrhrajbd.supabase.co",
  serviceKey: "fake-service-fixture",
  token: "APP_USR-FIXTURE",
  collectorId: "123",
};
const baseOrder = {
  id,
  user_id: 123,
  currency: "BRL",
  external_reference: donationId,
  total_amount: "10.00",
  total_paid_amount: "10.00",
  status: "processed",
  status_detail: "accredited",
  last_updated_date: "2026-12-11T00:10:00.000Z",
};
function run(
  changes = {},
  opts = { buyerIsSandbox: true, donationIsTest: true, rpcFails: false },
) {
  const stages: string[] = [];
  const worker = makeApprovalWorker(config, async (raw, init) => {
    const url = new URL(String(raw));
    stages.push(url.pathname);
    if (url.pathname === "/users/me")
      return Response.json({
        id: 123,
        site_id: "MLB",
        tags: opts.buyerIsSandbox ? ["test_user"] : [],
      });
    if (url.pathname === "/v1/orders/" + id)
      return Response.json({ ...baseOrder, ...changes });
    if (url.pathname === "/rest/v1/donations")
      return Response.json([
        {
          id: donationId,
          live_mode: !opts.donationIsTest,
          method: "card",
          amount_cents: 1000,
          provider_preference_id: id,
        },
      ]);
    if (url.pathname === "/rest/v1/rpc/apply_provider_payment") {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.p_amount_cents, 1000);
      assert.equal(body.p_status, "approved");
      assert.equal(body.p_metadata.live_mode, false);
      if (opts.rpcFails) return Response.json({}, { status: 503 });
      return Response.json({ applied: true });
    }
    if (url.pathname === "/rest/v1/payment_webhook_queue") {
      assert.equal(init?.method, "DELETE");
      assert.equal(url.searchParams.get("receipt_id"), "eq." + receipt);
      assert.equal(url.searchParams.get("live_mode"), "eq.false");
      return new Response(null, { status: 204 });
    }
    throw new Error("unexpected endpoint");
  });
  return { stages, worker };
}
test("registered test order is approved, then exact receipt is settled", async () => {
  const { stages, worker } = run();
  assert.equal(await worker(id, receipt), "settled");
  assert.deepEqual(stages, [
    "/users/me",
    "/v1/orders/" + id,
    "/rest/v1/donations",
    "/rest/v1/rpc/apply_provider_payment",
    "/rest/v1/payment_webhook_queue",
  ]);
});
test("pending, refunded, or partially refunded snapshots remain queued", async () => {
  for (const changes of [
    { status: "created" },
    { status_detail: "partially_refunded" },
    { transactions: { refunds: [{}] } },
  ]) {
    const { stages, worker } = run(changes);
    assert.equal(await worker(id, receipt), "queued");
    assert.equal(stages.length, 2);
  }
});
test("cannot process a real order, live donation, or non-sandbox collector identity", async () => {
  const a = run();
  await assert.rejects(
    a.worker(id.replace("ORDTST", "ORD"), receipt),
    /invalid_order_or_receipt/,
  );
  assert.deepEqual(a.stages, []);
  const b = run(
    {},
    { buyerIsSandbox: true, donationIsTest: false, rpcFails: false },
  );
  await assert.rejects(b.worker(id, receipt), /donation_mismatch/);
  assert.equal(b.stages.length, 3);
  const c = run(
    {},
    { buyerIsSandbox: false, donationIsTest: true, rpcFails: false },
  );
  await assert.rejects(c.worker(id, receipt), /wrong_sandbox_seller/);
  assert.equal(c.stages.length, 1);
  assert.throws(
    () =>
      makeApprovalWorker({
        ...config,
        projectUrl: "https://other.supabase.co",
      }),
    /sandbox_not_configured/,
  );
});
test("provider discrepancies and RPC failures do not dismiss the notification", async () => {
  for (const changes of [
    { total_paid_amount: "9.99" },
    { user_id: 999 },
    { currency: "USD" },
    { last_updated_date: "invalid" },
  ]) {
    const a = run(changes);
    await assert.rejects(a.worker(id, receipt));
    assert.equal(a.stages.length, 2);
  }
  const b = run(
    {},
    { buyerIsSandbox: true, donationIsTest: true, rpcFails: true },
  );
  await assert.rejects(b.worker(id, receipt), /sandbox_request_failed/);
  assert.equal(b.stages.length, 4);
});
test("signed webhook invokes the worker without a browser return", async () => {
  const { createReceiver } =
    await import("../supabase/functions/patinhas-orders-test/receiver");
  const enc = new TextEncoder();
  const secret = "fixture-only-no-secret";
  const stamp = String(Math.floor(Date.now() / 1000));
  const requestId = "fixture-request";
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = Buffer.from(
    await crypto.subtle.sign(
      "HMAC",
      key,
      enc.encode(`id:${id};request-id:${requestId};ts:${stamp};`),
    ),
  ).toString("hex");
  for (const [fail, signature, expected, requests] of [
    [false, mac, 200, 5],
    [true, mac, 503, 4],
    [false, "0".repeat(64), 401, 0],
  ] as const) {
    const { worker, stages } = run(
      {},
      { buyerIsSandbox: true, donationIsTest: true, rpcFails: fail },
    );
    const receiver = createReceiver(
      () => secret,
      async (orderId) => {
        await worker(orderId, receipt);
      },
    );
    const result = await receiver(
      new Request(`https://test.invalid/?data.id=${id}`, {
        method: "POST",
        headers: {
          "x-signature": `ts=${stamp},v1=${signature}`,
          "x-request-id": requestId,
        },
        body: JSON.stringify({ type: "order", data: { id }, live_mode: false }),
      }),
    );
    assert.equal(result.status, expected);
    assert.equal(stages.length, requests);
  }
});
