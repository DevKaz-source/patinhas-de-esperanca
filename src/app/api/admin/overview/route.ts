import { getAdminSnapshot } from "@/lib/admin/data";
import { safeError } from "@/lib/security";
export async function GET() {
  try {
    return Response.json(await getAdminSnapshot(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return safeError(error);
  }
}
