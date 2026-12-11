import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

// Real embedded PostgreSQL executes unmodified migrations. Only Supabase-owned
// auth/storage schemas and its three database roles are minimal local fixtures.
// Hosted Auth HTTP, Storage object uploads, and provider APIs are NOT emulated.
let db: PGlite;
const campaignId = "11111111-1111-4111-8111-111111111111";
const ownerId = "22222222-2222-4222-8222-222222222222";
const editorId = "33333333-3333-4333-8333-333333333333";
const donorId = "44444444-4444-4444-8444-444444444444";
const imageId = "55555555-5555-4555-8555-555555555555";
const receiptId = "88888888-8888-4888-8888-888888888888";

async function asRole(
  role: "anon" | "authenticated" | "service_role",
  user = "",
) {
  await db.exec(
    `reset role; set local role ${role}; select set_config('request.jwt.claim.sub','${user}',true);`,
  );
}
async function denied(sql: string) {
  await db.exec("savepoint expected_denial");
  await expect(db.exec(sql)).rejects.toThrow();
  await db.exec("rollback to savepoint expected_denial");
}
async function apply(
  status: string,
  stamp: string,
  refunded = 0,
  amount = 5000,
  paymentId = "mp-test-1",
) {
  return db.query<{
    apply_provider_payment: { applied: boolean; reason?: string };
  }>(
    "select public.apply_provider_payment($1,$2,$3,$4,$5,100,$6,$7,$8,'{\"live_mode\":true}'::jsonb)",
    [
      donorId,
      paymentId,
      status,
      amount,
      refunded,
      Math.max(amount - refunded - 100, 0),
      stamp,
      status === "approved" ? stamp : null,
    ],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon,authenticated,service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated,service_role;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  `);
  for (const file of (
    await readdir(path.join(process.cwd(), "supabase/migrations"))
  )
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    await db.exec(
      await readFile(
        path.join(process.cwd(), "supabase/migrations", file),
        "utf8",
      ),
    );
  }
  await db.exec(`
    insert into auth.users(id) values('${ownerId}'),('${editorId}');
    insert into public.admin_users(user_id,role) values('${ownerId}','owner'),('${editorId}','editor');
    insert into public.campaigns(id,slug,animal_name,summary,story,guardian_name,contact_email,goal_cents,funds_usage,surplus_policy,privacy_contact,privacy_retention,processor_fee_note,costs)
    values('${campaignId}','integration-test','Fixture animal','Fixture summary','Fixture story','Fixture guardian','fixture@example.invalid',100000,'Fixture purpose','Fixture surplus policy','privacy@example.invalid','Fixture retention','Fixture fees','[{"id":"99999999-9999-4999-8999-999999999999","label":"Fixture cost","amount_cents":100000}]');
    insert into public.campaign_media(id,campaign_id,storage_path,kind,is_cover,is_public,authorized)
    values('${imageId}','${campaignId}','fixtures/photo.webp','image',true,true,true);
    insert into public.campaign_media(id,campaign_id,storage_path,kind,purpose,is_public,authorized,redacted)
    values('${receiptId}','${campaignId}','fixtures/receipt.webp','image','document',true,true,true);
    update public.campaigns set status='active' where id='${campaignId}';
    insert into public.donations(id,campaign_id,amount_cents,donor_email,method,access_token_hash,idempotency_key,request_fingerprint,live_mode)
    values('${donorId}','${campaignId}',5000,'private@example.invalid','pix',repeat('a',64),gen_random_uuid(),'fixture',true);
  `);
}, 30_000);

beforeEach(async () => {
  await db.exec("begin");
});
afterEach(async () => {
  await db.exec("rollback");
});
afterAll(async () => {
  await db.close();
});

describe("Reservas financeiras no PostgreSQL", () => {
  it("retém o saldo de chaves distintas até refletir o reembolso confirmado", async () => {
    await apply("approved", "2026-11-07T10:00:00Z");
    await asRole("service_role");
    const keys = [
      "fe372180-c083-4960-ac4a-6651364b7300",
      "76d9dd03-b987-4dbd-98d4-f7cab77b061b",
    ];
    const reserve = async (key: string, amount: number) =>
      (
        await db.query<{ result: { result: string } }>(
          "select public.reserve_refund($1,'mp-test-1',$2,$3,$4) as result",
          [donorId, key, amount, ownerId],
        )
      ).rows[0].result.result;
    expect(await reserve(keys[0], 3000)).toBe("reserved");
    expect(await reserve(keys[0], 3000)).toBe("existing");
    expect(await reserve(keys[0], 2000)).toBe("conflict");
    expect(await reserve(keys[1], 3000)).toBe("balance");
    const claim = async () =>
      (
        await db.query<{ claimed: boolean }>(
          "select public.claim_refund_submission($1) as claimed",
          [keys[0]],
        )
      ).rows[0].claimed;
    expect(await claim()).toBe(true);
    expect(await claim()).toBe(false);
    await db.query(
      "select public.record_refund_observation($1,'refund-first','approved')",
      [keys[0]],
    );
    const reflect = () =>
      db.query(
        "select public.mark_refunds_reflected('mp-test-1',3000,$1::jsonb)",
        [JSON.stringify([{ id: "refund-first", amount_cents: 3000 }])],
      );
    await reflect();
    expect(
      (await db.query("select reflected_at from public.refund_operations"))
        .rows,
    ).toEqual([{ reflected_at: null }]);
    await apply("approved", "2026-11-07T10:01:00Z", 3000);
    expect(await reserve(keys[1], 2000)).toBe("balance");
    await reflect();
    expect(await reserve(keys[1], 2000)).toBe("reserved");
  });
  it("não permite ao owner chamar diretamente a RPC privilegiada de reserva", async () => {
    await asRole("authenticated", ownerId);
    await denied("select public.reserve_refund(null,null,null,null,null)");
  });
  it("emite um aviso único quando dois pagamentos da mesma intenção são aprovados", async () => {
    await apply("approved", "2026-11-07T10:00:00Z", 0, 5000, "same-donation-1");
    await apply("approved", "2026-11-07T10:01:00Z", 0, 5000, "same-donation-2");
    await apply("approved", "2026-11-07T10:02:00Z", 0, 5000, "same-donation-3");
    expect(
      (
        await db.query(
          "select id from public.audit_logs where action='multiple_approved_payments'",
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (await db.query("select id from public.payment_transactions")).rows,
    ).toHaveLength(3);
  });
});

describe("PostgreSQL migrations and RLS", () => {
  it("only exposes the explicitly public site settings key", async () => {
    await asRole("authenticated", ownerId);
    await db.exec(
      "insert into public.site_settings(key,value) values('internal_setting','{\"private\":true}')",
    );
    await asRole("anon");
    expect(
      (await db.query<{ key: string }>("select key from public.site_settings"))
        .rows,
    ).toEqual([{ key: "public_copy" }]);
    await denied(
      "update public.site_settings set value='{}' where key='public_copy'",
    );
  });
  it("publishes only active content; hides drafts, private media and donor tables", async () => {
    await asRole("anon");
    expect(
      (await db.query("select id,name from public.campaigns")).rows,
    ).toHaveLength(1);
    expect(
      (await db.query("select id,kind from public.campaign_media")).rows,
    ).toHaveLength(2);
    await denied("select storage_path from public.campaign_media");
    await denied(`select * from public.published_media_download('${imageId}')`);
    await denied("select * from public.donations");
    await denied("select * from public.payment_transactions");
    await denied("select * from public.audit_logs");
  });

  it("resolves storage paths only for published files on the service role", async () => {
    await asRole("service_role");
    expect(
      (
        await db.query("select * from public.published_media_download($1)", [
          imageId,
        ])
      ).rows,
    ).toEqual([
      {
        storage_path: "fixtures/photo.webp",
        kind: "image",
        purpose: "gallery",
      },
    ]);
    await db.exec(
      `update public.campaign_media set is_public=false where id='${receiptId}'`,
    );
    expect(
      (
        await db.query("select * from public.published_media_download($1)", [
          receiptId,
        ])
      ).rows,
    ).toEqual([]);
  });

  it("lets an editor edit content but excludes donor finances and authorization changes", async () => {
    await asRole("authenticated", editorId);
    await db.exec(
      `update public.campaigns set hero_title='Título revisado' where id='${campaignId}'`,
    );
    expect(
      (await db.query("select * from public.donations")).rows,
    ).toHaveLength(0);
    await denied(
      `update public.admin_users set role='owner' where user_id='${editorId}'`,
    );
    await denied(
      `update public.donations set status='approved' where id='${donorId}'`,
    );
  });

  it("lets owners read finance but never manually confirm a donation or alter audit", async () => {
    await asRole("authenticated", ownerId);
    expect(
      (await db.query("select * from public.donations")).rows,
    ).toHaveLength(1);
    await denied(
      `update public.donations set status='approved' where id='${donorId}'`,
    );
    await denied(
      `select public.apply_provider_payment('${donorId}','forged','approved',5000,0,0,5000,now(),now(),'{}')`,
    );
    await denied("delete from public.audit_logs");
  });

  it("denies unaffiliated signed-in users editorial access", async () => {
    await asRole("authenticated", "66666666-6666-4666-8666-666666666666");
    expect(
      (await db.query("select * from public.admin_users")).rows,
    ).toHaveLength(0);
    await denied(
      `insert into public.campaign_updates(campaign_id,title,body) values('${campaignId}','Forged','Forged')`,
    );
    await denied(`select public.admin_dashboard('${campaignId}')`);
  });

  it("requires genuine configuration and authorized cover before activation", async () => {
    await asRole("authenticated", ownerId);
    await denied(
      "update public.campaigns set status='active' where slug='patinhas-de-esperanca'",
    );
    await denied(
      `insert into public.campaign_media(campaign_id,storage_path,kind,is_public,authorized,redacted) values('${campaignId}','test/unsafe.pdf','document',true,true,false)`,
    );
  });

  it("prevents cover removal while active and public expenses without evidence", async () => {
    await asRole("authenticated", ownerId);
    await denied(
      `delete from public.campaign_media where id='${imageId}'; set constraints all immediate`,
    );
    await denied(
      `insert into public.expenses(campaign_id,title,amount_cents,paid_at,is_public) values('${campaignId}','No evidence',1000,current_date,true); set constraints all immediate`,
    );
  });

  it("records content changes and atomically saves expenses with documents", async () => {
    await asRole("authenticated", ownerId);
    const result = await db.query<{ id: string }>(
      "select public.save_expense_with_documents($1::jsonb,$2::uuid[]) as id",
      [
        JSON.stringify({
          campaign_id: campaignId,
          title: "Fixture expense",
          amount_cents: 1200,
          paid_at: "2026-11-07",
          is_public: true,
        }),
        [receiptId],
      ],
    );
    expect(result.rows[0].id).toBeTruthy();
    await db.exec("set constraints all immediate");
    expect(
      (await db.query("select * from public.expense_documents")).rows,
    ).toHaveLength(1);
    expect(
      (
        await db.query(
          "select * from public.audit_logs where entity_type='expenses'",
        )
      ).rows,
    ).toHaveLength(1);
  });
});

describe("authoritative financial ledger", () => {
  it("removes charged-back money even if the provider resets its partial-refund field", async () => {
    await asRole("service_role");
    await apply("approved", "2026-11-07T10:00:00Z", 1000);
    await apply("charged_back", "2026-11-07T10:01:00Z", 0);
    const totals = (
      await db.query<{ raised_cents: string; refunded_cents: string }>(
        `select * from public.campaign_totals('${campaignId}')`,
      )
    ).rows[0];
    expect(Number(totals.raised_cents)).toBe(0);
    expect(Number(totals.refunded_cents)).toBe(1000);
  });
  it("never publishes sandbox money and enforces environment association", async () => {
    await asRole("service_role");
    await db.exec(
      `update public.donations set live_mode=false where id='${donorId}'`,
    );
    await denied(
      `select public.apply_provider_payment('${donorId}','test-mismatch','approved',5000,0,0,5000,now(),now(),'{"live_mode":true}')`,
    );
    await db.exec(
      `select public.apply_provider_payment('${donorId}','test-only','approved',5000,0,0,5000,now(),now(),'{"live_mode":false}')`,
    );
    await asRole("anon");
    expect(
      Number(
        (
          await db.query<{ raised_cents: string }>(
            `select * from public.campaign_totals('${campaignId}')`,
          )
        ).rows[0].raised_cents,
      ),
    ).toBe(0);
    expect(
      (
        await db.query(
          `select * from public.public_supporters('${campaignId}')`,
        )
      ).rows,
    ).toHaveLength(0);
  });

  it("enforces separate consent for supporter names, amounts and donor counts", async () => {
    await asRole("service_role");
    await apply("approved", "2026-11-07T10:00:00Z");
    await asRole("anon");
    expect(
      Number(
        (
          await db.query<{ donation_count: string }>(
            `select * from public.campaign_totals('${campaignId}')`,
          )
        ).rows[0].donation_count,
      ),
    ).toBe(0);
    expect(
      (
        await db.query(
          `select * from public.public_supporters('${campaignId}')`,
        )
      ).rows,
    ).toHaveLength(0);
    await asRole("service_role");
    await db.exec(
      `update public.donations set donor_name='Consented fixture',is_anonymous=false,public_name_consent=true where id='${donorId}'`,
    );
    await asRole("anon");
    expect(
      (
        await db.query(
          `select * from public.public_supporters('${campaignId}')`,
        )
      ).rows,
    ).toEqual([{ display_name: "Consented fixture", amount_cents: null }]);
    await asRole("service_role");
    await db.exec(
      `update public.donations set is_anonymous=true,public_name_consent=false,public_amount_consent=true where id='${donorId}'`,
    );
    await asRole("anon");
    const onlyAmount = (
      await db.query<{ display_name: string | null; amount_cents: string }>(
        `select * from public.public_supporters('${campaignId}')`,
      )
    ).rows[0];
    expect(onlyAmount.display_name).toBeNull();
    expect(Number(onlyAmount.amount_cents)).toBe(5000);
  });

  it("advances equal-timestamp refunds without allowing stale approval to restore money", async () => {
    await asRole("service_role");
    await apply("pending", "2026-11-07T10:00:00Z");
    await apply("approved", "2026-11-07T10:00:00Z");
    await apply("approved", "2026-11-07T10:00:00Z", 1000);
    expect(
      Number(
        (
          await db.query<{ raised_cents: string }>(
            `select * from public.campaign_totals('${campaignId}')`,
          )
        ).rows[0].raised_cents,
      ),
    ).toBe(4000);
    await apply("in_mediation", "2026-11-07T10:00:00Z", 1000);
    expect(
      (await apply("approved", "2026-11-07T10:00:00Z", 1000)).rows[0]
        .apply_provider_payment.applied,
    ).toBe(false);
    expect(
      Number(
        (
          await db.query<{ raised_cents: string }>(
            `select * from public.campaign_totals('${campaignId}')`,
          )
        ).rows[0].raised_cents,
      ),
    ).toBe(0);
  });

  it("cannot bypass publishing safeguards via paused/closed or receipt images", async () => {
    await asRole("authenticated", ownerId);
    await denied(
      "update public.campaigns set status='paused' where slug='patinhas-de-esperanca'",
    );
    await denied(
      "update public.campaigns set status='closed' where slug='patinhas-de-esperanca'",
    );
    await denied(
      `update public.campaign_media set redacted=false where id='${receiptId}'`,
    );
    await denied(
      `update public.campaign_media set purpose='document' where id='${imageId}'`,
    );
    await denied(
      `select public.save_expense_with_documents('{"campaign_id":"${campaignId}","title":"Wrong evidence","amount_cents":1000,"paid_at":"2026-11-07","is_public":true}',array['${imageId}']::uuid[])`,
    );
  });

  it("counts only approved payments, handles duplicate and stale notifications exactly once", async () => {
    await asRole("service_role");
    await apply("pending", "2026-11-07T10:00:00Z");
    expect(
      Number(
        (
          await db.query<{ raised_cents: string }>(
            `select * from public.campaign_totals('${campaignId}')`,
          )
        ).rows[0].raised_cents,
      ),
    ).toBe(0);
    await apply("approved", "2026-11-07T10:01:00Z");
    expect(
      (await apply("approved", "2026-11-07T10:01:00Z")).rows[0]
        .apply_provider_payment.applied,
    ).toBe(false);
    expect(
      (await apply("pending", "2026-11-07T10:00:00Z")).rows[0]
        .apply_provider_payment.applied,
    ).toBe(false);
    const total = (
      await db.query<{ raised_cents: string; donation_count: string }>(
        `select * from public.campaign_totals('${campaignId}')`,
      )
    ).rows[0];
    expect(Number(total.raised_cents)).toBe(5000);
    expect(Number(total.donation_count)).toBe(1);
    expect(
      (await db.query("select * from public.payment_transactions")).rows,
    ).toHaveLength(1);
    expect(
      (
        await db.query(
          "select * from public.audit_logs where action='provider_payment_sync'",
        )
      ).rows,
    ).toHaveLength(2);
  });

  it("subtracts partial/full refunds and never counts chargebacks", async () => {
    await asRole("service_role");
    await apply("approved", "2026-11-07T10:00:00Z");
    await apply("approved", "2026-11-07T10:01:00Z", 1000);
    expect(
      Number(
        (
          await db.query<{ raised_cents: string }>(
            `select * from public.campaign_totals('${campaignId}')`,
          )
        ).rows[0].raised_cents,
      ),
    ).toBe(4000);
    expect(
      (
        await db.query<{ status: string }>(
          "select status from public.donations",
        )
      ).rows[0].status,
    ).toBe("partially_refunded");
    await apply("refunded", "2026-11-07T10:02:00Z", 5000);
    const total = (
      await db.query<{ raised_cents: string; refunded_cents: string }>(
        `select * from public.campaign_totals('${campaignId}')`,
      )
    ).rows[0];
    expect(Number(total.raised_cents)).toBe(0);
    expect(Number(total.refunded_cents)).toBe(5000);
    await apply("charged_back", "2026-11-07T10:03:00Z", 5000);
    expect(
      (await apply("approved", "2026-11-07T10:04:00Z", 5000)).rows[0]
        .apply_provider_payment.reason,
    ).toBe("chargeback_terminal");
  });

  it("rejects mismatched amounts and prevents payment association with another donation", async () => {
    await asRole("service_role");
    await denied(
      `select public.apply_provider_payment('${donorId}','bad','approved',9000,0,0,9000,now(),now(),'{}')`,
    );
    await apply("approved", "2026-11-07T10:00:00Z");
    const otherId = "77777777-7777-4777-8777-777777777777";
    await db.exec(
      `insert into public.donations(id,campaign_id,amount_cents,method,access_token_hash,idempotency_key,request_fingerprint) values('${otherId}','${campaignId}',5000,'pix',repeat('b',64),gen_random_uuid(),'fixture2')`,
    );
    await denied(
      `select public.apply_provider_payment('${otherId}','mp-test-1','approved',5000,0,0,5000,now(),now(),'{}')`,
    );
  });

  it("limits requests atomically and protects rate-limit/creation RPCs from public access", async () => {
    await asRole("service_role");
    const query =
      "select public.consume_rate_limit(repeat('a',64),2,60) as allowed";
    expect((await db.query<{ allowed: boolean }>(query)).rows[0].allowed).toBe(
      true,
    );
    expect((await db.query<{ allowed: boolean }>(query)).rows[0].allowed).toBe(
      true,
    );
    expect((await db.query<{ allowed: boolean }>(query)).rows[0].allowed).toBe(
      false,
    );
    expect(
      (
        await db.query<{ claimed: boolean }>(
          `select public.claim_donation_creation('${donorId}') as claimed`,
        )
      ).rows[0].claimed,
    ).toBe(true);
    expect(
      (
        await db.query<{ claimed: boolean }>(
          `select public.claim_donation_creation('${donorId}') as claimed`,
        )
      ).rows[0].claimed,
    ).toBe(false);
    await asRole("anon");
    await denied(query);
    await denied(`select public.claim_donation_creation('${donorId}')`);
  });
});
