import { DeleteCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { batchDelete } from "@/lib/batchDelete";
import { deleteAllReports } from "@/features/reports/server/repo";
import { ddb } from "@/lib/dynamodb";

const GOALS_TABLE = process.env.DDB_GOALS_TABLE || "StudyGoals";
const CUSTOM_CERTIFICATIONS_TABLE = process.env.DDB_CUSTOM_CERTIFICATIONS_TABLE || "CustomCertifications";

export async function deleteGoalByUserId(userId: string) {
  await ddb.send(new DeleteCommand({ TableName: GOALS_TABLE, Key: { userId } }));
}

/**
 * Reports: PK=userId, SK=date(= "YYYY-MM-DD#savedAt") を Query で全件取得して削除
 */
export async function deleteAllReportsByUserId(userId: string) {
  await deleteAllReports(userId);
}

/**
 * CustomCertifications:
 * - 現状スキーマ不明で userId Query ができないので Scan+Filter を暫定維持
 * - ただし「UnprocessedItemsリトライ」は必須
 *
 * TODO: テーブル設計を userId PK（or userId GSI）にして Query で消せるようにする
 */
export async function deleteAllCustomCertificationsByUserId(userId: string) {
  const keys: Array<{ id: string }> = [];
  let lastEvaluatedKey: Record<string, unknown> | undefined;

  do {
    const res = await ddb.send(
      new ScanCommand({
        TableName: CUSTOM_CERTIFICATIONS_TABLE,
        FilterExpression: "userId = :uid",
        ExpressionAttributeValues: { ":uid": userId },
        ProjectionExpression: "id",
        ExclusiveStartKey: lastEvaluatedKey,
      }),
    );

    keys.push(
      ...(res.Items ?? [])
        .map((it) => ({ id: typeof it.id === "string" ? it.id : "" }))
        .filter((key) => key.id),
    );

    lastEvaluatedKey = res.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (lastEvaluatedKey);

  await batchDelete(ddb, CUSTOM_CERTIFICATIONS_TABLE, keys);
}
