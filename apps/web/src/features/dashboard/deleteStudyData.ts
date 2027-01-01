// 目標削除 API が日報も削除するため、日報 API には重ねて送信しない。
export async function deleteStudyData(headers: Record<string, string>): Promise<void> {
  const response = await fetch("/api/goals", {
    method: "DELETE",
    headers,
    redirect: "error",
  });
  if (!response.ok) throw new Error(`Goal deletion failed (${response.status})`);

  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true) {
    throw new Error("Goal deletion was not confirmed");
  }
}
