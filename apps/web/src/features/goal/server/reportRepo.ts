import { deleteAllReports } from "@/features/reports/server/repo";
import { hash8, log } from "@/lib/logger";

export async function deleteAllReportsForUser(params: { userId: string; requestId: string }) {
  const { userId, requestId } = params;
  const deleted = await deleteAllReports(userId);
  log("info", "reports delete success", { requestId, userIdHash: hash8(userId), deleted });
  return deleted;
}
