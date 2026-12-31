type Verify = (token: string) => Promise<{ sub: string }>;

export async function sessionResponse(request: Request, verify: Verify | null) {
  const headers = { "x-request-id": crypto.randomUUID(), "cache-control": "no-store" };
  const unauthorized = () => Response.json(
    { error: "unauthorized" },
    { status: 401, headers: { ...headers, "www-authenticate": "Bearer" } },
  );
  const token = /^Bearer +([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return unauthorized();
  if (!verify) return Response.json({ error: "unavailable" }, { status: 503, headers });
  try {
    const { sub } = await verify(token);
    if (!sub) return unauthorized();
    return Response.json({ userId: sub }, { headers });
  } catch {
    // 検証エラーに含まれるトークンや内部情報を返さない。
    return unauthorized();
  }
}
