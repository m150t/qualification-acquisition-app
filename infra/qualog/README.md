# QUALog の構成と AWS リソース

[アプリの処理経路](#アプリの処理経路)はリポジトリのコード、[利用リソース](#利用リソース)は運用時の記録と取得した設定に基づく。末尾に[取得した8ファイルの内訳](#取得時のリソース一覧)を残した。現在の AWS アカウントの状態は未確認。

## アプリの処理経路

### 利用者が画面を開いたとき

ブラウザからのアクセスで画面を表示する。ログイン後は操作に応じて API を呼ぶ。計画作成や日報の保存に定時処理は関与しない。

```mermaid
flowchart LR
  subgraph Hosting[Amplify Hosting / Next.js]
    H[画面]
    N[Next.js API]
  end
  U[ブラウザ] -->|画面を取得| H
  U <-->|ログイン・トークン取得| C[Cognito]
  U -->|アクセストークン| N
  N -->|署名検証用の公開鍵を取得| C
  N -->|資格を検索| M[(Certifications)]
  N -->|独自資格| X[(CustomCertifications)]
  N -->|計画・通知購読| G[(StudyGoals)]
  N -->|日報・コメント| R[(StudyReports)]
  N -->|計画案・コメント生成| O[OpenAI API]
```

画面と API は同じ Next.js アプリに含まれる。[API 側でトークンを検証](../../apps/web/src/lib/authServer.ts)し、本人の ID を使って学習記録にアクセスする。OpenAI API を呼ぶのは生成を依頼したときだけ。

### リマインダーを配信するとき

[通知関数の定義](../../amplify/functions/send-study-reminders/resource.ts)にある時刻起動はこの経路だけに使う。以下はデプロイした場合の動作で、過去の配信実績は示していない。

```mermaid
flowchart LR
  S[毎日20時 日本時間] --> L[通知 Lambda]
  L -->|予定と購読先を走査| G[(StudyGoals)]
  L -->|対象日の実績を照会| R[(StudyReports)]
  L -->|対象者のみ| P[Web Push サービス]
  P --> B[購読したブラウザ]
```

[配信処理](../../amplify/functions/send-study-reminders/handler.ts)は目標をページごとに Scan し、日報を利用者 ID と「日付＋#」で始まるキーで Query する。日報のキーを変えるときは通知側も合わせる。利用者が増えると走査量も増えるため、関数の制限時間（60秒）に対して処理時間を確認する。

## 利用リソース

|用途|対象|確認できた範囲|
|---|---|---|
|Web 公開|Amplify Hosting のアプリ、ブランチ、ドメイン関連付け|取得時は apps/web をビルド。Route 53 でのドメイン自動更新停止は[終了時の記録](../../docs/lessons.md#終了時の判断と対応状況)を参照|
|本人確認|Cognito|QUALog 専用。取得した sandbox のプールと Hosting が使ったプールの同一性は未確認|
|学習データ|DynamoDB の StudyGoals、StudyReports|Hosting の設定に両テーブルの指定あり。Web と通知関数の双方が参照|
|資格データ|DynamoDB の Certifications、CustomCertifications|Web が参照。Hosting の取得設定にはこの2件の名前指定なし|
|Todo|DynamoDB の5つ目のテーブル|5件とも利用実績あり。取得した sandbox に AppSync と Todo の定義あり。現行 Web の学習経路とは分けて扱う|
|通知|Lambda、定時スケジュール|[現行の Gen 2 定義](../../amplify/backend.ts)に認証と通知を登録。取得した sandbox の auth・data 構成とは異なる|
|環境構築|CDKToolkit|Amplify 作成時に導入。他のスタックでも共有できるため撤去時は依存先を確認|

取得した sandbox にはテーブル管理用の Lambda と Step Functions も含まれる。アカウント内で検出した AppConfig、App Runner、Athena、Cassandra 等は、取得記録だけでは QUALog が利用したと判断できない。

### 取得時のビルド設定

Hosting のビルドは apps/web で npm ci → npm run build、成果物は .next。設定名は AMPLIFY_DIFF_DEPLOY、AMPLIFY_MONOREPO_APP_ROOT、DDB_REGION、DDB_GOALS_TABLE、DDB_REPORTS_TABLE、OPENAI_API_KEY。元のキーは失効済み。再利用時は秘密値をビルド成果物に含めず、サーバー側で管理する。

## 再利用するテンプレートの選び方

|目的|ファイル|別途必要なもの|
|---|---|---|
|空のテーブルを作る|[tables.yaml](tables.yaml)|Web と通知関数への接続設定|
|テーブルへの権限を付ける|[dynamodb-access.yaml](dynamodb-access.yaml)|既存の実行ロール2つとテーブル名|
|別アプリの認証と定時実行を試す|[starter.yaml](starter.yaml)|アプリの処理、データ保存、通知配信|

いずれも新規環境向け。元のサービス全体を復元するテンプレートではない。元のエクスポート、利用者データ、秘密値は含めない。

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

[通知関数の定義](../../amplify/functions/send-study-reminders/resource.ts) は Amplify シークレットとして VAPID_PUBLIC_KEY、VAPID_PRIVATE_KEY を参照します。VAPID には P-256 の鍵ペアを使い、公開鍵と32バイトの秘密鍵を URL セーフな Base64 で設定します。再利用時は VAPID_SUBJECT の連絡先と DDB_REGION の固定値を変更してください。

**Web の設定は通知関数に引き継がれません。** 現在の関数定義にはテーブル名の指定がなく、既定では StudyGoals と StudyReports を参照します。tables.yaml を使う場合は、関数の environment にも DDB_GOALS_TABLE と DDB_REPORTS_TABLE を追加し、Web と同じ物理名を渡してください。IAM ポリシーの対象も合わせます。

### DynamoDB の実行ロールへの移行

**稼働中の環境では自動デプロイ前に権限を設定してください。** 終了済みの環境を記録のために再作成する必要はありません。

1. Amplify Hosting の対象ブランチに SSR コンピューティングロールを設定し、通知 Lambda の実行ロールも確認します。ビルド用サービスロールとは区別します。
2. テーブルと同じアカウント・リージョンで [権限テンプレート](dynamodb-access.yaml) を CAPABILITY_IAM 付きで適用します。WebRole と ReminderRole には別々の既存ロール名（ARN は不可）を指定し、4テーブルの名前を実環境に合わせます。Web には4テーブルの操作、通知には目標の Scan・UpdateItem と日報の Query を許可します。既存の広い権限は別途確認してください。
3. Web と通知関数をデプロイし、検証用アカウントで目標の保存、日報の登録・取得、通知配信を確認します。AccessDenied が出た場合はロール、テーブル名、リージョンを照合します。
4. 旧キーの他の利用先がないことを確認し、IAM で無効化してから削除します。Amplify の環境変数、ビルド設定、シークレットから DDB_ACCESS_KEY_ID と DDB_SECRET_ACCESS_KEY を除去します。AWS 標準の環境変数に固定キーを移さないでください。

ローカルでは SSO でログインした開発用 AWS_PROFILE を使います。SDK は環境変数も参照するため、接続先を確認してから実行してください。ロールを作り直す場合は権限スタックの関連付けも更新し、撤去時はロールより先に権限スタックを削除します。

## starter.yaml で認証と定時実行を試す

新しい AWS 環境用の独立した CloudFormation スタック。既存の Amplify Gen 2 と並行して同じ認証基盤を管理しない。ユーザー、データ、Web Push の購読情報は移行しない。

1. `cfn-lint infra/qualog/*.yaml` で検証し、CloudFormation で新規スタックの変更セットを確認する。IAM ロール作成には CAPABILITY_IAM が必要。初期値では Cognito、Lambda、14日保存のログ、IAM ロール、無効な Scheduler が作成対象になる。作成・利用には料金が発生し得る。
2. 出力 UserPoolId と UserPoolClientId を[独立した認証サンプル](../../examples/cognito/README.md)に設定し、登録から API 呼び出しまで試す。
3. WorkerName の Lambda を空のイベントで試し、ログに daily と ok が出ることを確認する。ScheduleState を ENABLED にすると毎日20時（東京）に実行する。通知処理、DynamoDB アクセス権、外部 API キーは含まない。業務処理を追加する際は再実行時の重複を防ぎ、必要なテーブルだけに実行ロールの権限を付与する。
4. Hosting は任意。新しい Next.js リポジトリに Amplify GitHub App のアクセスを許可し、同一リージョンの Secrets Manager に接続用トークンをプレーンテキストの単一値として保存する。デプロイロールに対象の GetSecretValue 権限を付ける。Repository に GitHub HTTPS URL、GitHubTokenSecretName にシークレット名、BranchName に対象ブランチを指定する。トークンの値は入力しない。公開設定2件は自動で渡る。自動ビルドは無効のため Amplify で手動ビルドする。
5. Hosting はルートに package-lock.json があり npm run build で .next を出力する構成を想定する。旧 apps/web 構成ではビルド設定を調整する。テーブルは必要に応じて別途 tables.yaml で作成する。

削除時はユーザープールが残る。クライアントは削除されるため、残したユーザープールを再利用する場合は新しいクライアントを設定する。外部で作成したシークレットも別途管理する。

## 取得時のリソース一覧

8つのテンプレートを種類別に集計。件数は定義数で、実在数ではない。inventory の20件のうち CDKToolkit スタックへの参照1件は除外し、内訳は bootstrap に掲載した。入れ子のスタックとその中のリソースも別々に載るため、各表の合計は削除対象数にならない。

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
