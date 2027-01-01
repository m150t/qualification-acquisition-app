// 実際の Cognito やネットワークを使わず、テスト専用の鍵と設定で検証する。
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const requireWeb = createRequire(new URL("../apps/web/package.json", import.meta.url));
const ts = requireWeb("typescript");

test("Cognito の設定と署名を確認し、本人の ID だけを採用する", async t => {
  const dir = await mkdtemp(join(tmpdir(), "qualog-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = await readFile(new URL("../apps/web/src/lib/authServer.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const filename = join(dir, "auth.cjs");
  await writeFile(filename, outputText.replace("../../amplify_outputs.json", "./outputs.json"));
  await writeFile(join(dir, "outputs.json"), JSON.stringify({
    auth: { aws_region: "ap-northeast-1", user_pool_id: "test", user_pool_client_id: "client" },
  }));
  const { requireAuth } = requireWeb(filename);
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const keys = [{ kid: "local", ...publicKey.export({ format: "jwk" }) }];
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const fetchKeys = t.mock.method(globalThis, "fetch", async () => Response.json({ keys }));
  const claims = {
    iss: "https://cognito-idp.ap-northeast-1.amazonaws.com/test",
    client_id: "client", sub: "user", exp: Math.floor(Date.now() / 1000) + 300, token_use: "access",
  };
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  function verify(changes, header = { alg: "RS256", kid: "local" }) {
    const data = encode(header) + "." + encode({ ...claims, ...changes });
    const signature = sign("RSA-SHA256", Buffer.from(data), privateKey).toString("base64url");
    return requireAuth(new Request("https://example.org", {
      headers: { authorization: "Bearer " + data + "." + signature },
    }));
  }
  assert.equal((await verify({})).userId, "user");
  assert.equal(await verify({ token_use: "id", aud: "client" }), null);
  for (const change of [{ exp: 1 }, { exp: "invalid" }, { sub: 1 }, { sub: " " },
    { iss: "other" }, { client_id: "other" }, { token_use: "id", aud: "other" }]) {
    assert.equal(await verify(change), null);
  }
  assert.equal(await verify({}, { kid: "local" }), null);
  const rotated = { kid: "rotated", alg: "RS256" };
  assert.equal(await verify({}, rotated), null);
  assert.equal(fetchKeys.mock.callCount(), 1);
  assert.equal(fetchKeys.mock.calls[0].arguments[1].redirect, "error");
  assert.ok(fetchKeys.mock.calls[0].arguments[1].signal instanceof AbortSignal);

  // 鍵の切り替え時は並行リクエストが同じ更新を待つ。
  t.mock.timers.tick(10_000);
  keys[0] = { ...keys[0], kid: rotated.kid };
  const results = await Promise.all([verify({}, rotated), verify({}, rotated)]);
  assert.deepEqual(results.map(result => result?.userId), ["user", "user"]);
  assert.equal(fetchKeys.mock.callCount(), 2);
  assert.equal(await verify({}), null);

  // キャッシュ期限後の取得失敗時は古い鍵で認証しない。
  t.mock.timers.tick(6 * 60 * 60 * 1000);
  const fresh = { exp: Math.floor(Date.now() / 1000) + 300 };
  fetchKeys.mock.mockImplementationOnce(async () => { throw new Error("timeout"); });
  assert.equal(await verify(fresh, rotated), null);
  assert.equal(await verify(fresh, rotated), null);
  assert.equal(fetchKeys.mock.callCount(), 3);
  t.mock.timers.tick(10_000);
  assert.equal((await verify(fresh, rotated)).userId, "user");
});
