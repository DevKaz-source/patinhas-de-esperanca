import { describe, it, expect } from "vitest";
import {
  campaignSchema,
  expenseSchema,
  mediaSchema,
  toCsv,
  csvCell,
  updateSchema,
} from "@/lib/admin/validation";

const uuid = "f3767c55-f15c-4a67-af05-ec1591238daf";
const draft = {
  id: uuid,
  name: "Patinhas de Esperança",
  animal_name: null,
  hero_title: "Cada cuidado faz diferença",
  summary: "",
  story: "",
  treatment_status: "",
  guardian_name: "",
  guardian_bio: "",
  contact_email: "",
  goal_cents: 0,
  status: "draft",
  costs: [],
  social_links: {},
  thank_you_message: "",
  funds_usage: "",
  surplus_policy: "",
  processor_fee_note: "",
  privacy_contact: "",
  privacy_retention: "",
  og_title: "",
  og_description: "",
  show_donor_count: false,
};
describe("Admin content validation", () => {
  it("allows an honest empty draft", () =>
    expect(campaignSchema.safeParse(draft).success).toBe(true));
  it("blocks publishing missing real story, responsibility, goal and privacy terms", () => {
    const result = campaignSchema.safeParse({ ...draft, status: "active" });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.map((issue) => issue.path[0])).toEqual(
        expect.arrayContaining([
          "animal_name",
          "story",
          "guardian_name",
          "goal_cents",
          "privacy_retention",
        ]),
      );
  });
  it("does not accept manual financial totals or arbitrary columns", () =>
    expect(
      campaignSchema.safeParse({ ...draft, raised_cents: 100000 }).success,
    ).toBe(false));
  it("accepts configured active content for subsequent DB cover validation", () =>
    expect(
      campaignSchema.safeParse({
        ...draft,
        status: "active",
        animal_name: "Nome fornecido",
        summary: "Relato fornecido",
        story: "História autorizada",
        guardian_name: "Responsável autorizada",
        contact_email: "contato@example.org",
        goal_cents: 100000,
        funds_usage: "Tratamento informado",
        surplus_policy: "Destinação informada",
        privacy_contact: "dados@example.org",
        privacy_retention: "Prazo informado",
        processor_fee_note: "Taxas conforme condições da conta",
        costs: [{ id: uuid, label: "Custo fornecido", amount_cents: 100000 }],
      }).success,
    ).toBe(true));
  it("blocks script links and negative/fractional cents", () => {
    expect(
      campaignSchema.safeParse({
        ...draft,
        social_links: { instagram: "javascript:alert(1)" },
      }).success,
    ).toBe(false);
    expect(
      expenseSchema.safeParse({
        campaign_id: uuid,
        title: "Consulta",
        category: "Veterinário",
        amount_cents: 1.4,
        paid_at: null,
        is_public: false,
        document_ids: [],
      }).success,
    ).toBe(false);
  });
  it("requires explicit authorization for public media", () =>
    expect(
      mediaSchema.safeParse({
        id: uuid,
        caption: "Foto",
        alt: "Descrição",
        purpose: "gallery",
        is_public: true,
        authorized: false,
        redacted: false,
      }).success,
    ).toBe(false));
  it("rejects a malformed update relation", () =>
    expect(
      updateSchema.safeParse({
        campaign_id: uuid,
        title: "Consulta",
        body: "Descrição autorizada",
        media_id: "../../etc",
        published_at: null,
      }).success,
    ).toBe(false));
  it("also blocks incomplete paused and closed campaigns from becoming public", () => {
    for (const status of ["paused", "closed"])
      expect(campaignSchema.safeParse({ ...draft, status }).success).toBe(
        false,
      );
  });
  it("requires image documents to be redacted before publication", () => {
    expect(
      mediaSchema.safeParse({
        id: uuid,
        caption: "Comprovante",
        alt: "Comprovante com dados ocultados",
        purpose: "document",
        is_public: true,
        authorized: true,
        redacted: false,
      }).success,
    ).toBe(false);
    expect(
      mediaSchema.safeParse({
        id: uuid,
        caption: "Comprovante",
        alt: "Comprovante com dados ocultados",
        purpose: "document",
        is_public: true,
        authorized: true,
        redacted: true,
      }).success,
    ).toBe(true);
  });
  it("rejects impossible expense dates instead of rolling them into the following month", () => {
    expect(
      expenseSchema.safeParse({
        campaign_id: uuid,
        title: "Consulta",
        category: "Veterinário",
        amount_cents: 10000,
        paid_at: "2026-02-30",
        is_public: false,
        document_ids: [],
      }).success,
    ).toBe(false);
  });
});
describe("CSV export protects spreadsheet clients", () => {
  it.each([
    '=HYPERLINK("https://evil")',
    "+SUM(1,2)",
    "-1+1",
    "@SUM(A1)",
    "  =1+1",
    "\tmalicious",
  ])("neutralizes formula cell %s", (value) =>
    expect(csvCell(value)).toMatch(/^"'/),
  );
  it("preserves Portuguese text and escapes quotes/newlines", () => {
    const csv = toCsv(
      [{ title: 'Doação "autorizada"\nNova linha' }],
      ["title"],
    );
    expect(csv).toContain('Doação ""autorizada""\nNova linha');
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });
});
