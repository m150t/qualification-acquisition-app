# QUALog の AWS 構成と再利用手順

[取得時のリソース一覧](#取得時のリソース一覧) は CloudFormation の記録。[tables.yaml](tables.yaml) は新しい環境でテーブルを作成するための独立したスタック。アプリのデプロイには接続していない。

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

## テンプレートの検証

リポジトリ直下で実行します。CloudFormation は Python 3.12 の仮想環境で検証できます。

```sh
python -m pip install cfn-lint==1.64.0
cfn-lint infra/qualog/*.yaml
```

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
3. 作成後は StudyGoalsName → DDB_GOALS_TABLE、StudyReportsName → DDB_REPORTS_TABLE と設定し、DDB_REGION を合わせる。残りの変数名と IAM 権限は[アプリの接続設定](#アプリの接続設定)を参照する。

この手順は新規環境向け。稼働中のスタックへの上書きや既存データの復元には使用しない。

## アプリの接続設定

リポジトリ直下から作業します。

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

[通知関数の定義](../../amplify/functions/send-study-reminders/resource.ts) は Amplify シークレットとして VAPID_PUBLIC_KEY、VAPID_PRIVATE_KEY を参照します。VAPID には P-256 の鍵ペアを使い、公開鍵と32バイトの秘密鍵を URL セーフな Base64 で設定します。再利用時は連絡先、リージョン、テーブル名を確認してください。

### DynamoDB の実行ロールへの移行

**稼働中の環境では自動デプロイ前に権限を設定してください。** 終了済みの環境を記録のために再作成する必要はありません。

1. Amplify Hosting の対象ブランチに SSR コンピューティングロールを設定し、通知 Lambda の実行ロールも確認します。ビルド用サービスロールとは区別します。
2. テーブルと同じアカウント・リージョンで [権限テンプレート](dynamodb-access.yaml) を CAPABILITY_IAM 付きで適用します。WebRole と ReminderRole には別々の既存ロール名（ARN は不可）を指定し、4テーブルの名前を実環境に合わせます。Web には4テーブルの操作、通知には目標の Scan・UpdateItem と日報の Query を許可します。既存の広い権限は別途確認してください。
3. Web と通知関数をデプロイし、検証用アカウントで目標の保存、日報の登録・取得、通知配信を確認します。AccessDenied が出た場合はロール、テーブル名、リージョンを照合します。
4. 旧キーの他の利用先がないことを確認し、IAM で無効化してから削除します。Amplify の環境変数、ビルド設定、シークレットから DDB_ACCESS_KEY_ID と DDB_SECRET_ACCESS_KEY を除去します。AWS 標準の環境変数に固定キーを移さないでください。

ローカルでは SSO でログインした開発用 AWS_PROFILE を使います。SDK は環境変数も参照するため、接続先を確認してから実行してください。ロールを作り直す場合は権限スタックの関連付けも更新し、撤去時はロールより先に権限スタックを削除します。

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

## 取得時のリソース一覧

8つのテンプレートを種類別に集計。件数は定義数で、実在数ではない。inventory 内の CDKToolkit は bootstrap と内容が一致したため一度だけ集計した。

<details>
<summary>テンプレート別の内訳を表示</summary>

### auth (7)

|種別|件数|
|---|---:|
|AWS::CDK::Metadata|1|
|AWS::Cognito::IdentityPool|1|
|AWS::Cognito::IdentityPoolRoleAttachment|1|
|AWS::Cognito::UserPool|1|
|AWS::Cognito::UserPoolClient|1|
|AWS::IAM::Role|2|

### backend (3)

|種別|件数|
|---|---:|
|AWS::CDK::Metadata|1|
|AWS::CloudFormation::Stack|2|

### bootstrap (14)

|種別|件数|
|---|---:|
|AWS::ECR::Repository|1|
|AWS::IAM::ManagedPolicy|1|
|AWS::IAM::Policy|2|
|AWS::IAM::Role|5|
|AWS::KMS::Alias|1|
|AWS::KMS::Key|1|
|AWS::S3::Bucket|1|
|AWS::S3::BucketPolicy|1|
|AWS::SSM::Parameter|1|

### data (27)

|種別|件数|
|---|---:|
|AWS::AppSync::DataSource|1|
|AWS::AppSync::GraphQLApi|1|
|AWS::AppSync::GraphQLSchema|1|
|AWS::CDK::Metadata|1|
|AWS::CloudFormation::Stack|2|
|AWS::IAM::ManagedPolicy|2|
|AWS::IAM::Policy|1|
|AWS::IAM::Role|2|
|AWS::Lambda::Function|2|
|AWS::Lambda::LayerVersion|2|
|AWS::S3::Bucket|2|
|AWS::S3::BucketPolicy|2|
|AWS::SSM::Parameter|4|
|Custom::CDKBucketDeployment|2|
|Custom::S3AutoDeleteObjects|2|

### inventory (19)

|種別|件数|
|---|---:|
|AWS::Amplify::App|1|
|AWS::Amplify::Branch|1|
|AWS::Amplify::Domain|1|
|AWS::AppConfig::DeploymentStrategy|4|
|AWS::AppConfig::Extension|6|
|AWS::AppRunner::AutoScalingConfiguration|1|
|AWS::AppRunner::ObservabilityConfiguration|1|
|AWS::Athena::WorkGroup|1|
|AWS::Cassandra::Keyspace|1|
|AWS::IAM::ManagedPolicy|1|
|AWS::IAM::Role|1|

### table-manager (9)

|種別|件数|
|---|---:|
|AWS::CDK::Metadata|1|
|AWS::IAM::Policy|2|
|AWS::IAM::Role|3|
|AWS::Lambda::Function|2|
|AWS::StepFunctions::StateMachine|1|

### tables (5)

|種別|件数|
|---|---:|
|AWS::DynamoDB::Table|5|

### todo (38)

|種別|件数|
|---|---:|
|AWS::AppSync::DataSource|1|
|AWS::AppSync::FunctionConfiguration|26|
|AWS::AppSync::Resolver|8|
|AWS::CDK::Metadata|1|
|AWS::IAM::Role|1|
|Custom::AmplifyDynamoDBTable|1|

</details>
