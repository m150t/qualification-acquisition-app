# メール認証と保護された API

Next.js App Router でメール登録、確認コード入力、ログイン、API 認証、ログアウトを試すサンプル。Node.js 24 と npm を使う。QUALog 本体の設定や実データは不要。

## 起動

1. このディレクトリで `npm ci` を実行する。
2. [既存のスターター](../../infra/qualog/starter.yaml) の出力 UserPoolId、UserPoolClientId を順に .env.local に設定する。メールログインと SRP を許可したシークレットなしの Cognito アプリクライアントを使う。未設定でも案内画面と API の拒否動作は試せる。

   ```dotenv
   NEXT_PUBLIC_USER_POOL_ID=
   NEXT_PUBLIC_USER_POOL_CLIENT_ID=
   ```

3. `npm run dev` で起動し http://localhost:3000 を開く。登録後にメールで届くコードを入力し、ログインして「API の認証を確認」を押す。ユーザー ID を確認してログアウトする。実際の登録は指定したプールにユーザーを作成するため、開発用プールを使う。
4. 次のアプリではこのフォルダの中身をプロジェクトルートに置く。Hosting のビルド前に上記2変数を設定する。公開値の変更後は再ビルドが必要。秘密鍵やクライアントシークレットは設定しない。

## 再利用する箇所

- apps/web/src/app/Providers.tsx の初期化を app/config.ts と app/page.tsx に分けた。Amplify UI の Authenticator がセッションを管理する。
- apps/web/src/lib/authServer.ts の Bearer 認証を app/api/me/route.ts に移し、aws-jwt-verify で署名、発行元、期限、アクセストークン種別、クライアント ID を検証する。初回検証には Cognito 公開鍵への通信が必要。
- apps/web/src/lib/apiRouteHelpers.ts のリクエスト ID をサーバー側で発行する。app/api/me/session.ts は検証済み sub だけを返す。機能追加時はこの値を所有者として権限を確認する。ログアウト済みでも発行済みトークンは期限まで署名検証を通る場合がある。

## 確認

`npm test` は検証関数を差し替えた HTTP 境界のテスト。実際の Cognito の動作は上記手順で別途確認する。
`npm run typecheck` と `npm run build` で型と本番ビルドを検証する。
`curl -i http://localhost:3000/api/me` は 401 と Cache-Control: no-store を返す。Bearer がありプール未設定なら 503、検証失敗なら 401 になる。
