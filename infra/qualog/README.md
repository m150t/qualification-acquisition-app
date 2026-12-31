# QUALog の AWS 構成と再利用手順

[取得時のリソース一覧](inventory.md) は CloudFormation の記録。[tables.yaml](tables.yaml) は新しい環境でテーブルを作成するための独立したスタック。アプリのデプロイには接続していない。

## アプリの処理経路

以下はリポジトリの実装と取得時の設定から読み取れる関係。AWS 上の現在の稼働状況は未確認。

```mermaid
flowchart LR
  U[ブラウザ] -->|メール認証| C[Cognito]
  U -->|Bearer| N[Amplify Hosting / Next.js API]
  N -->|公開鍵で署名検証| C
  N --> G[(StudyGoals)]
  N --> R[(StudyReports)]
  S[毎日 20 時 JST] --> L[通知 Lambda]
  L -->|計画と購読先| G
  L -->|実績の確認| R
  L -->|Web Push| P[Push サービス]
  P --> U
```

### 設計から学べること

- **アクセスパターン**　目標と購読先は userId でまとめて取得できる。日報は userId と日付で始まるソートキーを組み合わせ、対象者の指定日の記録を Query できる。[配信コード](../../amplify/functions/send-study-reminders/handler.ts) は日付の後に # を付けて検索する。日付だけを保存する設計に変える場合は読み取り側も合わせる。
- **通知のコスト**　毎日の定時起動で常駐プロセスを省ける。一方で目標の Scan は登録件数に応じて読み取り量が増える。通知数と Lambda の所要時間を計測し、60 秒のタイムアウトに近づいたら対象者の索引とキューによる分割を検討する。
- **秘密情報**　ビルド設定で秘密値をファイルへ書き出すとエクスポートや成果物にも注意が必要になる。再利用時はサーバーでのみ取得し、Lambda のテーブルアクセスは対象を限定した実行ロールに移す。現行設定の鍵は権限移行と動作確認を済ませてから外す。
- **終了時の確認**　通知停止、独自ドメインの解除、バックエンドの所有関係、保持したテーブルとログの残存を確認する。ドメインの自動更新停止後もホストゾーンは別に管理する。CDKToolkit は他のスタックの利用状況を照合する。

## 取得したサンドボックスと Hosting

```mermaid
flowchart TD
  H[Amplify Hosting / apps/web] --> W[Next.js]
  W -->|DDB_GOALS_TABLE| G[StudyGoals]
  W -->|DDB_REPORTS_TABLE| R[StudyReports]
  subgraph Sandbox
    B[backend] --> A[auth / Cognito]
    B --> D[data / AppSync]
    D --> M[table-manager / Lambda + Step Functions]
    D --> T[todo / DynamoDB + resolvers]
  end
```

Hosting の環境変数から確認できた参照は上図の2件。5テーブルとも利用実績がある。Hosting と取得した sandbox が同じ認証環境を使うかは未確認。

- [現行の Gen 2 定義](../../amplify/backend.ts) は [メール認証](../../amplify/auth/resource.ts) と [毎日20時の通知](../../amplify/functions/send-study-reminders/resource.ts) を登録している。取得した sandbox の Data 定義と異なる。AWS 削除前に通知関数とスケジュールの実在も確認する。
- Hosting のビルドは apps/web で npm ci → npm run build、成果物は .next。設定名は AMPLIFY_DIFF_DEPLOY、AMPLIFY_MONOREPO_APP_ROOT、DDB_REGION、DDB_GOALS_TABLE、DDB_REPORTS_TABLE、OPENAI_API_KEY。元のキーは失効済み。再利用時は秘密値をビルド成果物に含めず、サーバー側で管理する。
- CDKToolkit は Amplify 作成時に導入した共有可能な基盤。AppConfig 等の既定設定とともにアプリの再作成対象から除外した。S3 上のコードや生成テンプレート、元のエクスポート、利用者データも含まない。

