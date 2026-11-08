import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("essential public pages meet automated WCAG AA checks", async ({
  page,
}) => {
  for (const route of ["/", "/transparencia", "/privacidade", "/admin/login"]) {
    await page.goto(route);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
      `Acessibilidade ${route}`,
    ).toEqual([]);
  }
});

test("homepage: honest configuration, responsive navigation and donation selection", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Uma pequena ajuda. Uma nova chance.",
  );
  await expect(page.getByText("A campanha está sendo preparada")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Doações em breve" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Outro valor", exact: true }).click();
  await page.getByLabel("Valor em reais").fill("35,50");
  await expect(page.getByLabel("Valor em reais")).toHaveValue("35,50");
  await page.getByRole("button", { name: "R$ 25", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "R$ 25", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  ).toBeTruthy();
  expect(errors).toEqual([]);
});

for (const path of [
  "/transparencia",
  "/privacidade",
  "/obrigado",
  "/pagina-inexistente",
  "/admin",
]) {
  test(`page ${path} accessible without horizontal overflow`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBeTruthy();
    if (path === "/transparencia")
      await expect(page.getByText("Informações em preparação")).toBeVisible();
    if (path === "/admin")
      await expect(
        page.getByText(/configure|configura/i).first(),
      ).toBeVisible();
    if (path === "/obrigado")
      await expect(page.getByText("Sua ajuda chegou.")).toHaveCount(0);
  });
}

test("browser checkout return cannot fabricate approval", async ({ page }) => {
  await page.goto(
    "/obrigado?donation=11111111-1111-4111-8111-111111111111&status=approved&collection_status=approved",
  );
  await expect(
    page.getByRole("heading", { name: "Aguardando confirmação" }),
  ).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "navegador em que você iniciou",
  );
  await expect(page.getByText("Sua ajuda chegou.")).toHaveCount(0);
});

test("private status UI transitions only after API confirmation, then reflects refund", async ({
  page,
}) => {
  const id = "11111111-1111-4111-8111-111111111111";
  let status = "pending";
  await page.addInitScript(
    ({ id }) => sessionStorage.setItem(`donation:${id}`, "a".repeat(64)),
    { id },
  );
  await page.route(`**/api/donations/${id}`, (route) =>
    route.fulfill({
      json: {
        id,
        status,
        confirmed: status === "approved",
        amount_cents: 2500,
        refunded_cents: status === "refunded" ? 2500 : 0,
        method: "card",
      },
    }),
  );
  await page.goto(`/obrigado?donation=${id}&status=approved`);
  await expect(
    page.getByRole("heading", { name: "Aguardando confirmação" }),
  ).toBeVisible();
  status = "approved";
  await page.getByRole("button", { name: "Atualizar status" }).click();
  await expect(
    page.getByRole("heading", { name: "Sua ajuda chegou." }),
  ).toBeVisible();
  status = "refunded";
  await page.getByRole("button", { name: "Atualizar status" }).click();
  await expect(
    page.getByRole("heading", { name: "Pagamento reembolsado" }),
  ).toBeVisible();
});

test("security headers and unauthenticated mutation boundaries", async ({
  request,
}) => {
  const home = await request.get("/");
  expect(home.headers()["x-content-type-options"]).toBe("nosniff");
  expect(home.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  const donation = await request.post("/api/donations", {
    data: { amount_cents: 1000 },
    headers: { origin: "https://untrusted.invalid" },
  });
  expect(donation.status()).toBe(403);
  const cron = await request.get("/api/cron/reconcile");
  expect(cron.status()).toBe(401);
  const media = await request.get(
    "/api/media/11111111-1111-4111-8111-111111111111",
  );
  expect([404, 503]).toContain(media.status());
});
