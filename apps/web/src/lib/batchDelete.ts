import { BatchWriteCommand } from "@aws-sdk/lib-dynamodb";
import type { BatchWriteCommandInput, DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

type Writes = NonNullable<BatchWriteCommandInput["RequestItems"]>[string];

export async function batchDelete(
  client: DynamoDBDocumentClient,
  table: string,
  keys: readonly Record<string, string>[],
): Promise<number> {
  // BatchWriteItem の上限は25件。部分成功時は未処理分だけ再送する。
  for (let offset = 0; offset < keys.length; offset += 25) {
    let pending: Writes = keys.slice(offset, offset + 25).map(Key => ({ DeleteRequest: { Key } }));
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt > 0) {
        await new Promise(resolve => setTimeout(resolve, 50 * 2 ** (attempt - 1)));
      }
      const result = await client.send(new BatchWriteCommand({ RequestItems: { [table]: pending } }));
      pending = result.UnprocessedItems?.[table] ?? [];
      if (!pending.length) break;
    }
    if (pending.length) throw new Error("DynamoDB batch deletion incomplete");
  }
  return keys.length;
}
