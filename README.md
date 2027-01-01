# QUALog｜資格学習の計画と記録

資格試験までの学習計画を作り、日々の実績を記録する個人開発アプリです。予定どおり進まない日には、未完了のタスクを翌日に移せます。

**Next.js App Router · TypeScript · Tailwind CSS · Amplify Gen 2 · Cognito · DynamoDB · OpenAI API**

[構成図と AWS 運用記録](infra/qualog/README.md)　·　[開発の振り返り](docs/lessons.md)　·　[認証サンプル](examples/cognito/README.md)

## 学習の流れ

<table>
<tr><td width="260"><img src="docs/images/goal-save.png" width="245" alt="目標と日ごとの学習計画、上書き前の日報削除警告"></td>
<td valign="top">

### 1. 試験日から計画を作る

資格名、試験日、週の学習時間を入力します。AI が計画を返せないときは、端末側で編集可能な代替案を作ります。

### 2. 日報を残す

当日のタスクと学習時間を記録します。日報を先に保存し、その後に AI コメントを取得するため、コメント生成に失敗しても記録が残ります。

### 3. 計画を見直す

通知を有効にすると、毎日20時（日本時間）に予定と実績を確認します。今日を含む3日間すべてに予定があり、いずれも未実施なら計画の見直しを提案します。

画面例はテスト用データです。既存計画の編集では日報を保持し、新規計画で上書きするときは削除前に確認します。

</td></tr>
</table>

## 実装を読む

|設計上の問い|実装と判断|
|---|---|
|誰のデータを更新するか|[認証処理](apps/web/src/lib/authServer.ts) で Cognito の署名とクレームを検証し、[目標 API](apps/web/src/app/api/goals/route.ts) で本人の ID を渡します。|
|「今日」をどう揃えるか|[日付処理](apps/web/src/lib/studyDate.ts) が日本時間で学習日を決めます。日付の加減算は端末の夏時間に依存しません。|
|学習記録をどう残すか|[日報の保存](apps/web/src/features/reports/server/repo.ts) は利用者 ID と「学習日＋保存時刻」で同じ日の複数記録を区別します。|
|外部サービスが遅いときはどうするか|[AI 呼び出し](apps/web/src/lib/ai/timeout.ts) では待機時間を制限し、[一括削除](apps/web/src/lib/batchDelete.ts) では DynamoDB が返した未処理分だけを再送します。|
|誰にリマインダーを送るか|[通知 Lambda](amplify/functions/send-study-reminders/handler.ts) は購読先があり、当日の予定がある人を対象にします。学習時間か完了件数が正、または完了タスクがあれば通知を省きます。|

## ローカルで検証する

Node.js 24 と npm を使い、リポジトリのルートで実行します。テストはモックとテスト鍵を利用します。AWS リソースの作成や OpenAI の実キーは不要です。

```sh
npm ci
node --test tests/*.mjs apps/web/tests/*.mjs
npm run lint
npm run typecheck
npm run build:web
```

## 開発環境に接続する

1. 開発用の Cognito 設定を含む `apps/web/amplify_outputs.json` を用意します。このファイルは Git の追跡対象です。既存の接続先が使えるとは限りません。差し替えた設定を誤って公開しないよう、コミット前に差分を確認してください。
2. 利用する機能に合わせてサーバーの環境変数を設定します。秘密値はリポジトリに含めません。
3. `npm run dev:web` で起動し、[ローカルのログイン画面](http://localhost:3000/login) を開きます。

|用途|設定|
|---|---|
|データ保存|既定リージョンは ap-northeast-1。DDB_REGION で変更できます。Web サーバーは明示的な認証情報を省くと AWS SDK の既定の認証情報を使います。接続先と権限を確認してください。|
|テーブル名|DDB_GOALS_TABLE、DDB_REPORTS_TABLE、DDB_CERTIFICATIONS_TABLE、DDB_CUSTOM_CERTIFICATIONS_TABLE。既定値は順に StudyGoals、StudyReports、Certifications、CustomCertifications です。|
|AI|OPENAI_API_KEY はサーバー専用。PLAN_API_TIMEOUT_MS は既定30秒、FEEDBACK_API_TIMEOUT_MS は既定8秒。設定値の単位はミリ秒です。|
|Web Push|Web の VAPID_PUBLIC_KEY と Lambda 側の公開鍵を一致させます。購読情報は StudyGoals の pushSubscriptions 属性に保存します。|

[通知関数の定義](amplify/functions/send-study-reminders/resource.ts) は Amplify シークレットとして VAPID_PUBLIC_KEY、VAPID_PRIVATE_KEY、DDB_ACCESS_KEY_ID、DDB_SECRET_ACCESS_KEY を参照します。VAPID には P-256 の鍵ペアを使い、公開鍵と32バイトの秘密鍵を URL セーフな Base64 で設定します。再利用時は連絡先、リージョン、テーブル名を確認し、DynamoDB へのアクセスには実行ロールへの移行を検討してください。

## 次のプロジェクトに持ち出すもの

- [インフラ定義](infra/qualog/README.md) には取得時の構成記録と新規環境向け CloudFormation があります。既存データ、配布物、本体の全機能は復元されません。
- [Next.js と Cognito のサンプル](examples/cognito/README.md) は本体から独立しています。メール認証と保護 API の確認だけならここから始められます。
