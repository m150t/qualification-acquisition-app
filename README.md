# QUALog｜資格学習の計画と記録

[![QUALog CI](https://github.com/m150t/qualification-acquisition-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/m150t/qualification-acquisition-app/actions/workflows/ci.yml)

資格試験の勉強で、予定どおりに進まなかった翌日に何から再開するか。QUALog は、この判断を助けるために作った個人開発の Web アプリです。試験日から日別の計画を作り、勉強できなかった日は「今日は休む」から未完了のタスクを翌日に移せます。

このリポジトリには、サービス終了にあたって整理した実装・AWS 構成・テスト・設計判断を残しています。終了時の改修も含むため、運用当時の構成と現在のコードには違いがあります。

**Next.js App Router · TypeScript · Tailwind CSS · Amplify Gen 2 · Cognito · DynamoDB · OpenAI API**

[構成図と AWS 運用記録](infra/qualog/README.md)　·　[開発からサービス終了までの振り返り](docs/lessons.md)　·　[認証サンプル](examples/cognito/README.md)

## サービスを閉じて残った問い

働き方が変わり、自分自身の資格取得への意欲も薄れました。利用者の伸びが止まるなか、ドメイン更新を機に、限られた時間を次のサービスに使うことにしました。

作り手として最後まで難しかったのは、勉強を休んだ翌日にも開きたいと思える画面を作ることと、個人が運営するサービスに安心して記録を預けてもらうことです。[振り返り](docs/lessons.md) には、AI と開発した約1年後に同じコードを見直して気づいたことも残しました。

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

## 設計で工夫したこと

### AI の応答を待たずに学習記録を残す

日報の保存と AI コメントの生成を分けました。同じ日に別の記録を保存しても、遅れて届いたコメントは最初の保存時刻をキーにして元の日報へ反映します。[画面の処理](apps/web/src/features/reports/DailyReport.tsx) と [保存先を確かめるテスト](tests/report-pages.mjs) を合わせて読めます。

```mermaid
sequenceDiagram
    participant U as 日報画面
    participant R as 日報API
    participant A as フィードバックAPI
    U->>R: 学習日、時間、タスク、メモを保存
    R-->>U: 保存時刻を返す
    U->>A: 保存した内容でコメントを依頼
    alt 生成成功
        A-->>U: コメント
        U->>R: 学習日と保存時刻を指定して更新
    else 生成失敗
        U->>U: エラーを表示し、保存済みの日報を残す
    end
```

### 長期の計画でも生成量を抑える

366日分を一度に書き出す方式から、AI が最大14段階のテーマと課題を作り、アプリが日付を割り当てる方式に変更しました。長い段階では課題を繰り返します。日ごとの細かな調整はユーザーが行えます。

[段階を日別に展開する処理](apps/web/src/features/goal/plan/server/normalize.ts) · [不完全な回答のテスト](tests/plan-generation.mjs) · [標準計画の画面例](docs/screenshots/plan-390.png)

### 運用後に見直した点

|当初の課題|現在の実装|確認方法|
|---|---|---|
|DynamoDB の一括削除で未処理分が残り得た|未処理分のみ再送し、上限到達時はエラーを返す|[部分失敗のテスト](tests/batch-delete.mjs)|
|API に ID トークンも渡せた|認証をアクセストークンに統一し、公開鍵更新にも対応|[認証テスト](tests/auth-server.mjs)|
|学習計画生成の呼び出し上限がなかった|認証後、生成前にユーザー別の上限を確認|[API の境界値テスト](tests/ai-rate-limit.mjs)|
|日報の集計が画面に埋め込まれていた|集計処理を分離し、日付境界を単独でテスト可能にした|[集計テスト](tests/study-views.mjs)|

## 実装を読む

|設計上の問い|実装と判断|
|---|---|
|誰のデータを更新するか|[認証処理](apps/web/src/lib/authServer.ts) で Cognito アクセストークンの署名・発行元・クライアント ID・有効期限を検証し、[目標 API](apps/web/src/app/api/goals/route.ts) で本人の ID を渡します。|
|「今日」をどう揃えるか|[日付処理](apps/web/src/lib/studyDate.ts) が日本時間で学習日を決めます。日付の加減算は端末の夏時間に依存しません。|
|学習記録をどう残すか|[日報の保存](apps/web/src/features/reports/server/repo.ts) は利用者 ID と「学習日＋保存時刻」で同じ日の複数記録を区別します。|
|外部サービスが遅いときはどうするか|[AI 呼び出し](apps/web/src/lib/ai/timeout.ts) では待機時間を制限し、[一括削除](apps/web/src/lib/batchDelete.ts) では DynamoDB が返した未処理分だけを再送します。|
|誰にリマインダーを送るか|[通知 Lambda](amplify/functions/send-study-reminders/handler.ts) は購読先があり、当日の予定がある人を対象にします。学習時間か完了件数が正、または完了タスクがあれば通知を省きます。|

## 次の開発に持ち出すルール

[開発規約](docs/development.md) に、今回の改修から得た判断基準をまとめました。例えば同じ日に2回保存できる機能では、保存のたびに足すのか、その日の合計を更新するのかを決めます。QUALog の日報では、朝に1時間、夜に合計2時間と入力した場合、その日の実績は2時間です。[AGENTS.md](AGENTS.md) と [PR テンプレート](.github/pull_request_template.md) からも、変更に関係する項目を確認できます。

## 自動チェックとローカル検証

[QUALog CI](.github/workflows/ci.yml) はプルリクエストと main への push で次の2つのジョブを実行します。結果は PR の Checks から確認できます。

- **web** で Web の lint・型チェック、ルートと Web のテスト、Next.js の本番ビルドを実行します。
- **cloudformation** で `infra/qualog/*.yaml` を静的に検査します。AWS へのデプロイや実環境での権限確認は行いません。

Node.js 24 と npm を使い、リポジトリのルートで実行します。テストはモックとテスト鍵を利用します。AWS リソースの作成や OpenAI の実キーは不要です。

```sh
npm ci --workspace apps/web --no-audit --no-fund
npm run lint
npm run typecheck
node --test tests/*.mjs apps/web/tests/*.mjs
npm run build:web
```

CloudFormation は Python 3.12 の仮想環境で検証できます。

```sh
python -m pip install cfn-lint==1.64.0
cfn-lint infra/qualog/*.yaml
```

## 開発環境に接続する

1. 開発用の Cognito 設定を含む `apps/web/amplify_outputs.json` を用意します。このファイルは Git の追跡対象です。既存の接続先が使えるとは限りません。差し替えた設定を誤って公開しないよう、コミット前に差分を確認してください。
   API にはアクセストークンを Bearer 形式で送ります。ID トークンのみを送る旧クライアントは 401 になるため、フロントと API を一緒に更新してください。
2. 利用する機能に合わせてサーバーの環境変数を設定します。秘密値はリポジトリに含めません。
3. `npm run dev:web` で起動し、[ローカルのログイン画面](http://localhost:3000/login) を開きます。

|用途|設定|
|---|---|
|データ保存|既定リージョンは ap-northeast-1。DDB_REGION で変更できます。Web と通知関数は AWS SDK の標準認証情報チェーンを使います。下記のロール設定を先に確認してください。|
|テーブル名|DDB_GOALS_TABLE、DDB_REPORTS_TABLE、DDB_CERTIFICATIONS_TABLE、DDB_CUSTOM_CERTIFICATIONS_TABLE。既定値は順に StudyGoals、StudyReports、Certifications、CustomCertifications です。|
|AI|OPENAI_API_KEY はサーバー専用。PLAN_API_TIMEOUT_MS は既定30秒、FEEDBACK_API_TIMEOUT_MS は既定8秒。設定値の単位はミリ秒です。|
|Web Push|Web の VAPID_PUBLIC_KEY と Lambda 側の公開鍵を一致させます。購読情報は StudyGoals の pushSubscriptions 属性に保存します。|

[通知関数の定義](amplify/functions/send-study-reminders/resource.ts) は Amplify シークレットとして VAPID_PUBLIC_KEY、VAPID_PRIVATE_KEY を参照します。VAPID には P-256 の鍵ペアを使い、公開鍵と32バイトの秘密鍵を URL セーフな Base64 で設定します。再利用時は連絡先、リージョン、テーブル名を確認してください。

### DynamoDB の実行ロールへの移行

**稼働中の環境では自動デプロイ前に権限を設定してください。** 終了済みの環境を記録のために再作成する必要はありません。

1. Amplify Hosting の対象ブランチに SSR コンピューティングロールを設定し、通知 Lambda の実行ロールも確認します。ビルド用サービスロールとは区別します。
2. テーブルと同じアカウント・リージョンで [権限テンプレート](infra/qualog/dynamodb-access.yaml) を CAPABILITY_IAM 付きで適用します。WebRole と ReminderRole には別々の既存ロール名（ARN は不可）を指定し、4テーブルの名前を実環境に合わせます。Web には4テーブルの操作、通知には目標の Scan・UpdateItem と日報の Query を許可します。既存の広い権限は別途確認してください。
3. Web と通知関数をデプロイし、検証用アカウントで目標の保存、日報の登録・取得、通知配信を確認します。AccessDenied が出た場合はロール、テーブル名、リージョンを照合します。
4. 旧キーの他の利用先がないことを確認し、IAM で無効化してから削除します。Amplify の環境変数、ビルド設定、シークレットから DDB_ACCESS_KEY_ID と DDB_SECRET_ACCESS_KEY を除去します。AWS 標準の環境変数に固定キーを移さないでください。

ローカルでは SSO でログインした開発用 AWS_PROFILE を使います。SDK は環境変数も参照するため、接続先を確認してから実行してください。ロールを作り直す場合は権限スタックの関連付けも更新し、撤去時はロールより先に権限スタックを削除します。

### AI 生成 API の利用制限

`/api/plan` と `/api/feedback` はそれぞれ、認証ユーザーごとに直近60秒で10回まで受け付けます。入力検証の前に数えるため、入力エラーも含みます。超過時は HTTP 429 と `Retry-After`（秒）を返し、生成処理を呼びません。

履歴はプロセス内で各 API 最大1万人分を保持します。満杯の間は新規利用者にも 429 を返します。再起動で履歴は消え、別インスタンスとは共有されません。複数インスタンスで費用を管理する場合は共有ストアでの制限を追加してください。

## 次のプロジェクトに持ち出すもの

- [インフラ定義](infra/qualog/README.md) には取得時の構成記録と新規環境向け CloudFormation があります。既存データ、配布物、本体の全機能は復元されません。
- [Next.js と Cognito のサンプル](examples/cognito/README.md) は本体から独立しています。メール認証と保護 API の確認だけならここから始められます。
