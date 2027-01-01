# Cognito でログインして本人の ID を取得する

このディレクトリだけで動く Next.js のサンプルです。QUALog 本体の amplify_outputs.json や DynamoDB は使いません。[画面](app/page.tsx)は Amplify UI の Authenticator を使い、[API](app/api/me/route.ts)は aws-jwt-verify でアクセストークンを検証します。

## まず AWS に接続せずに試す

Node.js 24 と npm を使い、リポジトリ直下から実行します。

```sh
cd examples/cognito
npm ci
npm test
npm run typecheck
npm run build
npm run dev
```

設定がない場合、[トップページ](http://localhost:3000)に設定案内が出ます。別の端末で `curl -i http://localhost:3000/api/me` を実行すると 401 が返ります。テストは検証関数を差し替えて[応答の分岐](app/api/me/session.ts)を確認します。

## 開発用プールでログインする

メールでの登録と SRP 認証を許可した、シークレットなしのアプリクライアントを用意します。[starter.yaml](../../infra/qualog/starter.yaml) を使う場合は出力の UserPoolId と UserPoolClientId を順に examples/cognito/.env.local に設定します。

```dotenv
NEXT_PUBLIC_USER_POOL_ID=
NEXT_PUBLIC_USER_POOL_CLIENT_ID=
```

両方ともブラウザに公開されます。秘密値は入れないでください。[設定処理](app/config.ts)は空白を除いて片方でも空なら未設定と扱います。変更後は開発サーバーを再起動し、本番用には再ビルドします。

画面で登録すると指定先にユーザーが作成されます。メールの確認コードを入力し、ログインして「API の認証を確認」を押します。ユーザー ID を確認してログアウトします。

## GET /api/me の結果を読む

|条件|HTTP|意味|
|---|---|---|
|Bearer がない、または形式が不正|401|設定の有無にかかわらず拒否|
|Bearer 形式だが検証器が未設定|503|プールとクライアントの設定が必要|
|トークンの検証に失敗、または sub が空|401|署名、発行元、期限、用途、クライアント ID に加え、公開鍵の取得失敗も確認|
|検証に成功|200|検証済みの sub を userId として返す|

各応答に `Cache-Control: no-store` とサーバー発行の `x-request-id` が付きます。ログアウト後も発行済みトークンが期限まで検証を通る場合があります。
