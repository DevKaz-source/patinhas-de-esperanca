import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const money = z.number().int().min(0).max(100_000_000_00);
const optionalUrl = z.union([
  z.literal(""),
  z
    .string()
    .url()
    .max(500)
    .refine((v) => v.startsWith("https://"), "Use um link HTTPS."),
]);
export const campaignSchema = z
  .object({
    id: z.string().uuid(),
    name: text(100).min(3),
    animal_name: text(100).nullable(),
    hero_title: text(180).min(3),
    summary: text(500),
    story: text(20_000),
    treatment_status: text(3000),
    guardian_name: text(150),
    guardian_bio: text(3000),
    contact_email: z.union([z.literal(""), z.string().email().max(200)]),
    goal_cents: money,
    status: z.enum(["draft", "active", "paused", "closed"]),
    costs: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            label: text(150).min(1),
            amount_cents: money,
          })
          .strict(),
      )
      .max(50),
    social_links: z
      .object({
        instagram: optionalUrl.optional(),
        tiktok: optionalUrl.optional(),
        whatsapp: optionalUrl.optional(),
      })
      .strict(),
    thank_you_message: text(2000),
    funds_usage: text(5000),
    surplus_policy: text(5000),
    processor_fee_note: text(3000),
    privacy_contact: z.union([z.literal(""), z.string().email().max(200)]),
    privacy_retention: text(3000),
    og_title: text(120),
    og_description: text(300),
    show_donor_count: z.boolean(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.status === "draft") return;
    for (const field of [
      "animal_name",
      "summary",
      "story",
      "guardian_name",
      "contact_email",
      "funds_usage",
      "surplus_policy",
      "privacy_contact",
      "privacy_retention",
      "processor_fee_note",
    ] as const) {
      if (!v[field])
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "Preencha este campo antes de ativar a campanha.",
        });
    }
    if (v.goal_cents < 100)
      ctx.addIssue({
        code: "custom",
        path: ["goal_cents"],
        message: "Defina a meta real antes de ativar a campanha.",
      });
    if (!v.costs.length || v.costs.some((cost) => cost.amount_cents < 1))
      ctx.addIssue({
        code: "custom",
        path: ["costs"],
        message:
          "Informe os custos reais previstos antes de publicar a campanha.",
      });
  });
export const updateSchema = z
  .object({
    id: z.string().uuid().optional(),
    campaign_id: z.string().uuid(),
    title: text(200).min(3),
    body: text(20_000).min(3),
    media_id: z.string().uuid().nullable(),
    published_at: z.string().datetime().nullable(),
  })
  .strict();
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
    "Informe uma data válida.",
  );
export const expenseSchema = z
  .object({
    id: z.string().uuid().optional(),
    campaign_id: z.string().uuid(),
    title: text(200).min(3),
    category: text(100).min(1),
    amount_cents: money.min(1),
    paid_at: calendarDate.nullable(),
    is_public: z.boolean(),
    document_ids: z.array(z.string().uuid()).max(20),
  })
  .strict();
export const mediaSchema = z
  .object({
    id: z.string().uuid(),
    caption: text(500),
    alt: text(300),
    purpose: z.enum(["gallery", "document"]),
    is_public: z.boolean(),
    authorized: z.boolean(),
    redacted: z.boolean(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.is_public && !v.authorized)
      ctx.addIssue({
        code: "custom",
        path: ["authorized"],
        message: "Autorize a publicação do arquivo.",
      });
    if (v.is_public && v.purpose === "document" && !v.redacted)
      ctx.addIssue({
        code: "custom",
        path: ["redacted"],
        message: "Confirme a ocultação dos dados pessoais no documento.",
      });
  });
export const removeSchema = z.object({ id: z.string().uuid() }).strict();
export const loginSchema = z
  .object({
    email: z.string().email().max(200),
    password: z.string().min(1).max(200),
  })
  .strict();

export function csvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}
export function toCsv(rows: Record<string, unknown>[], columns: string[]) {
  return (
    "\uFEFF" +
    [
      columns.map(csvCell).join(";"),
      ...rows.map((row) => columns.map((key) => csvCell(row[key])).join(";")),
    ].join("\r\n")
  );
}
