# QUALog｜資格学習の計画と記録

[![QUALog CI](https://github.com/m150t/qualification-acquisition-app/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/m150t/qualification-acquisition-app/actions/workflows/ci.yml)

資格試験の勉強で、予定どおりに進まなかった翌日に何から再開するか。QUALog は、この判断を助けるために作った個人開発の Web アプリです。試験日から日別の計画を作り、勉強できなかった日は「今日は休む」から未完了のタスクを翌日に移せます。

このリポジトリには、サービス終了にあたって整理した実装・AWS 構成・テスト・設計判断を残しています。終了時の改修も含むため、運用当時の構成と現在のコードには違いがあります。

**Next.js App Router · TypeScript · Tailwind CSS · Amplify Gen 2 · Cognito · DynamoDB · OpenAI API**

[構成図と AWS 運用記録](infra/qualog/README.md)　·　[開発からサービス終了までの振り返り](docs/lessons.md)　·　[認証サンプル](examples/cognito/README.md)　·　[開発規約](AGENTS.md)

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

## 実装を読む

|設計上の問い|実装と判断|
|---|---|
|誰のデータを更新するか|[認証処理](apps/web/src/lib/authServer.ts) で Cognito アクセストークンの署名・発行元・クライアント ID・有効期限を検証し、[目標 API](apps/web/src/app/api/goals/route.ts) で本人の ID を渡します。|
|「今日」をどう揃えるか|[日付処理](apps/web/src/lib/studyDate.ts) が日本時間で学習日を決めます。日付の加減算は端末の夏時間に依存しません。|
|学習記録をどう残すか|[日報の保存](apps/web/src/features/reports/server/repo.ts) は利用者 ID と「学習日＋保存時刻」で同じ日の複数記録を区別します。学習時間はその日の合計を入力します。朝に1時間、夜に合計2時間と保存した場合、日別の実績は2時間です。|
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

画面を動かすには、[アプリの接続設定](infra/qualog/README.md#アプリの接続設定)を確認してください。認証だけを試す場合は独立した [Cognito サンプル](examples/cognito/README.md) を使えます。

### AI 生成 API の利用制限

`/api/plan` と `/api/feedback` はそれぞれ、認証ユーザーごとに直近60秒で10回まで受け付けます。入力検証の前に数えるため、入力エラーも含みます。超過時は HTTP 429 と `Retry-After`（秒）を返し、生成処理を呼びません。

履歴はプロセス内で各 API 最大1万人分を保持します。満杯の間は新規利用者にも 429 を返します。再起動で履歴は消え、別インスタンスとは共有されません。複数インスタンスで費用を管理する場合は共有ストアでの制限を追加してください。