## 新規環境でのデータ設計

|出力|パーティションキー|ソートキー|用途|
|---|---|---|---|
|StudyGoalsName|userId|—|ユーザーごとの目標|
|StudyReportsName|userId|date|日別レポート|
|CertificationsName|code|—|資格マスター|
|CustomCertificationsName|id|—|独自資格|
|TodoName|id|—|任意。変更前後のイメージをストリームに送る|

全キーは文字列、課金はオンデマンド。既存テーブルと衝突しないよう物理名は自動生成する。取得時の Delete を Retain に変更したため、スタック削除や置換後も旧テーブルが残り、料金が発生し得る。

1. リポジトリ直下で `cfn-lint infra/qualog/tables.yaml` を実行する。
2. 新規スタックの変更セットで追加4件を確認する。Amplify 管理の Todo を使わず単独で5件目を作る場合だけ CreateStandaloneTodo=true を指定する。AppSync やリゾルバーは作成されない。
3. 作成後は StudyGoalsName → DDB_GOALS_TABLE、StudyReportsName → DDB_REPORTS_TABLE と設定し、DDB_REGION を合わせる。残りのテーブル名を直接指定する箇所と IAM 権限も接続前に確認する。

この手順は新規環境向け。稼働中のスタックへの上書きや既存データの復元には使用しない。

## 次のアプリで使う [starter.yaml](starter.yaml)

新しい AWS 環境用の独立した CloudFormation スタック。既存の Amplify Gen 2 と並行して同じ認証基盤を管理しない。ユーザー、データ、Web Push の購読情報は移行しない。

1. `cfn-lint infra/qualog/*.yaml` で検証し、CloudFormation で新規スタックの変更セットを確認する。IAM ロール作成には CAPABILITY_IAM が必要。初期値では Cognito、Lambda、14日保存のログ、IAM ロール、無効な Scheduler が作成対象になる。作成・利用には料金が発生し得る。
2. メールアドレスで登録し、メール確認後に SRP でログインする。ブラウザ用クライアントはシークレット不要。出力 UserPoolId と UserPoolClientId を下記の公開設定に使う。Amplify JS v6 の初期化例を示す。

```ts
import { Amplify } from "aws-amplify";

const userPoolId = process.env.NEXT_PUBLIC_USER_POOL_ID;
const userPoolClientId = process.env.NEXT_PUBLIC_USER_POOL_CLIENT_ID;
if (!userPoolId || !userPoolClientId) throw new Error("Cognito の設定が必要です");
Amplify.configure({ Auth: { Cognito: { userPoolId, userPoolClientId } } });
```

3. WorkerName の Lambda を空のイベントで試し、ログに daily と ok が出ることを確認する。ScheduleState を ENABLED にすると毎日20時（東京）に実行する。通知処理、DynamoDB アクセス権、外部 API キーは含まない。業務処理を追加する際は再実行時の重複を防ぎ、必要なテーブルだけに実行ロールの権限を付与する。
4. Hosting は任意。新しい Next.js リポジトリに Amplify GitHub App のアクセスを許可し、同一リージョンの Secrets Manager に接続用トークンをプレーンテキストの単一値として保存する。デプロイロールに対象の GetSecretValue 権限を付ける。Repository に GitHub HTTPS URL、GitHubTokenSecretName にシークレット名、BranchName に対象ブランチを指定する。トークンの値は入力しない。公開設定2件は自動で渡る。自動ビルドは無効のため Amplify で手動ビルドする。
5. Hosting はルートに package-lock.json があり npm run build で .next を出力する構成を想定する。旧 apps/web 構成ではビルド設定を調整する。テーブルは必要に応じて別途 tables.yaml で作成する。

削除時はユーザープールが残る。クライアントは削除されるため、残したユーザープールを再利用する場合は新しいクライアントを設定する。外部で作成したシークレットも別途管理する。
