# QUALog｜資格学習の計画と記録

[![QUALog CI](https://github.com/m150t/qualification-acquisition-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/m150t/qualification-acquisition-app/actions/workflows/ci.yml)

QUALog は、資格試験までの学習計画を作り、日々のタスクと学習時間を記録する Web アプリです。個人で開発・運用し、サービス終了を機に、次の開発に使える実装と判断の経緯を整理しました。以下は終了時の改修を含むコードの説明です。

**Next.js App Router · TypeScript · Tailwind CSS · Amplify Gen 2 · Cognito · DynamoDB · OpenAI API**

[構成図と AWS 運用記録](infra/qualog/README.md)　·　[開発からサービス終了までの振り返り](docs/lessons.md)　·　[認証サンプル](examples/cognito/README.md)　·　[開発規約](AGENTS.md)

## 計画を作り、日報で進み具合を確かめる

|目標の保存|学習計画|日報の入力|
|---|---|---|
|<img src="docs/images/goal-save.png" width="220" alt="計画を上書きする前の確認">|<img src="docs/screenshots/plan-390.png" width="220" alt="日別のタスク">|<img src="docs/screenshots/report-total-390.png" width="220" alt="その日の合計時間の入力">|

1. **計画を作る**　資格名、試験日、週の学習時間を入力します。AI が提案した最大14段階のテーマと課題をサーバーが日別に展開します。長い計画では同じ課題が繰り返されるため、画面で調整できます。生成できない場合は標準案も使えます。
2. **予定を変更する**　[「今日は休む」](apps/web/src/features/goal/server/service.ts)を選ぶと、完了チェックの有無にかかわらず、選択日のタスクすべてが翌日に移ります。保存済みの日報は移動しません。既存の目標を編集すると日報は残りますが、新しい計画で上書きすると確認後に日報を削除します。
3. **その日の合計を記録する**　朝に1時間、夜にさらに1時間学習したら、夜は「2時間」と入力します。日報は2件残り、[日別集計](apps/web/src/features/reports/studyByDate.ts)は保存時刻が新しい方の2時間を採用します。後から短い時間に訂正した場合も最新値を使います。

## 日報の保存とコメント生成

[日報画面](apps/web/src/features/reports/DailyReport.tsx)は、まず日報を保存し、成功後にコメントを依頼します。画面では応答を待ちますが、コメントの取得に失敗しても日報は残ります。

|[フィードバック API](apps/web/src/features/reports/feedback/server/service.ts) の結果|保存した日報への反映|
|---|---|
|AI が文章を返す|生成文を追記する|
|タイムアウト、または応答の文章が空|API が返した定型文を追記する|
|API エラーでコメントを取得できない|コメントを追記しない|

追記には学習日と最初の保存で返された保存時刻を使います。同じ日に別の日報を保存しても、先に依頼したコメントの反映先は変わりません。[更新先のテスト](tests/report-pages.mjs)で確認できます。

計画生成では資格名や試験日、週の学習時間、試験情報を、コメント生成では日付、メモ、学習時間、完了件数、当日の予定や達成率を OpenAI API に渡します。検証には架空の記録を使ってください。

## 実装を読む

|設計上の問い|実装と判断|
|---|---|
|誰のデータを更新するか|[認証処理](apps/web/src/lib/authServer.ts) で Cognito アクセストークンの署名・発行元・クライアント ID・有効期限を検証し、[目標 API](apps/web/src/app/api/goals/route.ts) で本人の ID を渡します。|
|「今日」をどう揃えるか|[日付処理](apps/web/src/lib/studyDate.ts) が日本時間で学習日を決めます。日付の加減算は端末の夏時間に依存しません。|
|学習記録をどう残すか|[日報の保存](apps/web/src/features/reports/server/repo.ts) は利用者 ID と「学習日＋保存時刻」で同じ日の複数記録を区別します。|
|外部サービスが遅いときはどうするか|[AI 呼び出し](apps/web/src/lib/ai/timeout.ts) では待機時間を制限し、[一括削除](apps/web/src/lib/batchDelete.ts) では DynamoDB が返した未処理分だけを再送します。|
|誰にリマインダーを送るか|[通知 Lambda](amplify/functions/send-study-reminders/handler.ts) は購読先があり、当日の予定がある人を対象にします。学習時間か完了件数が正、または完了タスクがあれば通知を省きます。|

## 自動チェックとローカル検証

[QUALog CI](.github/workflows/ci.yml) はプルリクエストと main への push で次の2つのジョブを実行します。結果は PR の Checks から確認できます。

- **web** で Web の lint・型チェック、ルートと Web のテスト、Next.js の本番ビルドを実行します。
- **cloudformation** で `infra/qualog/*.yaml` を[静的に検査](infra/qualog/README.md#テンプレートの検証)します。AWS へのデプロイや実環境での権限確認は行いません。

Node.js 24 と npm を使い、リポジトリのルートで実行します。テストはモックとテスト鍵を利用します。AWS リソースの作成や OpenAI の実キーは不要です。

```sh
npm ci --workspace apps/web --no-audit --no-fund
npm run lint
npm run typecheck
node --test tests/*.mjs apps/web/tests/*.mjs
npm run build:web
```

CI には Amplify バックエンドのデプロイと独立した認証サンプルの検証は含まれません。画面を動かすには、[アプリの接続設定](infra/qualog/README.md#アプリの接続設定)を確認してください。認証だけを試す場合は独立した [Cognito サンプル](examples/cognito/README.md) を使えます。

### AI 生成 API の利用制限

`/api/plan` と `/api/feedback` はそれぞれ、認証ユーザーごとに直近60秒で10回まで受け付けます。入力検証の前に数えるため、入力エラーも含みます。超過時は HTTP 429 と `Retry-After`（秒）を返し、生成処理を呼びません。

履歴はプロセス内で各 API 最大1万人分を保持します。満杯の間は新規利用者にも 429 を返します。再起動で履歴は消え、別インスタンスとは共有されません。複数インスタンスで費用を管理する場合は共有ストアでの制限を追加してください。
