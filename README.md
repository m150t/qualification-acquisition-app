# QUALog｜資格学習の計画と記録

学習目標を決め、日々のタスクと実績を記録し、レポートで振り返る Next.js アプリです。予定が残っている日に Web Push で記録を促し、3日続けて未実施なら計画の見直しを提案します。

## 実装を読む

|機能|コードと設計上のポイント|
|---|---|
|メール認証|[Cognito の設定](amplify/auth/resource.ts) と [API の認証処理](apps/web/src/lib/authServer.ts)。署名を検証したトークンから利用者を特定します。|
|目標管理|[Route Handler](apps/web/src/app/api/goals/route.ts) が認証と HTTP 応答を担当し、[サービス層](apps/web/src/features/goal/server/service.ts) に処理を渡します。|
|学習リマインダー|[スケジュール](amplify/functions/send-study-reminders/resource.ts) と [配信処理](amplify/functions/send-study-reminders/handler.ts)。日付判定を日本時間に合わせ、失効した購読を除外します。|
|AWS 構成|[構成図と運用メモ](infra/qualog/README.md)・[取得したリソースの集計](infra/qualog/inventory.md)・[テーブル設計](infra/qualog/tables.yaml)|

## 開発環境

Next.js App Router、TypeScript、Tailwind CSS、Amplify Gen 2、Cognito、DynamoDB を使用します。開発用の AWS 環境で生成した `amplify_outputs.json` を `apps/web/` に置きます。生成設定や秘密値はコミットしないでください。認証だけのサンプル用スタックでは本体の全機能は動作しません。

リポジトリのルートで依存関係をインストールし、下記の通知設定や利用する機能の環境変数を確認してから起動します。

```sh
npm ci
npm run dev:web
```

検証にはルートで `npm run lint`、`npm run typecheck`、`npm run build:web` を使用します。

## PWA / Web Push の設定

Web Push のリマインド通知は、`Asia/Tokyo` タイムゾーンの毎日20時に実行されます。デプロイ前に以下を設定してください。

1. P-256形式のVAPIDキーペアを生成します。URLセーフBase64形式の公開鍵をAmplifyシークレットの`VAPID_PUBLIC_KEY`に、32バイトのURLセーフBase64形式の秘密鍵を`VAPID_PRIVATE_KEY`に保存します。
2. 認証済みクライアントが`/api/push-subscriptions`から公開鍵を取得できるよう、サーバーの実行時環境変数`VAPID_PUBLIC_KEY`にも同じ公開鍵を設定します。
3. `StudyGoals`と`StudyReports`へのアクセスに使用する既存のAmplifyシークレット`DDB_ACCESS_KEY_ID`と`DDB_SECRET_ACCESS_KEY`を設定します。デプロイ先のテーブル名やリージョンが初期値と異なる場合は、`DDB_GOALS_TABLE`、`DDB_REPORTS_TABLE`、`DDB_REGION`を上書きします。

Push購読情報は既存の`StudyGoals`アイテムの`pushSubscriptions`属性に保存するため、破壊的なテーブル移行は不要です。日報の学習時間が1以上、完了タスク数が1以上、またはいずれかのタスク状態が完了の場合、その日は実施済みと判定します。今日を含む直近3日間のすべてに予定タスクがあり、いずれも未実施の場合は、通常のリマインドではなく計画の見直しを促す通知を送信します。
