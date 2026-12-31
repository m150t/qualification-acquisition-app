# QUALog の AWS 構成と再利用手順

[取得時のリソース一覧](inventory.md) は CloudFormation の記録。[tables.yaml](tables.yaml) は新しい環境でテーブルを作成するための独立したスタック。アプリのデプロイには接続していない。

## 構成の読み方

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
