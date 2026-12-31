# 取得時のリソース一覧

8つのテンプレートを種類別に集計。件数は定義数で、実在数ではない。inventory 内の CDKToolkit は bootstrap と内容が一致したため一度だけ集計した。

## auth (7)

|種別|件数|
|---|---:|
|AWS::CDK::Metadata|1|
|AWS::Cognito::IdentityPool|1|
|AWS::Cognito::IdentityPoolRoleAttachment|1|
|AWS::Cognito::UserPool|1|
|AWS::Cognito::UserPoolClient|1|
|AWS::IAM::Role|2|

## backend (3)

|種別|件数|
|---|---:|
|AWS::CDK::Metadata|1|
|AWS::CloudFormation::Stack|2|

## bootstrap (14)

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

## data (27)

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

## inventory (19)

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

## table-manager (9)

|種別|件数|
|---|---:|
|AWS::CDK::Metadata|1|
|AWS::IAM::Policy|2|
|AWS::IAM::Role|3|
|AWS::Lambda::Function|2|
|AWS::StepFunctions::StateMachine|1|

## tables (5)

|種別|件数|
|---|---:|
|AWS::DynamoDB::Table|5|

## todo (38)

|種別|件数|
|---|---:|
|AWS::AppSync::DataSource|1|
|AWS::AppSync::FunctionConfiguration|26|
|AWS::AppSync::Resolver|8|
|AWS::CDK::Metadata|1|
|AWS::IAM::Role|1|
|Custom::AmplifyDynamoDBTable|1|
