import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { AppError, rateLimit, safeError } from "@/lib/security";
import { toCsv } from "@/lib/admin/validation";
import { createServiceSupabase } from "@/lib/supabase/service";

const filterSchema = z.object({
  search: z
    .string()
    .max(100)
    .regex(/^[a-zA-Z0-9-]*$/)
    .default(""),
  status: z
    .enum([
      "",
      "pending",
      "authorized",
      "in_mediation",
      "approved",
      "rejected",
      "cancelled",
      "refunded",
      "charged_back",
      "in_process",
      "expired",
      "created",
      "partially_refunded",
    ])
    .default(""),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  page: z.coerce.number().int().min(0).max(100000).default(0),
  format: z.enum(["json", "csv"]).default("json"),
});
export async function GET(request: Request) {
  try {
    const { supabase, user } = await requireAdmin("owner");
    await rateLimit(`donations-list:${user.id}`, 60, 60);
    const query = new URL(request.url).searchParams;
    const filters = filterSchema.parse(Object.fromEntries(query.entries()));
    const liveMode = process.env.MERCADOPAGO_ENVIRONMENT === "production";
    let builder = supabase
      .from("donations")
      .select(
        filters.format === "csv"
          ? "id,live_mode,amount_cents,status,method,donor_email,donor_name,is_anonymous,created_at,payment_transactions(provider_payment_id)"
          : "id,live_mode,amount_cents,status,method,donor_email,donor_name,is_anonymous,created_at,payment_transactions(provider_payment_id,status,amount_cents,refunded_cents,fee_cents,net_cents,metadata)",
        { count: "exact" },
      )
      .eq("live_mode", liveMode)
      .order("created_at", { ascending: false });
    if (filters.status) builder = builder.eq("status", filters.status);
    if (filters.from)
      builder = builder.gte("created_at", `${filters.from}T00:00:00-04:00`);
    if (filters.to)
      builder = builder.lte("created_at", `${filters.to}T23:59:59.999-04:00`);
    if (filters.search) {
      if (
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          filters.search,
        )
      )
        builder = builder.eq("id", filters.search);
      else {
        const { data: matches, error } = await supabase
          .from("payment_transactions")
          .select("donation_id")
          .eq("provider_payment_id", filters.search);
        if (error) throw error;
        builder = builder.in(
          "id",
          (matches ?? []).map((row) => row.donation_id),
        );
      }
    }
    const pageSize = filters.format === "csv" ? 1000 : 50;
    const { data, error, count } = await builder.range(
      filters.page * pageSize,
      (filters.page + 1) * pageSize - 1,
    );
    if (error) throw new AppError(500, "Não foi possível carregar as doações.");
    if (filters.format === "csv") {
      const rows = (data ?? []).map((row) => ({
        ...row,
        amount_cents: Number(row.amount_cents),
        provider_payment_ids: (row.payment_transactions ?? [])
          .map((payment) => payment.provider_payment_id)
          .join(","),
      }));
      const { error: auditError } = await createServiceSupabase()
        .from("audit_logs")
        .insert({
          actor_id: user.id,
          action: "donations.export",
          entity_type: "donations",
          entity_id: `export:page:${filters.page + 1}`,
          details: {
            count: rows.length,
            page: filters.page,
            live_mode: liveMode,
          },
        });
      if (auditError)
        throw new AppError(
          503,
          "Não foi possível registrar a exportação na auditoria. Tente novamente.",
        );
      return new Response(
        toCsv(rows, [
          "id",
          "created_at",
          "live_mode",
          "status",
          "method",
          "amount_cents",
          "donor_name",
          "donor_email",
          "is_anonymous",
          "provider_payment_ids",
        ]),
        {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="doacoes-pagina-${filters.page + 1}.csv"`,
            "Cache-Control": "no-store",
            "X-Total-Count": String(count ?? 0),
            "X-Page-Size": "1000",
          },
        },
      );
    }
    return Response.json(
      {
        items: data ?? [],
        count: count ?? 0,
        page: filters.page,
        page_size: pageSize,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return safeError(error);
  }
}
