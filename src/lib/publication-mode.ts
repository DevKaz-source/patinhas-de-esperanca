/** Explicit, server-only prelaunch mode. Does not affect existing payment webhooks or refunds. */
export function isPortfolioMode(): boolean {
  return process.env.PUBLIC_CAMPAIGN_MODE === "portfolio";
}
