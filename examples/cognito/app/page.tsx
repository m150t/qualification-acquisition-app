"use client";

import { Amplify } from "aws-amplify";
import { fetchAuthSession } from "aws-amplify/auth";
import { Authenticator, Button } from "@aws-amplify/ui-react";
import { useState } from "react";
import { cognito } from "./config";

// 認証 UI の初回描画より先に公開設定を読み込む。
if (cognito) Amplify.configure({ Auth: { Cognito: cognito } });

function Session({ logout }: { logout: () => void }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function checkSession() {
    setPending(true);
    setMessage("");
    try {
      const token = (await fetchAuthSession()).tokens?.accessToken;
      if (!token) {
        setMessage("もう一度ログインしてください。");
        return;
      }
      const response = await fetch("/api/me", {
        headers: { Authorization: `Bearer ${token.toString()}` },
        redirect: "error",
        cache: "no-store",
      });
      if (response.status === 401) {
        setMessage("セッションを確認できません。再ログインしてください。");
      } else if (response.ok) {
        const data: unknown = await response.json();
        if (!data || typeof data !== "object" || !("userId" in data) ||
            typeof data.userId !== "string") throw new Error("Invalid response");
        setMessage("認証を確認しました。ユーザー ID は " + data.userId + " です。");
      } else {
        setMessage("API を確認できません。照会 ID " + (response.headers.get("x-request-id") ?? "なし"));
      }
    } catch {
      setMessage("接続できませんでした。時間をおいて再度お試しください。");
    } finally {
      setPending(false);
    }
  }

  return (
    <section>
      <h2>ログイン済み</h2>
      <Button variation="primary" onClick={checkSession} isLoading={pending}>API の認証を確認</Button>
      <p role="status" style={{ overflowWrap: "anywhere" }}>{message}</p>
      <Button onClick={logout}>ログアウト</Button>
    </section>
  );
}

export default function Page() {
  return (
    <main style={{ maxWidth: 540, margin: "8vh auto", padding: "0 20px" }}>
      <h1>アカウント</h1>
      {cognito ? (
        <Authenticator loginMechanisms={["email"]}>
          {({ signOut }) => <Session logout={() => signOut?.()} />}
        </Authenticator>
      ) : (
        <p role="status">認証は未設定です。README に沿って .env.local にユーザープール ID とクライアント ID を設定し、再起動してください。</p>
      )}
    </main>
  );
}
