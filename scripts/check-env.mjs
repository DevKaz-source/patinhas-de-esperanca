import { existsSync } from "node:fs";
for (const file of [".env.local", ".env"])
  if (existsSync(file)) process.loadEnvFile(file);
const failures = [];
const requireValue = (name, alternate) => {
  const value = process.env[name] || (alternate && process.env[alternate]);
  if (!value)
    failures.push(`Preencha ${name}${alternate ? ` (ou ${alternate})` : ""}.`);
  return value;
};
const url = requireValue("NEXT_PUBLIC_SITE_URL");
try {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash
  )
    throw Error();
} catch {
  failures.push(
    "NEXT_PUBLIC_SITE_URL deve ser uma origem HTTPS pública, sem caminho ou credenciais.",
  );
}
const supabase = requireValue("NEXT_PUBLIC_SUPABASE_URL");
try {
  if (new URL(supabase).protocol !== "https:") throw Error();
} catch {
  failures.push(
    "NEXT_PUBLIC_SUPABASE_URL deve ser a URL HTTPS do projeto hospedado.",
  );
}
requireValue(
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
);
requireValue("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY");
requireValue("MERCADOPAGO_ACCESS_TOKEN");
requireValue("MERCADOPAGO_WEBHOOK_SECRET");
const collector = requireValue("MERCADOPAGO_COLLECTOR_ID");
if (collector && !/^\d+$/.test(collector))
  failures.push("MERCADOPAGO_COLLECTOR_ID deve conter apenas dígitos.");
if (!["test", "production"].includes(process.env.MERCADOPAGO_ENVIRONMENT))
  failures.push("MERCADOPAGO_ENVIRONMENT deve ser test ou production.");
if (
  process.argv.includes("--production") &&
  process.env.MERCADOPAGO_ENVIRONMENT !== "production"
)
  failures.push(
    "Para publicar a campanha real, configure MERCADOPAGO_ENVIRONMENT=production.",
  );
if (!["true", "false"].includes(process.env.MERCADOPAGO_PIX_ENABLED))
  failures.push("MERCADOPAGO_PIX_ENABLED deve ser true ou false.");
if ((process.env.CRON_SECRET || "").length < 32)
  failures.push("CRON_SECRET deve ter pelo menos 32 caracteres aleatórios.");
if (failures.length) {
  console.error(
    `Configuração incompleta (${failures.length}):\n${failures.map((x) => `- ${x}`).join("\n")}`,
  );
  process.exitCode = 1;
} else
  console.log(
    "Variáveis presentes e formatos válidos. Ainda é necessário validar Auth, Storage, conta recebedora, webhook e pagamentos reais conforme docs/payments.md. Nenhuma conexão externa foi verificada por este comando.",
  );
