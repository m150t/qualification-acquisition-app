// ==================================================
// StudyReports テーブルへの CRUD（DynamoDB）
// - route/service から呼ぶ「DBアクセス層」
// ==================================================

import {
  paginateQuery,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { batchDelete } from "@/lib/batchDelete";
import { ddb } from "@/lib/dynamodb";

const REPORTS_TABLE = process.env.DDB_REPORTS_TABLE || "StudyReports";

export type ReportItem = {
  userId: string;

  // PK: userId
  // SK: date = `${reportDate}#${savedAt}`（同じ日付でも複数保存できる設計）
  date: string;

  // 表示/検索用の日付（YYYY-MM-DD）
  reportDate: string;

  studyTime: number | null;
  tasksCompleted: number | null;
  content: string;
  taskStatuses?: Record<string, boolean> | null;

  aiComment: string | null;
  savedAt: string;
};

/** 1件保存（上書きは基本発生しない想定：dateキーがユニークだから） */
export async function putReport(item: ReportItem) {
  await ddb.send(
    new PutCommand({
      TableName: REPORTS_TABLE,
      Item: item,
    }),
  );
}

/** ユーザーの日報一覧（新しい順） */
export async function listReports(userId: string) {
  // Query は 1 MB 単位で区切られる。集計に必要な過去の記録も順に取得する。
  const pages = paginateQuery({ client: ddb }, {
    TableName: REPORTS_TABLE,
    KeyConditionExpression: "userId = :uid",
    ExpressionAttributeValues: { ":uid": userId },
    ScanIndexForward: false,
  });
  const reports: ReportItem[] = [];
  for await (const page of pages) {
    for (const item of page.Items ?? []) reports.push(item as ReportItem);
  }
  return reports;
}

/**
 * 同一 reportDate のうち「最新の1件」のキーを返す
 * - 保存時刻を送信しない旧クライアントとの互換用
 */
export async function findLatestReportKeyByReportDate(userId: string, reportDate: string) {
  const res = await ddb.send(
    new QueryCommand({
      TableName: REPORTS_TABLE,
      KeyConditionExpression: "userId = :uid AND begins_with(#d, :prefix)",
      ExpressionAttributeNames: { "#d": "date" },
      ExpressionAttributeValues: {
        ":uid": userId,
        ":prefix": `${reportDate}#`,
      },
      ScanIndexForward: false,
      Limit: 1,
      ProjectionExpression: "userId, #d",
    }),
  );

  const item = res.Items?.[0] as { userId: string; date: string } | undefined;
  return item ?? null;
}

/** aiComment のみ更新 */
export async function updateAiComment(
  key: { userId: string; date: string },
  aiComment: string,
) {
  await ddb.send(
    new UpdateCommand({
      TableName: REPORTS_TABLE,
      Key: key,
      // AI の応答待ちに削除された日報を再作成しない。
      ConditionExpression: "attribute_exists(userId)",
      UpdateExpression: "SET aiComment = :c",
      ExpressionAttributeValues: { ":c": aiComment },
    }),
  );
}

/**
 * ユーザーの日報を全削除（25件バッチ）
 * - Queryでキー一覧を取り、BatchWriteで消す
 */
export async function deleteAllReports(userId: string) {
  const items: Array<{ userId: string; date: string }> = [];
  let lastKey: Record<string, unknown> | undefined;

  // 全件キー取得（ページング）
  do {
    const res = await ddb.send(
      new QueryCommand({
        TableName: REPORTS_TABLE,
        KeyConditionExpression: "userId = :uid",
        ExpressionAttributeValues: { ":uid": userId },
        ProjectionExpression: "userId, #d",
        ExpressionAttributeNames: { "#d": "date" },
        ExclusiveStartKey: lastKey,
      }),
    );

    if (res.Items) {
      items.push(
        ...res.Items
          .map((item) => ({
            userId: typeof item.userId === "string" ? item.userId : "",
            date: typeof item.date === "string" ? item.date : "",
          }))
          .filter((item) => item.userId && item.date),
      );
    }
    lastKey = res.LastEvaluatedKey as Record<string, unknown> | undefined;
  } while (lastKey);

  return batchDelete(ddb, REPORTS_TABLE, items);
}
