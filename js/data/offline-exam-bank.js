/**
 * Offline Production-Format Exam Bank — APIキー不要の本番形式模擬試験用問題プール (issue #124)
 *
 * このモジュールは、AIプロバイダーやAPIキーを一切必要とせず、クライアントサイドのみで
 * 本番形式（65問・時間制限あり）の模擬試験を成立させるための、事前に作問した静的な
 * AWS選択問題プールを提供します。issue #124 のメンテナー確認（PR #130 コメント）で、
 * 「APIキー不要にすべき対象はデイリーチャレンジ（5問）ではなく、本番レベル（65問形式）」
 * であると明確化されたため、その本番形式を静的バンクで満たすのが本モジュールの目的です。
 *
 * 各問題は他の js/data/*.js（特に daily-challenge.js）と同じ jp/en フィールドサフィックス
 * 規約に従い、日本語(question/choices/explanation)と英語(questionEn/choicesEn/explanationEn)の
 * 両方を完全収録しています（en の欠落なし）。選択肢は 'A. ' 形式のラベル付き文字列
 * （js/quiz.js の normalizeQuizObject と同じ）です。
 *
 * すべての問題の解説には、AWS 公式ページ（https://docs.aws.amazon.com/ または https://aws.amazon.com/）への
 * 出典 URL を含めています（js/quiz.js buildMockQuizSystemPrompt の信頼性ルールに準拠）。
 * 実在しないサービスや URL は使用していません。
 *
 * 問題は試験レベル（Foundational / Associate / Professional / Specialty / Business）ごとに
 * 整理され、同一レベルの試験間で共有されます（レベル解決には js/quiz.js の getExamLevel を再利用）。
 * getOfflineExamQuestions(examId, count, { locale, seed }) が、レベルに応じたプールから
 * 決定的にシャッフルした問題を、指定 locale の正規化形状
 * { question, choices, correctIndex, explanation } で返します。count はプールサイズでクランプされます。
 *
 * 収録範囲について正直に記載します:
 * - Foundational（clf-c02, aif-c01）と主力 Associate（saa-c03 等）は 65 問のフル本番形式を組めます。
 * - その他の試験はレベル共有プールから「取得可能な最大数」を組みます（65 に満たない場合あり）。
 * - 完全な AI 生成模擬試験は引き続き API キーが必要です（本バンクは補完であり置き換えではありません）。
 * - プールは後から追加拡張できます。
 */

import { EXAM_MOCK_CONFIG, getExamLevel } from '../quiz.js';
import { localizedField, localizedValue } from '../localeContent.js';
import { localizeAwsDocsUrl } from '../localeRegistry.js';
import { shuffleChoices } from '../utils.js';

/** 解説末尾の出典ラベル（ロケール別。未定義のロケールは英語）。 */
const REFERENCE_LABEL = Object.freeze({
  ja: '出典', en: 'Reference', ko: '출처', 'zh-CN': '来源', 'zh-TW': '來源', fr: 'Référence',
  de: 'Quelle', es: 'Referencia', it: 'Riferimento', 'pt-BR': 'Referência', id: 'Referensi',
});

const D = 'https://docs.aws.amazon.com';

/**
 * Foundational レベル（CLF-C02 / AIF-C01 など）の問題プール。
 * クラウドの基礎概念、主要サービス、セキュリティ／請求／サポート、AI/ML 基礎を含む。
 */
export const FOUNDATIONAL_QUESTIONS = [
  {
    question: 'ある企業がオンプレミスのデータセンターからAWSへ移行を検討しています。初期の高額な設備投資(CapEx)を避けたい場合、クラウドが提供する最大の財務的メリットはどれですか？',
    choices: [
      'A. 使用量に関係なく毎月固定料金を支払う',
      'B. 前払いの設備投資(CapEx)を、使った分だけ支払う変動費(OpEx)に置き換えられる',
      'C. すべてのAWSサービスが無料で利用できる',
      'D. ハードウェアを購入して所有できる',
    ],
    correctIndex: 1,
    explanation: 'クラウドの主要な利点は、前払いの設備投資(CapEx)を、実際に使用した分だけ支払う変動費(OpEx)へ置き換えられることです。従量課金により無駄なキャパシティを削減できます。',
    reference: `${D}/whitepapers/latest/aws-overview/six-advantages-of-cloud-computing.html`,
    questionEn: 'A company is evaluating a migration from an on-premises data center to AWS and wants to avoid large upfront capital expenditure (CapEx). What is the biggest financial benefit the cloud provides?',
    choicesEn: [
      'A. Pay a fixed monthly fee regardless of usage',
      'B. Trade upfront capital expense (CapEx) for variable expense (OpEx), paying only for what you use',
      'C. All AWS services are free of charge',
      'D. You can purchase and own the hardware',
    ],
    explanationEn: 'A key benefit of the cloud is trading upfront capital expense (CapEx) for variable expense (OpEx), where you pay only for what you use. Pay-as-you-go pricing eliminates wasted capacity.',
  },
  {
    question: '責任共有モデルにおいて、Amazon EC2 を利用する顧客が責任を負うのはどれですか？',
    choices: [
      'A. 物理ホストのハイパーバイザーのパッチ適用',
      'B. データセンターの物理的セキュリティ',
      'C. ゲストOSのパッチ適用とセキュリティグループの設定',
      'D. ネットワーク機器の保守',
    ],
    correctIndex: 2,
    explanation: 'EC2 のような IaaS では、AWS が「クラウドのセキュリティ」（物理設備・ハイパーバイザー）を担い、顧客は「クラウド内のセキュリティ」（ゲストOSのパッチ、セキュリティグループ、アプリ、データ）を担います。',
    reference: `${D}/wellarchitected/latest/security-pillar/shared-responsibility.html`,
    questionEn: 'Under the shared responsibility model, which item is the responsibility of a customer using Amazon EC2?',
    choicesEn: [
      'A. Patching the hypervisor on the physical host',
      'B. Physical security of the data centers',
      'C. Patching the guest OS and configuring security groups',
      'D. Maintenance of the networking hardware',
    ],
    explanationEn: 'With IaaS such as EC2, AWS is responsible for "security of the cloud" (physical facilities, hypervisor), while the customer is responsible for "security in the cloud" (guest OS patching, security groups, applications, and data).',
  },
  {
    question: 'グローバルにユーザーを持つ静的Webサイトの配信遅延を下げたい。最も適切なAWSサービスはどれですか？',
    choices: [
      'A. Amazon CloudFront',
      'B. Amazon RDS',
      'C. AWS Lambda',
      'D. Amazon SQS',
    ],
    correctIndex: 0,
    explanation: 'Amazon CloudFront は世界中のエッジロケーションにコンテンツをキャッシュする CDN で、ユーザーに近い場所から低遅延で配信します。',
    reference: `${D}/AmazonCloudFront/latest/DeveloperGuide/Introduction.html`,
    questionEn: 'You want to reduce content delivery latency for a static website with users worldwide. Which AWS service is most appropriate?',
    choicesEn: [
      'A. Amazon CloudFront',
      'B. Amazon RDS',
      'C. AWS Lambda',
      'D. Amazon SQS',
    ],
    explanationEn: 'Amazon CloudFront is a CDN that caches content at edge locations worldwide, delivering it from a location close to the user with low latency.',
  },
  {
    question: '複数のAWSアカウントを一元管理し、一括請求(Consolidated Billing)を利用したい。どのサービスを使いますか？',
    choices: [
      'A. AWS IAM',
      'B. AWS Organizations',
      'C. Amazon Cognito',
      'D. AWS Config',
    ],
    correctIndex: 1,
    explanation: 'AWS Organizations は複数アカウントの一元管理、一括請求、サービスコントロールポリシー(SCP)によるガバナンスを提供します。',
    reference: `${D}/organizations/latest/userguide/orgs_introduction.html`,
    questionEn: 'You want to centrally manage multiple AWS accounts and use consolidated billing. Which service do you use?',
    choicesEn: [
      'A. AWS IAM',
      'B. AWS Organizations',
      'C. Amazon Cognito',
      'D. AWS Config',
    ],
    explanationEn: 'AWS Organizations provides centralized management of multiple accounts, consolidated billing, and governance through service control policies (SCPs).',
  },
  {
    question: 'AWS Well-Architected Framework の柱に含まれないものはどれですか？',
    choices: [
      'A. セキュリティ',
      'B. パフォーマンス効率',
      'C. ブランド認知度',
      'D. 持続可能性',
    ],
    correctIndex: 2,
    explanation: 'Well-Architected Framework の6つの柱は、運用上の優秀性、セキュリティ、信頼性、パフォーマンス効率、コスト最適化、持続可能性です。「ブランド認知度」は含まれません。',
    reference: `${D}/wellarchitected/latest/framework/the-pillars-of-the-framework.html`,
    questionEn: 'Which of the following is NOT a pillar of the AWS Well-Architected Framework?',
    choicesEn: [
      'A. Security',
      'B. Performance Efficiency',
      'C. Brand awareness',
      'D. Sustainability',
    ],
    explanationEn: 'The six pillars of the Well-Architected Framework are Operational Excellence, Security, Reliability, Performance Efficiency, Cost Optimization, and Sustainability. "Brand awareness" is not one of them.',
  },
  {
    question: 'アクセス頻度が予測不能で、パターンが変化するデータをS3に保存する。取り出しコストを気にせず自動でコスト最適化したい場合、最適なストレージクラスはどれですか？',
    choices: [
      'A. S3 Standard',
      'B. S3 Glacier Deep Archive',
      'C. S3 Intelligent-Tiering',
      'D. S3 One Zone-IA',
    ],
    correctIndex: 2,
    explanation: 'S3 Intelligent-Tiering は、アクセスパターンをモニタリングして自動的に最適な階層へデータを移動し、取り出し手数料なしでコストを最適化します。アクセスパターンが不明・変化する場合に適しています。',
    reference: `${D}/AmazonS3/latest/userguide/intelligent-tiering.html`,
    questionEn: 'You store data in S3 with unpredictable, changing access patterns and want automatic cost optimization without worrying about retrieval fees. Which storage class is best?',
    choicesEn: [
      'A. S3 Standard',
      'B. S3 Glacier Deep Archive',
      'C. S3 Intelligent-Tiering',
      'D. S3 One Zone-IA',
    ],
    explanationEn: 'S3 Intelligent-Tiering monitors access patterns and automatically moves data to the most cost-effective tier with no retrieval fees, making it ideal when access patterns are unknown or changing.',
  },
  {
    question: 'AWSの請求データを可視化・分析し、コストの傾向を把握したい。どのツールを使いますか？',
    choices: [
      'A. AWS Cost Explorer',
      'B. Amazon Inspector',
      'C. AWS CloudTrail',
      'D. Amazon Macie',
    ],
    correctIndex: 0,
    explanation: 'AWS Cost Explorer は、コストと使用状況を時系列で可視化・分析し、傾向の把握やフィルタリングを行える無料ツールです。',
    reference: `${D}/cost-management/latest/userguide/ce-what-is.html`,
    questionEn: 'You want to visualize and analyze AWS billing data and understand cost trends. Which tool do you use?',
    choicesEn: [
      'A. AWS Cost Explorer',
      'B. Amazon Inspector',
      'C. AWS CloudTrail',
      'D. Amazon Macie',
    ],
    explanationEn: 'AWS Cost Explorer is a free tool that lets you visualize and analyze cost and usage over time, understand trends, and apply filters.',
  },
  {
    question: 'ルートユーザーのセキュリティを強化するためのベストプラクティスはどれですか？',
    choices: [
      'A. 日常作業をすべてルートユーザーで行う',
      'B. ルートユーザーにMFAを有効化し、日常作業にはIAM Identity CenterやIAMロールによる一時的な認証情報を使う',
      'C. ルートユーザーのアクセスキーをチームで共有する',
      'D. ルートユーザーのパスワードを無効化する',
    ],
    correctIndex: 1,
    explanation: 'ルートユーザーは強力な権限を持つため、MFAを有効化し、普段は使いません。人間のユーザーの日常作業には、IAM Identity Center などのフェデレーションとIAMロールによる一時的な認証情報を、最小権限で使うのがベストプラクティスです。',
    reference: `${D}/IAM/latest/UserGuide/best-practices.html`,
    questionEn: 'Which is a best practice for securing the root user?',
    choicesEn: [
      'A. Perform all daily work as the root user',
      'B. Enable MFA on the root user and use temporary credentials (IAM Identity Center or IAM roles) for daily work',
      'C. Share the root user access keys with the team',
      'D. Disable the root user password',
    ],
    explanationEn: 'Because the root user has powerful permissions, enable MFA and avoid using it day to day. For human users, the best practice is least-privilege temporary credentials through federation, such as IAM Identity Center, and IAM roles.',
  },
  {
    question: '24時間365日の電話・チャットサポートと、ビジネスクリティカルなシステムの停止時に30分以内の応答が必要です。最も低コストで要件を満たすAWSサポートプランはどれですか？',
    choices: [
      'A. ベーシックサポート',
      'B. AWS Unified Operations',
      'C. AWS Business Support+',
      'D. AWS Enterprise Support',
    ],
    correctIndex: 2,
    explanation: 'Business Support+ は、24時間365日の電話・Web・チャット・メールサポートと、ビジネスクリティカルなシステムの停止時に30分以内の応答を提供する、最も低コストの有料プランです。ベーシックでは技術サポートケースを起票できません。従来のデベロッパーサポートとビジネスサポートは2027年1月1日に終了します（AWS GovCloud (US) を除く）。',
    reference: `${D}/awssupport/latest/user/aws-support-plans.html`,
    questionEn: 'A company needs 24/7 phone and chat support and a response within 30 minutes when a business-critical system is down. Which AWS Support plan meets this at the lowest cost?',
    choicesEn: [
      'A. Basic Support',
      'B. AWS Unified Operations',
      'C. AWS Business Support+',
      'D. AWS Enterprise Support',
    ],
    explanationEn: 'Business Support+ is the lowest-cost paid plan: it provides 24/7 phone, web, chat, and email support and a response within 30 minutes when a business-critical system is down. Basic Support cannot open technical support cases. The former Developer Support and Business Support plans are discontinued on January 1, 2027 (except in AWS GovCloud (US)).',
  },
  {
    question: 'DDoS攻撃から自動的に保護する、すべてのAWSお客様に追加費用なしで提供される標準サービスはどれですか？',
    choices: [
      'A. AWS Shield Standard',
      'B. AWS WAF',
      'C. Amazon GuardDuty',
      'D. AWS Firewall Manager',
    ],
    correctIndex: 0,
    explanation: 'AWS Shield Standard は、すべてのAWSお客様に追加費用なしで自動的に適用され、一般的なネットワーク層・トランスポート層のDDoS攻撃から保護します。',
    reference: `${D}/waf/latest/developerguide/ddos-overview.html`,
    questionEn: 'Which standard service, provided to all AWS customers at no additional cost, automatically protects against DDoS attacks?',
    choicesEn: [
      'A. AWS Shield Standard',
      'B. AWS WAF',
      'C. Amazon GuardDuty',
      'D. AWS Firewall Manager',
    ],
    explanationEn: 'AWS Shield Standard is automatically applied to all AWS customers at no extra cost and protects against common network and transport layer DDoS attacks.',
  },
  {
    question: 'サーバーのプロビジョニングや管理をせずに、イベント駆動でコードを実行したい。最適なコンピューティングサービスはどれですか？',
    choices: [
      'A. Amazon EC2',
      'B. AWS Lambda',
      'C. AWS Batch',
      'D. Amazon Lightsail',
    ],
    correctIndex: 1,
    explanation: 'AWS Lambda はサーバーレスのコンピューティングサービスで、イベントに応じてコードを実行し、実行時間分のみ課金されます。サーバーの管理は不要です。',
    reference: `${D}/lambda/latest/dg/welcome.html`,
    questionEn: 'You want to run code in response to events without provisioning or managing servers. Which compute service is best?',
    choicesEn: [
      'A. Amazon EC2',
      'B. AWS Lambda',
      'C. AWS Batch',
      'D. Amazon Lightsail',
    ],
    explanationEn: 'AWS Lambda is a serverless compute service that runs code in response to events and charges only for the compute time used, with no servers to manage.',
  },
  {
    question: 'リレーショナルデータベースをマネージドで運用し、パッチ適用やバックアップをAWSに任せたい。どのサービスを使いますか？',
    choices: [
      'A. Amazon DynamoDB',
      'B. Amazon RDS',
      'C. Amazon Redshift',
      'D. Amazon ElastiCache',
    ],
    correctIndex: 1,
    explanation: 'Amazon RDS はマネージド型のリレーショナルデータベースで、パッチ適用・バックアップ・復旧などの運用をAWSが代行します。DynamoDB は NoSQL、Redshift はデータウェアハウスです。',
    reference: `${D}/AmazonRDS/latest/UserGuide/Welcome.html`,
    questionEn: 'You want a managed relational database and want AWS to handle patching and backups. Which service do you use?',
    choicesEn: [
      'A. Amazon DynamoDB',
      'B. Amazon RDS',
      'C. Amazon Redshift',
      'D. Amazon ElastiCache',
    ],
    explanationEn: 'Amazon RDS is a managed relational database where AWS handles operations such as patching, backups, and recovery. DynamoDB is NoSQL and Redshift is a data warehouse.',
  },
  {
    question: 'アプリケーションへの受信トラフィックを複数のEC2インスタンスに自動的に分散したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Route 53',
      'B. Elastic Load Balancing',
      'C. AWS Direct Connect',
      'D. Amazon CloudFront',
    ],
    correctIndex: 1,
    explanation: 'Elastic Load Balancing (ELB) は受信トラフィックを複数のターゲット（EC2インスタンス等）へ自動分散し、可用性と耐障害性を高めます。',
    reference: `${D}/elasticloadbalancing/latest/userguide/what-is-load-balancing.html`,
    questionEn: 'You want to automatically distribute incoming application traffic across multiple EC2 instances. Which service do you use?',
    choicesEn: [
      'A. Amazon Route 53',
      'B. Elastic Load Balancing',
      'C. AWS Direct Connect',
      'D. Amazon CloudFront',
    ],
    explanationEn: 'Elastic Load Balancing (ELB) automatically distributes incoming traffic across multiple targets such as EC2 instances, improving availability and fault tolerance.',
  },
  {
    question: '需要の変化に応じてEC2インスタンスの数を自動的に増減させたい。どの機能を使いますか？',
    choices: [
      'A. Amazon EC2 Auto Scaling',
      'B. AWS CloudFormation',
      'C. Amazon EBS',
      'D. AWS Snowball',
    ],
    correctIndex: 0,
    explanation: 'Amazon EC2 Auto Scaling は、定義したポリシーに基づいてインスタンス数を自動的にスケールアウト／スケールインし、可用性を維持しつつコストを最適化します。',
    reference: `${D}/autoscaling/ec2/userguide/what-is-amazon-ec2-auto-scaling.html`,
    questionEn: 'You want to automatically increase and decrease the number of EC2 instances based on demand. Which feature do you use?',
    choicesEn: [
      'A. Amazon EC2 Auto Scaling',
      'B. AWS CloudFormation',
      'C. Amazon EBS',
      'D. AWS Snowball',
    ],
    explanationEn: 'Amazon EC2 Auto Scaling automatically scales the number of instances out and in based on defined policies, maintaining availability while optimizing cost.',
  },
  {
    question: 'AWS上に論理的に分離された仮想ネットワークを構築し、サブネットやルートテーブルを制御したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon VPC',
      'B. AWS Global Accelerator',
      'C. Amazon API Gateway',
      'D. AWS Transit Gateway',
    ],
    correctIndex: 0,
    explanation: 'Amazon VPC は、AWSクラウド内に論理的に分離された仮想ネットワークを定義し、サブネット、ルートテーブル、ゲートウェイなどを構成できるサービスです。',
    reference: `${D}/vpc/latest/userguide/what-is-amazon-vpc.html`,
    questionEn: 'You want to build a logically isolated virtual network on AWS and control subnets and route tables. Which service do you use?',
    choicesEn: [
      'A. Amazon VPC',
      'B. AWS Global Accelerator',
      'C. Amazon API Gateway',
      'D. AWS Transit Gateway',
    ],
    explanationEn: 'Amazon VPC lets you define a logically isolated virtual network within the AWS Cloud, configuring subnets, route tables, gateways, and more.',
  },
  {
    question: 'ドメイン名の登録とDNSルーティングをAWSで管理したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Route 53',
      'B. Amazon CloudFront',
      'C. AWS Direct Connect',
      'D. Amazon VPC',
    ],
    correctIndex: 0,
    explanation: 'Amazon Route 53 は、可用性・スケーラビリティに優れたDNSウェブサービスで、ドメイン登録、DNSルーティング、ヘルスチェックを提供します。',
    reference: `${D}/Route53/latest/DeveloperGuide/Welcome.html`,
    questionEn: 'You want to manage domain registration and DNS routing on AWS. Which service do you use?',
    choicesEn: [
      'A. Amazon Route 53',
      'B. Amazon CloudFront',
      'C. AWS Direct Connect',
      'D. Amazon VPC',
    ],
    explanationEn: 'Amazon Route 53 is a highly available and scalable DNS web service that provides domain registration, DNS routing, and health checks.',
  },
  {
    question: 'オンプレミスとAWS間に専用の物理接続を確立し、安定した帯域と一貫したネットワークパフォーマンスを得たい。どのサービスを使いますか？',
    choices: [
      'A. AWS Site-to-Site VPN',
      'B. AWS Direct Connect',
      'C. Amazon CloudFront',
      'D. AWS Global Accelerator',
    ],
    correctIndex: 1,
    explanation: 'AWS Direct Connect は、オンプレミスからAWSへの専用の物理ネットワーク接続を提供し、インターネット経由より一貫した帯域・低遅延を実現します。',
    reference: `${D}/directconnect/latest/UserGuide/Welcome.html`,
    questionEn: 'You want a dedicated physical connection between on-premises and AWS for stable bandwidth and consistent network performance. Which service do you use?',
    choicesEn: [
      'A. AWS Site-to-Site VPN',
      'B. AWS Direct Connect',
      'C. Amazon CloudFront',
      'D. AWS Global Accelerator',
    ],
    explanationEn: 'AWS Direct Connect provides a dedicated physical network connection from on-premises to AWS, delivering more consistent bandwidth and lower latency than the public internet.',
  },
  {
    question: 'アカウントのAPIコールを記録し、誰がいつどのリソースを操作したかを監査したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon CloudWatch',
      'B. AWS CloudTrail',
      'C. AWS Config',
      'D. Amazon Inspector',
    ],
    correctIndex: 1,
    explanation: 'AWS CloudTrail は、AWSアカウント内のAPIコールとアクティビティを記録し、ガバナンス・コンプライアンス・監査に利用できるイベント履歴を提供します。',
    reference: `${D}/awscloudtrail/latest/userguide/cloudtrail-user-guide.html`,
    questionEn: 'You want to log API calls in your account and audit who performed which resource actions and when. Which service do you use?',
    choicesEn: [
      'A. Amazon CloudWatch',
      'B. AWS CloudTrail',
      'C. AWS Config',
      'D. Amazon Inspector',
    ],
    explanationEn: 'AWS CloudTrail records API calls and activity in your AWS account, providing an event history for governance, compliance, and auditing.',
  },
  {
    question: 'AWSリソースの構成変更を継続的に記録し、望ましい構成へのコンプライアンスを評価したい。どのサービスを使いますか？',
    choices: [
      'A. AWS Config',
      'B. AWS CloudTrail',
      'C. Amazon CloudWatch Logs',
      'D. AWS Trusted Advisor',
    ],
    correctIndex: 0,
    explanation: 'AWS Config は、リソースの構成を継続的に記録・評価し、定義したルールに対するコンプライアンスを判定します。CloudTrail は「誰が何をしたか」を記録します。',
    reference: `${D}/config/latest/developerguide/WhatIsConfig.html`,
    questionEn: 'You want to continuously record configuration changes of AWS resources and evaluate compliance against desired configurations. Which service do you use?',
    choicesEn: [
      'A. AWS Config',
      'B. AWS CloudTrail',
      'C. Amazon CloudWatch Logs',
      'D. AWS Trusted Advisor',
    ],
    explanationEn: 'AWS Config continuously records and evaluates resource configurations and assesses compliance against defined rules. CloudTrail records "who did what."',
  },
  {
    question: 'コスト最適化・セキュリティ・耐障害性・パフォーマンス・サービス制限・運用上の優秀性のベストプラクティスを自動チェックする推奨事項ツールはどれですか？',
    choices: [
      'A. AWS Trusted Advisor',
      'B. Amazon Inspector',
      'C. AWS Config',
      'D. Amazon Detective',
    ],
    correctIndex: 0,
    explanation: 'AWS Trusted Advisor は、コスト最適化、セキュリティ、耐障害性、パフォーマンス、サービス制限（クォータ）、運用上の優秀性の6カテゴリでベストプラクティスに基づく推奨を提供します。',
    reference: `${D}/awssupport/latest/user/trusted-advisor.html`,
    questionEn: 'Which recommendations tool automatically checks best practices for cost optimization, security, fault tolerance, performance, service limits, and operational excellence?',
    choicesEn: [
      'A. AWS Trusted Advisor',
      'B. Amazon Inspector',
      'C. AWS Config',
      'D. Amazon Detective',
    ],
    explanationEn: 'AWS Trusted Advisor provides best-practice recommendations across six categories: cost optimization, security, fault tolerance, performance, service limits (quotas), and operational excellence.',
  },
  {
    question: 'メッセージを送受信し、マイクロサービス間を疎結合にするフルマネージドのメッセージキューサービスはどれですか？',
    choices: [
      'A. Amazon SNS',
      'B. Amazon SQS',
      'C. Amazon MQ',
      'D. AWS Step Functions',
    ],
    correctIndex: 1,
    explanation: 'Amazon SQS はフルマネージドのメッセージキューサービスで、コンポーネント間を疎結合にし、非同期処理やバッファリングを可能にします。SNS は Pub/Sub 通知です。',
    reference: `${D}/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html`,
    questionEn: 'Which fully managed message queue service lets you send and receive messages and decouple microservices?',
    choicesEn: [
      'A. Amazon SNS',
      'B. Amazon SQS',
      'C. Amazon MQ',
      'D. AWS Step Functions',
    ],
    explanationEn: 'Amazon SQS is a fully managed message queue service that decouples components and enables asynchronous processing and buffering. SNS is pub/sub notifications.',
  },
  {
    question: 'メールやSMS、他のAWSサービスへ通知をPub/Sub方式で配信したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon SQS',
      'B. Amazon SNS',
      'C. Amazon SES',
      'D. AWS AppSync',
    ],
    correctIndex: 1,
    explanation: 'Amazon SNS はフルマネージドの Pub/Sub メッセージングサービスで、トピックを介してメール、SMS、Lambda、SQS などの複数のサブスクライバーへ通知を配信します。',
    reference: `${D}/sns/latest/dg/welcome.html`,
    questionEn: 'You want to deliver notifications via pub/sub to email, SMS, and other AWS services. Which service do you use?',
    choicesEn: [
      'A. Amazon SQS',
      'B. Amazon SNS',
      'C. Amazon SES',
      'D. AWS AppSync',
    ],
    explanationEn: 'Amazon SNS is a fully managed pub/sub messaging service that delivers notifications through topics to multiple subscribers such as email, SMS, Lambda, and SQS.',
  },
  {
    question: 'オンプレミスのNFS/SMBファイルサーバーにあるテラバイト級のデータを、ネットワーク経由でAmazon S3へ高速に移行し、転送時の整合性の検証も自動化したい。どのサービスを使いますか？',
    choices: [
      'A. AWS DataSync',
      'B. Amazon Athena',
      'C. AWS Direct Connect',
      'D. AWS Backup',
    ],
    correctIndex: 0,
    explanation: 'AWS DataSync は、オンプレミスとAWSのストレージサービス間のデータ転送を高速化・自動化するオンライン転送サービスで、暗号化とデータ整合性の検証を備えます。Direct Connect は専用のネットワーク接続で、転送そのものを実行・管理するサービスではありません。物理デバイスを使う AWS Snowball Edge は、新規のお客様への提供を終了しています。',
    reference: `${D}/datasync/latest/userguide/what-is-datasync.html`,
    questionEn: 'You want to migrate terabytes of data from on-premises NFS/SMB file servers to Amazon S3 quickly over the network, with automated integrity verification. Which service do you use?',
    choicesEn: [
      'A. AWS DataSync',
      'B. Amazon Athena',
      'C. AWS Direct Connect',
      'D. AWS Backup',
    ],
    explanationEn: 'AWS DataSync is an online transfer service that accelerates and automates moving data between on-premises storage and AWS storage services, with encryption and data integrity verification. Direct Connect is a dedicated network connection, not a service that runs or manages transfers. AWS Snowball Edge, which uses physical devices, is no longer available to new customers.',
  },
  {
    question: 'インフラをコードとして定義し、繰り返し同じ構成をプロビジョニングしたい。どのAWSサービスを使いますか？',
    choices: [
      'A. AWS CloudFormation',
      'B. AWS CodeDeploy',
      'C. Amazon CloudWatch',
      'D. Amazon EC2 Image Builder',
    ],
    correctIndex: 0,
    explanation: 'AWS CloudFormation は、テンプレート（JSON/YAML）でインフラをコードとして記述し、スタックとして一貫してプロビジョニング・更新できるサービスです。',
    reference: `${D}/AWSCloudFormation/latest/UserGuide/Welcome.html`,
    questionEn: 'You want to define infrastructure as code and repeatedly provision the same configuration. Which AWS service do you use?',
    choicesEn: [
      'A. AWS CloudFormation',
      'B. AWS CodeDeploy',
      'C. Amazon CloudWatch',
      'D. Amazon EC2 Image Builder',
    ],
    explanationEn: 'AWS CloudFormation lets you describe infrastructure as code using templates (JSON/YAML) and provision and update it consistently as stacks.',
  },
  {
    question: 'EC2インスタンスにアタッチする永続的なブロックストレージボリュームを提供するサービスはどれですか？',
    choices: [
      'A. Amazon S3',
      'B. Amazon EFS',
      'C. Amazon EBS',
      'D. Amazon FSx',
    ],
    correctIndex: 2,
    explanation: 'Amazon EBS (Elastic Block Store) は、EC2インスタンスにアタッチできる永続的なブロックストレージを提供します。S3 はオブジェクト、EFS は共有ファイルストレージです。',
    reference: `${D}/ebs/latest/userguide/what-is-ebs.html`,
    questionEn: 'Which service provides persistent block storage volumes that attach to EC2 instances?',
    choicesEn: [
      'A. Amazon S3',
      'B. Amazon EFS',
      'C. Amazon EBS',
      'D. Amazon FSx',
    ],
    explanationEn: 'Amazon EBS (Elastic Block Store) provides persistent block storage that attaches to EC2 instances. S3 is object storage and EFS is shared file storage.',
  },
  {
    question: '中断されても問題ないバッチ処理で、コストを最大限に抑えたい。最適なEC2購入オプションはどれですか？',
    choices: [
      'A. オンデマンドインスタンス',
      'B. リザーブドインスタンス',
      'C. スポットインスタンス',
      'D. Dedicated Hosts',
    ],
    correctIndex: 2,
    explanation: 'スポットインスタンスは、AWSの余剰キャパシティをオンデマンドより最大90%割引で利用でき、中断耐性のあるバッチ処理などに最適です。',
    reference: `${D}/AWSEC2/latest/UserGuide/using-spot-instances.html`,
    questionEn: 'You have batch processing that tolerates interruption and want to minimize cost. Which EC2 purchasing option is best?',
    choicesEn: [
      'A. On-Demand Instances',
      'B. Reserved Instances',
      'C. Spot Instances',
      'D. Dedicated Hosts',
    ],
    explanationEn: 'Spot Instances let you use spare AWS capacity at up to 90% off On-Demand pricing, ideal for interruption-tolerant workloads such as batch processing.',
  },
  {
    question: '機密データがS3バケットに保存されていないかを機械学習で自動検出・分類したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Macie',
      'B. Amazon GuardDuty',
      'C. AWS Secrets Manager',
      'D. Amazon Inspector',
    ],
    correctIndex: 0,
    explanation: 'Amazon Macie は機械学習を使って S3 内の個人情報(PII)などの機密データを自動的に検出・分類し、データ保護に役立てるサービスです。',
    reference: `${D}/macie/latest/user/what-is-macie.html`,
    questionEn: 'You want to automatically discover and classify sensitive data in S3 buckets using machine learning. Which service do you use?',
    choicesEn: [
      'A. Amazon Macie',
      'B. Amazon GuardDuty',
      'C. AWS Secrets Manager',
      'D. Amazon Inspector',
    ],
    explanationEn: 'Amazon Macie uses machine learning to automatically discover and classify sensitive data such as PII in S3, helping with data protection.',
  },
  {
    question: '不正なアクティビティや異常な振る舞いを継続的に監視する、機械学習ベースの脅威検出サービスはどれですか？',
    choices: [
      'A. Amazon GuardDuty',
      'B. AWS WAF',
      'C. AWS Shield',
      'D. Amazon Cognito',
    ],
    correctIndex: 0,
    explanation: 'Amazon GuardDuty は、CloudTrail、VPCフローログ、DNSログなどを分析し、機械学習で悪意ある・異常なアクティビティを継続的に検出する脅威検出サービスです。',
    reference: `${D}/guardduty/latest/ug/what-is-guardduty.html`,
    questionEn: 'Which machine-learning-based threat detection service continuously monitors for malicious or anomalous activity?',
    choicesEn: [
      'A. Amazon GuardDuty',
      'B. AWS WAF',
      'C. AWS Shield',
      'D. Amazon Cognito',
    ],
    explanationEn: 'Amazon GuardDuty is a threat detection service that analyzes CloudTrail, VPC Flow Logs, and DNS logs and uses machine learning to continuously detect malicious or anomalous activity.',
  },
  {
    question: 'データベースの認証情報やAPIキーを安全に保管し、自動ローテーションしたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Systems Manager Parameter Store',
      'B. AWS Secrets Manager',
      'C. AWS KMS',
      'D. AWS Certificate Manager',
    ],
    correctIndex: 1,
    explanation: 'AWS Secrets Manager は、データベース認証情報やAPIキーなどのシークレットを暗号化して保管し、自動ローテーションを行えるサービスです。',
    reference: `${D}/secretsmanager/latest/userguide/intro.html`,
    questionEn: 'You want to securely store database credentials and API keys and rotate them automatically. Which service do you use?',
    choicesEn: [
      'A. AWS Systems Manager Parameter Store',
      'B. AWS Secrets Manager',
      'C. AWS KMS',
      'D. AWS Certificate Manager',
    ],
    explanationEn: 'AWS Secrets Manager stores secrets such as database credentials and API keys encrypted and can rotate them automatically.',
  },
  {
    question: '暗号鍵の作成・管理を一元化し、他のAWSサービスの暗号化に統合したい。どのサービスを使いますか？',
    choices: [
      'A. AWS KMS (Key Management Service)',
      'B. AWS IAM',
      'C. Amazon Macie',
      'D. AWS Shield',
    ],
    correctIndex: 0,
    explanation: 'AWS KMS は、暗号鍵の作成・管理を一元化し、S3、EBS、RDS など多くのAWSサービスと統合して保管データを暗号化できるマネージドサービスです。',
    reference: `${D}/kms/latest/developerguide/overview.html`,
    questionEn: 'You want to centralize creation and management of encryption keys and integrate them with encryption in other AWS services. Which service do you use?',
    choicesEn: [
      'A. AWS KMS (Key Management Service)',
      'B. AWS IAM',
      'C. Amazon Macie',
      'D. AWS Shield',
    ],
    explanationEn: 'AWS KMS is a managed service that centralizes creation and management of encryption keys and integrates with many services such as S3, EBS, and RDS to encrypt data at rest.',
  },
  {
    question: 'クラウド導入のコストとオンプレミスのコストを比較し、総所有コスト(TCO)を評価したい。AWSが提供するツールはどれですか？',
    choices: [
      'A. AWS Pricing Calculator',
      'B. Amazon QuickSight',
      'C. AWS Budgets',
      'D. AWS Cost and Usage Report',
    ],
    correctIndex: 0,
    explanation: 'AWS Pricing Calculator は、利用予定のサービスに基づいてコストを事前に見積もれる無料ツールで、TCO やコスト比較の検討に役立ちます。',
    reference: `${D}/pricing-calculator/latest/userguide/what-is-pricing-calculator.html`,
    questionEn: 'You want to compare cloud and on-premises costs and evaluate total cost of ownership (TCO). Which AWS tool do you use?',
    choicesEn: [
      'A. AWS Pricing Calculator',
      'B. Amazon QuickSight',
      'C. AWS Budgets',
      'D. AWS Cost and Usage Report',
    ],
    explanationEn: 'AWS Pricing Calculator is a free tool that estimates costs in advance based on the services you plan to use, helping with TCO and cost comparisons.',
  },
  {
    question: 'コストや使用量が設定したしきい値を超えたときにアラートを受け取りたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Budgets',
      'B. AWS Cost Explorer',
      'C. AWS Trusted Advisor',
      'D. Amazon CloudWatch Logs',
    ],
    correctIndex: 0,
    explanation: 'AWS Budgets を使うと、コスト・使用量・リザベーションのカスタム予算を設定し、しきい値を超えたときにアラート通知を受け取れます。',
    reference: `${D}/cost-management/latest/userguide/budgets-managing-costs.html`,
    questionEn: 'You want to receive alerts when cost or usage exceeds a threshold you set. Which service do you use?',
    choicesEn: [
      'A. AWS Budgets',
      'B. AWS Cost Explorer',
      'C. AWS Trusted Advisor',
      'D. Amazon CloudWatch Logs',
    ],
    explanationEn: 'AWS Budgets lets you set custom budgets for cost, usage, and reservations and receive alert notifications when thresholds are exceeded.',
  },
  {
    question: 'IAMにおいて、複数のユーザーに同じ権限をまとめて割り当てる最も効率的な方法はどれですか？',
    choices: [
      'A. 各ユーザーに個別のポリシーを付与する',
      'B. IAMグループを作成しポリシーをアタッチしてユーザーを追加する',
      'C. ルートユーザーの認証情報を共有する',
      'D. アクセスキーを共有する',
    ],
    correctIndex: 1,
    explanation: 'IAMグループにポリシーをアタッチし、そのグループにユーザーを追加することで、複数ユーザーへの権限付与を効率的かつ一貫して管理できます。',
    reference: `${D}/IAM/latest/UserGuide/id_groups.html`,
    questionEn: 'In IAM, what is the most efficient way to assign the same permissions to multiple users?',
    choicesEn: [
      'A. Attach an individual policy to each user',
      'B. Create an IAM group, attach a policy, and add the users',
      'C. Share the root user credentials',
      'D. Share access keys',
    ],
    explanationEn: 'By attaching a policy to an IAM group and adding users to that group, you can manage permissions for multiple users efficiently and consistently.',
  },
  {
    question: 'EC2インスタンス上のアプリケーションが、認証情報をコードに埋め込まずにS3へアクセスするためのベストプラクティスはどれですか？',
    choices: [
      'A. アクセスキーをコードにハードコードする',
      'B. IAMロールをEC2インスタンスにアタッチする',
      'C. ルートユーザーのキーを使う',
      'D. パスワードをユーザーデータに書く',
    ],
    correctIndex: 1,
    explanation: 'IAMロールをEC2インスタンスにアタッチすると、一時的な認証情報が自動的に付与され、長期のアクセスキーをコードに埋め込む必要がなくなります。',
    reference: `${D}/IAM/latest/UserGuide/id_roles_use_switch-role-ec2.html`,
    questionEn: 'What is the best practice for an application on an EC2 instance to access S3 without embedding credentials in code?',
    choicesEn: [
      'A. Hardcode access keys in the code',
      'B. Attach an IAM role to the EC2 instance',
      'C. Use the root user keys',
      'D. Write the password in user data',
    ],
    explanationEn: 'Attaching an IAM role to an EC2 instance automatically provides temporary credentials, removing the need to embed long-term access keys in code.',
  },
  {
    question: 'グローバルに分散したユーザーへ、複数リージョンのアプリケーションエンドポイントへのトラフィックを最適なルートで転送し、可用性を高めたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Global Accelerator',
      'B. Amazon CloudFront',
      'C. AWS Direct Connect',
      'D. Amazon Route 53 Resolver',
    ],
    correctIndex: 0,
    explanation: 'AWS Global Accelerator は、AWSのグローバルネットワークを使ってユーザートラフィックを最適なリージョンエンドポイントへ転送し、可用性とパフォーマンスを向上させます。',
    reference: `${D}/global-accelerator/latest/dg/what-is-global-accelerator.html`,
    questionEn: 'You want to route globally distributed user traffic to application endpoints across multiple Regions via optimal paths and improve availability. Which service do you use?',
    choicesEn: [
      'A. AWS Global Accelerator',
      'B. Amazon CloudFront',
      'C. AWS Direct Connect',
      'D. Amazon Route 53 Resolver',
    ],
    explanationEn: 'AWS Global Accelerator uses the AWS global network to route user traffic to optimal Regional endpoints, improving availability and performance.',
  },
  {
    question: '複数のEC2インスタンスから同時にマウントできる、フルマネージドの共有ファイルストレージ(Linux向け)はどれですか？',
    choices: [
      'A. Amazon EBS',
      'B. Amazon EFS',
      'C. Amazon S3',
      'D. Amazon Glacier',
    ],
    correctIndex: 1,
    explanation: 'Amazon EFS (Elastic File System) は、複数のEC2インスタンスから同時にマウントできる、伸縮自在なフルマネージドのNFSファイルシステムです。',
    reference: `${D}/efs/latest/ug/whatisefs.html`,
    questionEn: 'Which fully managed shared file storage (for Linux) can be mounted concurrently from multiple EC2 instances?',
    choicesEn: [
      'A. Amazon EBS',
      'B. Amazon EFS',
      'C. Amazon S3',
      'D. Amazon Glacier',
    ],
    explanationEn: 'Amazon EFS (Elastic File System) is an elastic, fully managed NFS file system that can be mounted concurrently from multiple EC2 instances.',
  },
  {
    question: 'ペタバイト級の構造化データを高速に分析する、AWSのフルマネージドなデータウェアハウスはどれですか？',
    choices: [
      'A. Amazon RDS',
      'B. Amazon Redshift',
      'C. Amazon DynamoDB',
      'D. Amazon ElastiCache',
    ],
    correctIndex: 1,
    explanation: 'Amazon Redshift は、ペタバイト規模の分析に対応するフルマネージドのクラウドデータウェアハウスで、大規模な集計・分析クエリを高速に実行できます。',
    reference: `${D}/redshift/latest/mgmt/welcome.html`,
    questionEn: 'Which fully managed AWS data warehouse analyzes petabyte-scale structured data quickly?',
    choicesEn: [
      'A. Amazon RDS',
      'B. Amazon Redshift',
      'C. Amazon DynamoDB',
      'D. Amazon ElastiCache',
    ],
    explanationEn: 'Amazon Redshift is a fully managed cloud data warehouse for petabyte-scale analytics, running large aggregation and analytical queries quickly.',
  },
  {
    question: 'データベースの読み取り負荷を軽減するため、頻繁にアクセスされるデータをメモリ上にキャッシュしたい。どのサービスを使いますか？',
    choices: [
      'A. Amazon ElastiCache',
      'B. Amazon RDS',
      'C. Amazon S3',
      'D. Amazon Athena',
    ],
    correctIndex: 0,
    explanation: 'Amazon ElastiCache は、Valkey・Redis OSS・Memcached 互換のインメモリキャッシュを提供し、データベースの読み取り負荷を軽減してレスポンスを高速化します。',
    reference: `${D}/AmazonElastiCache/latest/dg/WhatIs.html`,
    questionEn: 'You want to cache frequently accessed data in memory to reduce database read load. Which service do you use?',
    choicesEn: [
      'A. Amazon ElastiCache',
      'B. Amazon RDS',
      'C. Amazon S3',
      'D. Amazon Athena',
    ],
    explanationEn: 'Amazon ElastiCache provides Valkey-, Redis OSS-, and Memcached-compatible in-memory caching that reduces database read load and speeds up responses.',
  },
  {
    question: 'S3に保存したデータに対して、サーバーをプロビジョニングせずに標準SQLでアドホックにクエリを実行したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Athena',
      'B. Amazon Redshift',
      'C. Amazon EMR',
      'D. AWS Glue',
    ],
    correctIndex: 0,
    explanation: 'Amazon Athena は、S3上のデータに対して標準SQLでクエリを実行できるサーバーレスの対話型クエリサービスで、インフラの管理が不要です。',
    reference: `${D}/athena/latest/ug/what-is.html`,
    questionEn: 'You want to run ad-hoc queries with standard SQL on data in S3 without provisioning servers. Which service do you use?',
    choicesEn: [
      'A. Amazon Athena',
      'B. Amazon Redshift',
      'C. Amazon EMR',
      'D. AWS Glue',
    ],
    explanationEn: 'Amazon Athena is a serverless interactive query service that runs standard SQL against data in S3 with no infrastructure to manage.',
  },
  {
    question: 'クラウド導入を計画・実行する際の指針となる、AWSが提供するベストプラクティスのフレームワークはどれですか？',
    choices: [
      'A. AWS Cloud Adoption Framework (CAF)',
      'B. AWS Well-Architected Tool',
      'C. AWS Service Catalog',
      'D. AWS Control Tower',
    ],
    correctIndex: 0,
    explanation: 'AWS Cloud Adoption Framework (AWS CAF) は、組織のクラウド導入を6つの視点（ビジネス、人材、ガバナンス、プラットフォーム、セキュリティ、運用）から支援するガイダンスです。',
    reference: `${D}/whitepapers/latest/overview-aws-cloud-adoption-framework/welcome.html`,
    questionEn: 'Which AWS best-practice framework guides planning and executing cloud adoption?',
    choicesEn: [
      'A. AWS Cloud Adoption Framework (CAF)',
      'B. AWS Well-Architected Tool',
      'C. AWS Service Catalog',
      'D. AWS Control Tower',
    ],
    explanationEn: 'The AWS Cloud Adoption Framework (AWS CAF) provides guidance to support organizational cloud adoption across six perspectives: business, people, governance, platform, security, and operations.',
  },
  {
    question: 'クラウドの「アジリティ(俊敏性)」を最もよく表しているのはどれですか？',
    choices: [
      'A. リソースの調達に数週間かかる',
      'B. 新しいITリソースを数分で用意でき、実験や市場投入を素早く行える',
      'C. すべての作業を手動で行う',
      'D. 物理サーバーの故障を待つ',
    ],
    correctIndex: 1,
    explanation: 'クラウドのアジリティとは、新しいリソースを数クリック・数分で調達できることで、実験のコストとリスクを下げ、イノベーションと市場投入を加速します。',
    reference: `${D}/whitepapers/latest/aws-overview/six-advantages-of-cloud-computing.html`,
    questionEn: 'Which best describes cloud "agility"?',
    choicesEn: [
      'A. Provisioning resources takes several weeks',
      'B. You can provision new IT resources in minutes, enabling fast experimentation and time to market',
      'C. All work is done manually',
      'D. You wait for physical servers to fail',
    ],
    explanationEn: 'Cloud agility means provisioning new resources in a few clicks and minutes, lowering the cost and risk of experimentation and accelerating innovation and time to market.',
  },
  {
    question: 'S3バケットのオブジェクトを一定期間後に自動的に低コストストレージへ移動、または削除したい。どの機能を使いますか？',
    choices: [
      'A. S3 ライフサイクルルール',
      'B. S3 バージョニング',
      'C. S3 バケットポリシー',
      'D. S3 レプリケーション',
    ],
    correctIndex: 0,
    explanation: 'S3 ライフサイクルルールを設定すると、オブジェクトを指定日数後に別ストレージクラスへ移行(transition)したり、期限切れで削除(expiration)したりできます。',
    reference: `${D}/AmazonS3/latest/userguide/object-lifecycle-mgmt.html`,
    questionEn: 'You want to automatically move S3 objects to lower-cost storage after a period, or delete them. Which feature do you use?',
    choicesEn: [
      'A. S3 Lifecycle rules',
      'B. S3 Versioning',
      'C. S3 bucket policy',
      'D. S3 Replication',
    ],
    explanationEn: 'S3 Lifecycle rules let you transition objects to another storage class after a specified number of days or expire (delete) them.',
  },
  {
    question: 'マルチアカウント環境を安全なベストプラクティスに沿って自動的にセットアップ・ガバナンスしたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Control Tower',
      'B. AWS CloudTrail',
      'C. Amazon Inspector',
      'D. AWS Batch',
    ],
    correctIndex: 0,
    explanation: 'AWS Control Tower は、ベストプラクティスに基づくマルチアカウント環境（ランディングゾーン）を自動的にセットアップし、ガードレールでガバナンスを適用します。',
    reference: `${D}/controltower/latest/userguide/what-is-control-tower.html`,
    questionEn: 'You want to automatically set up and govern a multi-account environment following secure best practices. Which service do you use?',
    choicesEn: [
      'A. AWS Control Tower',
      'B. AWS CloudTrail',
      'C. Amazon Inspector',
      'D. AWS Batch',
    ],
    explanationEn: 'AWS Control Tower automatically sets up a best-practice multi-account environment (landing zone) and applies governance through guardrails.',
  },
  {
    question: 'EC2やその他リソースの脆弱性や意図しないネットワーク公開を自動でスキャン・評価したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Inspector',
      'B. Amazon Macie',
      'C. AWS Config',
      'D. Amazon Cognito',
    ],
    correctIndex: 0,
    explanation: 'Amazon Inspector は、EC2、コンテナイメージ、Lambda 関数などの脆弱性や意図しないネットワークアクセスを継続的にスキャンして評価する自動化されたセキュリティサービスです。',
    reference: `${D}/inspector/latest/user/what-is-inspector.html`,
    questionEn: 'You want to automatically scan and assess vulnerabilities and unintended network exposure of EC2 and other resources. Which service do you use?',
    choicesEn: [
      'A. Amazon Inspector',
      'B. Amazon Macie',
      'C. AWS Config',
      'D. Amazon Cognito',
    ],
    explanationEn: 'Amazon Inspector is an automated security service that continuously scans EC2, container images, and Lambda functions for vulnerabilities and unintended network exposure.',
  },
  {
    question: 'Web アプリケーションを SQL インジェクションやクロスサイトスクリプティングなどの一般的な攻撃から保護したい。どのサービスを使いますか？',
    choices: [
      'A. AWS WAF',
      'B. Amazon GuardDuty',
      'C. AWS Shield Standard',
      'D. AWS KMS',
    ],
    correctIndex: 0,
    explanation: 'AWS WAF (Web Application Firewall) は、SQLインジェクションやXSSなどの一般的なWeb攻撃をルールでブロックし、CloudFront や ALB、API Gateway を保護します。',
    reference: `${D}/waf/latest/developerguide/what-is-aws-waf.html`,
    questionEn: 'You want to protect a web application from common attacks such as SQL injection and cross-site scripting. Which service do you use?',
    choicesEn: [
      'A. AWS WAF',
      'B. Amazon GuardDuty',
      'C. AWS Shield Standard',
      'D. AWS KMS',
    ],
    explanationEn: 'AWS WAF (Web Application Firewall) blocks common web attacks such as SQL injection and XSS with rules, protecting CloudFront, ALB, and API Gateway.',
  },
  {
    question: '単一リージョン内でアプリケーションを高可用にするための最も基本的な設計はどれですか？',
    choices: [
      'A. 単一のAZに全リソースを集約する',
      'B. 複数のアベイラビリティーゾーンにリソースを分散配置する',
      'C. バックアップを取らない',
      'D. すべてを1台の大きなインスタンスで動かす',
    ],
    correctIndex: 1,
    explanation: '複数のAZにリソースを分散すると、1つのAZ障害時にもシステムを継続稼働でき、高可用性を実現できます。これは信頼性の柱の基本原則です。',
    reference: `${D}/wellarchitected/latest/reliability-pillar/welcome.html`,
    questionEn: 'What is the most basic design for high availability within a single Region?',
    choicesEn: [
      'A. Consolidate all resources into a single AZ',
      'B. Distribute resources across multiple Availability Zones',
      'C. Do not take backups',
      'D. Run everything on one large instance',
    ],
    explanationEn: 'Distributing resources across multiple AZs keeps the system running even if one AZ fails, achieving high availability. This is a core principle of the Reliability pillar.',
  },
  {
    question: 'ある企業がすべての開発者に対して、承認済みの構成済み製品のみをセルフサービスでデプロイさせたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Service Catalog',
      'B. AWS Marketplace',
      'C. AWS CodeCommit',
      'D. Amazon WorkSpaces Applications',
    ],
    correctIndex: 0,
    explanation: 'AWS Service Catalog を使うと、組織が承認したIT製品のカタログを作成し、開発者が統制の効いた形でセルフサービスでプロビジョニングできます。',
    reference: `${D}/servicecatalog/latest/adminguide/introduction.html`,
    questionEn: 'A company wants all developers to self-service deploy only approved, preconfigured products. Which service do you use?',
    choicesEn: [
      'A. AWS Service Catalog',
      'B. AWS Marketplace',
      'C. AWS CodeCommit',
      'D. Amazon WorkSpaces Applications',
    ],
    explanationEn: 'AWS Service Catalog lets an organization create a catalog of approved IT products that developers can self-service provision in a governed manner.',
  },
  {
    question: 'サードパーティのソフトウェアやAMIを検索・購入・デプロイできる、キュレーションされたデジタルカタログはどれですか？',
    choices: [
      'A. AWS Marketplace',
      'B. AWS Service Catalog',
      'C. Amazon S3',
      'D. AWS Artifact',
    ],
    correctIndex: 0,
    explanation: 'AWS Marketplace は、サードパーティのソフトウェア、AMI、SaaS などを検索・購入・即時デプロイできるオンラインカタログです。',
    reference: `${D}/marketplace/latest/buyerguide/what-is-marketplace.html`,
    questionEn: 'Which curated digital catalog lets you find, buy, and deploy third-party software and AMIs?',
    choicesEn: [
      'A. AWS Marketplace',
      'B. AWS Service Catalog',
      'C. Amazon S3',
      'D. AWS Artifact',
    ],
    explanationEn: 'AWS Marketplace is an online catalog where you can find, purchase, and immediately deploy third-party software, AMIs, and SaaS.',
  },
  {
    question: 'コンプライアンス報告書（SOC、PCI DSS など）をオンデマンドでダウンロードしたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Artifact',
      'B. AWS Config',
      'C. Amazon Inspector',
      'D. AWS Trusted Advisor',
    ],
    correctIndex: 0,
    explanation: 'AWS Artifact は、SOC、PCI DSS、ISO などのAWSコンプライアンスレポートや契約書をオンデマンドで取得できるセルフサービスポータルです。',
    reference: `${D}/artifact/latest/ug/what-is-aws-artifact.html`,
    questionEn: 'You want to download compliance reports (such as SOC and PCI DSS) on demand. Which service do you use?',
    choicesEn: [
      'A. AWS Artifact',
      'B. AWS Config',
      'C. Amazon Inspector',
      'D. AWS Trusted Advisor',
    ],
    explanationEn: 'AWS Artifact is a self-service portal for on-demand access to AWS compliance reports such as SOC, PCI DSS, and ISO, as well as agreements.',
  },
  {
    question: 'コンテナ化されたアプリケーションを、サーバー(EC2)を管理せずに実行したい。最も適したサービスの組み合わせはどれですか？',
    choices: [
      'A. Amazon ECS または EKS を AWS Fargate で実行する',
      'B. Amazon S3 に保存する',
      'C. Amazon RDS で実行する',
      'D. AWS Snowball を使う',
    ],
    correctIndex: 0,
    explanation: 'AWS Fargate は、Amazon ECS や EKS でコンテナをサーバーレスに実行できるコンピューティングエンジンで、EC2 インスタンスのプロビジョニングや管理が不要です。',
    reference: `${D}/AmazonECS/latest/userguide/what-is-fargate.html`,
    questionEn: 'You want to run containerized applications without managing servers (EC2). Which combination is most appropriate?',
    choicesEn: [
      'A. Run Amazon ECS or EKS with AWS Fargate',
      'B. Store them in Amazon S3',
      'C. Run them on Amazon RDS',
      'D. Use AWS Snowball',
    ],
    explanationEn: 'AWS Fargate is a serverless compute engine for containers with Amazon ECS or EKS, removing the need to provision and manage EC2 instances.',
  },
  {
    question: 'AWSの料金モデルにおける基本的な3つの考え方に含まれないものはどれですか？',
    choices: [
      'A. コンピューティングに対する支払い',
      'B. ストレージに対する支払い',
      'C. アウトバウンドデータ転送に対する支払い',
      'D. アカウント作成に対する支払い',
    ],
    correctIndex: 3,
    explanation: 'AWS の基本料金は「コンピューティング」「ストレージ」「アウトバウンドデータ転送」の3要素が中心です。アカウントの作成自体には料金がかかりません。',
    reference: `${D}/whitepapers/latest/how-aws-pricing-works/key-principles.html`,
    questionEn: 'Which is NOT one of the three fundamental drivers of AWS pricing?',
    choicesEn: [
      'A. Pay for compute',
      'B. Pay for storage',
      'C. Pay for outbound data transfer',
      'D. Pay to create an account',
    ],
    explanationEn: 'AWS pricing fundamentally centers on three drivers: compute, storage, and outbound data transfer. Creating an account itself is free.',
  },
  {
    question: 'AI/ML の基礎として、事前学習済みのAIサービスで画像内のオブジェクトや顔を検出したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Rekognition',
      'B. Amazon Comprehend',
      'C. Amazon Polly',
      'D. Amazon Transcribe',
    ],
    correctIndex: 0,
    explanation: 'Amazon Rekognition は、画像・動画の分析を行うマネージドAIサービスで、オブジェクト検出、顔分析、テキスト検出などを事前学習済みモデルで実行できます。',
    reference: `${D}/rekognition/latest/dg/what-is.html`,
    questionEn: 'As an AI/ML basic, you want to detect objects and faces in images using a pre-trained AI service. Which service do you use?',
    choicesEn: [
      'A. Amazon Rekognition',
      'B. Amazon Comprehend',
      'C. Amazon Polly',
      'D. Amazon Transcribe',
    ],
    explanationEn: 'Amazon Rekognition is a managed AI service for image and video analysis that performs object detection, face analysis, and text detection using pre-trained models.',
  },
  {
    question: 'テキストから自然な音声を生成する（音声合成）AWSのAIサービスはどれですか？',
    choices: [
      'A. Amazon Transcribe',
      'B. Amazon Polly',
      'C. Amazon Translate',
      'D. Amazon Lex',
    ],
    correctIndex: 1,
    explanation: 'Amazon Polly は、テキストを自然な音声に変換する音声合成(Text-to-Speech)サービスです。Transcribe は音声からテキスト、Translate は翻訳です。',
    reference: `${D}/polly/latest/dg/what-is.html`,
    questionEn: 'Which AWS AI service generates natural-sounding speech from text (speech synthesis)?',
    choicesEn: [
      'A. Amazon Transcribe',
      'B. Amazon Polly',
      'C. Amazon Translate',
      'D. Amazon Lex',
    ],
    explanationEn: 'Amazon Polly is a text-to-speech service that converts text into natural-sounding speech. Transcribe is speech-to-text and Translate is translation.',
  },
  {
    question: '生成AIの基盤モデル(FM)を、APIを通じて複数プロバイダーから選んでアプリに組み込めるフルマネージドサービスはどれですか？',
    choices: [
      'A. Amazon Bedrock',
      'B. Amazon SageMaker AI',
      'C. Amazon Comprehend',
      'D. Amazon Kendra',
    ],
    correctIndex: 0,
    explanation: 'Amazon Bedrock は、複数プロバイダーの基盤モデル(FM)を単一のAPIで利用できるフルマネージドの生成AIサービスで、インフラ管理なしにアプリへ組み込めます。',
    reference: `${D}/bedrock/latest/userguide/what-is-bedrock.html`,
    questionEn: 'Which fully managed service lets you build generative AI apps by choosing foundation models (FMs) from multiple providers via an API?',
    choicesEn: [
      'A. Amazon Bedrock',
      'B. Amazon SageMaker AI',
      'C. Amazon Comprehend',
      'D. Amazon Kendra',
    ],
    explanationEn: 'Amazon Bedrock is a fully managed generative AI service that provides foundation models (FMs) from multiple providers through a single API, letting you build apps without managing infrastructure.',
  },
  {
    question: '独自のMLモデルを構築・学習・デプロイするためのフルマネージドな統合開発環境を提供するサービスはどれですか？',
    choices: [
      'A. Amazon SageMaker AI',
      'B. Amazon Rekognition',
      'C. Amazon Polly',
      'D. Amazon Textract',
    ],
    correctIndex: 0,
    explanation: 'Amazon SageMaker AI は、データ準備、モデルの構築・学習・チューニング・デプロイまでを統合的に行えるフルマネージドの機械学習サービスです。',
    reference: `${D}/sagemaker/latest/dg/whatis.html`,
    questionEn: 'Which service provides a fully managed integrated environment to build, train, and deploy your own ML models?',
    choicesEn: [
      'A. Amazon SageMaker AI',
      'B. Amazon Rekognition',
      'C. Amazon Polly',
      'D. Amazon Textract',
    ],
    explanationEn: 'Amazon SageMaker AI is a fully managed machine learning service that integrates data preparation, and model building, training, tuning, and deployment.',
  },
  {
    question: 'テキストから感情、エンティティ、キーフレーズなどを抽出する自然言語処理(NLP)のAIサービスはどれですか？',
    choices: [
      'A. Amazon Comprehend',
      'B. Amazon Polly',
      'C. Amazon Rekognition',
      'D. Amazon Transcribe',
    ],
    correctIndex: 0,
    explanation: 'Amazon Comprehend は、テキストから感情、エンティティ、キーフレーズ、言語などを抽出する自然言語処理(NLP)のマネージドサービスです。',
    reference: `${D}/comprehend/latest/dg/what-is.html`,
    questionEn: 'Which natural language processing (NLP) AI service extracts sentiment, entities, and key phrases from text?',
    choicesEn: [
      'A. Amazon Comprehend',
      'B. Amazon Polly',
      'C. Amazon Rekognition',
      'D. Amazon Transcribe',
    ],
    explanationEn: 'Amazon Comprehend is a managed natural language processing (NLP) service that extracts sentiment, entities, key phrases, and language from text.',
  },
  {
    question: '生成AIにおける「プロンプトエンジニアリング」の説明として最も適切なものはどれですか？',
    choices: [
      'A. モデルを一から再学習させること',
      'B. モデルへの入力(プロンプト)を工夫して望ましい出力を引き出す手法',
      'C. GPUを増設すること',
      'D. データを暗号化すること',
    ],
    correctIndex: 1,
    explanation: 'プロンプトエンジニアリングは、基盤モデルへの入力プロンプトを設計・調整することで、モデルの再学習なしに望ましい出力を引き出す手法です。',
    reference: `${D}/bedrock/latest/userguide/prompt-engineering-guidelines.html`,
    questionEn: 'Which best describes "prompt engineering" in generative AI?',
    choicesEn: [
      'A. Retraining the model from scratch',
      'B. Crafting the input (prompt) to the model to elicit the desired output',
      'C. Adding more GPUs',
      'D. Encrypting data',
    ],
    explanationEn: 'Prompt engineering is the practice of designing and refining the input prompt to a foundation model to elicit the desired output without retraining the model.',
  },
  {
    question: '基盤モデルに、自社ドキュメントなど外部の最新情報を検索して回答の根拠にさせる手法を何と呼びますか？',
    choices: [
      'A. ファインチューニング',
      'B. 検索拡張生成 (RAG: Retrieval-Augmented Generation)',
      'C. 量子化',
      'D. データ拡張',
    ],
    correctIndex: 1,
    explanation: '検索拡張生成(RAG)は、外部データソースから関連情報を検索し、その内容をプロンプトに与えて基盤モデルの回答の根拠とする手法で、モデルの再学習なしに最新・独自情報を反映できます。',
    reference: `${D}/bedrock/latest/userguide/knowledge-base.html`,
    questionEn: 'What is the technique of having a foundation model retrieve external, up-to-date information (such as company documents) to ground its answers?',
    choicesEn: [
      'A. Fine-tuning',
      'B. Retrieval-Augmented Generation (RAG)',
      'C. Quantization',
      'D. Data augmentation',
    ],
    explanationEn: 'Retrieval-Augmented Generation (RAG) retrieves relevant information from external data sources and supplies it in the prompt to ground the foundation model\'s answers, reflecting up-to-date or proprietary information without retraining.',
  },
  {
    question: '請求とアカウント管理に関して、Cost Allocation Tags(コスト配分タグ)の主な用途はどれですか？',
    choices: [
      'A. リソースをタグで分類し、コストをプロジェクトや部門ごとに追跡する',
      'B. リソースを暗号化する',
      'C. IAM権限を付与する',
      'D. バックアップを自動化する',
    ],
    correctIndex: 0,
    explanation: 'コスト配分タグを使うと、リソースにタグ(例: プロジェクト名や部門)を付与し、Cost Explorer や請求レポートでコストを分類・追跡できます。',
    reference: `${D}/awsaccountbilling/latest/aboutv2/cost-alloc-tags.html`,
    questionEn: 'Regarding billing and account management, what is the main use of cost allocation tags?',
    choicesEn: [
      'A. Categorize resources with tags to track costs by project or department',
      'B. Encrypt resources',
      'C. Grant IAM permissions',
      'D. Automate backups',
    ],
    explanationEn: 'Cost allocation tags let you tag resources (e.g., by project or department) and categorize and track costs in Cost Explorer and billing reports.',
  },
  {
    question: 'サーバーレスのワークフローを可視化しながら複数のAWSサービスをオーケストレーションしたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Step Functions',
      'B. Amazon SQS',
      'C. AWS Batch',
      'D. Amazon EventBridge',
    ],
    correctIndex: 0,
    explanation: 'AWS Step Functions は、複数のAWSサービスをステートマシンとして視覚的にオーケストレーションできるサーバーレスのワークフローサービスです。',
    reference: `${D}/step-functions/latest/dg/welcome.html`,
    questionEn: 'You want to orchestrate multiple AWS services in a visualized serverless workflow. Which service do you use?',
    choicesEn: [
      'A. AWS Step Functions',
      'B. Amazon SQS',
      'C. AWS Batch',
      'D. Amazon EventBridge',
    ],
    explanationEn: 'AWS Step Functions is a serverless workflow service that visually orchestrates multiple AWS services as a state machine.',
  },
  {
    question: 'AWSインフラを迅速に立ち上げたい小規模開発者向けに、仮想サーバー・DB・ネットワークを簡単な定額料金でまとめて提供するサービスはどれですか？',
    choices: [
      'A. Amazon Lightsail',
      'B. Amazon EC2',
      'C. AWS Elastic Beanstalk',
      'D. Amazon ECS',
    ],
    correctIndex: 0,
    explanation: 'Amazon Lightsail は、仮想サーバー、ストレージ、データベース、ネットワークを予測可能な定額料金でまとめて提供する、シンプルなクラウドサービスです。',
    reference: `${D}/lightsail/latest/userguide/what-is-amazon-lightsail.html`,
    questionEn: 'Which service bundles virtual servers, databases, and networking at a simple flat rate for small developers who want to launch quickly?',
    choicesEn: [
      'A. Amazon Lightsail',
      'B. Amazon EC2',
      'C. AWS Elastic Beanstalk',
      'D. Amazon ECS',
    ],
    explanationEn: 'Amazon Lightsail is a simple cloud service that bundles virtual servers, storage, databases, and networking at a predictable flat monthly price.',
  },
  {
    question: 'コードをアップロードするだけで、キャパシティのプロビジョニング、ロードバランシング、スケーリングを自動処理するアプリデプロイサービスはどれですか？',
    choices: [
      'A. AWS Elastic Beanstalk',
      'B. AWS CloudFormation',
      'C. Amazon EC2',
      'D. AWS Lambda',
    ],
    correctIndex: 0,
    explanation: 'AWS Elastic Beanstalk は、アプリのコードをアップロードするだけで、デプロイ、キャパシティのプロビジョニング、ロードバランシング、オートスケーリング、監視を自動で処理する PaaS 型サービスです。',
    reference: `${D}/elasticbeanstalk/latest/dg/Welcome.html`,
    questionEn: 'Which app deployment service automatically handles capacity provisioning, load balancing, and scaling when you just upload your code?',
    choicesEn: [
      'A. AWS Elastic Beanstalk',
      'B. AWS CloudFormation',
      'C. Amazon EC2',
      'D. AWS Lambda',
    ],
    explanationEn: 'AWS Elastic Beanstalk is a PaaS-style service that automatically handles deployment, capacity provisioning, load balancing, auto scaling, and monitoring when you upload your application code.',
  },
  {
    question: 'メトリクス、ログ、アラームを収集してAWSリソースとアプリケーションを監視するサービスはどれですか？',
    choices: [
      'A. Amazon CloudWatch',
      'B. AWS CloudTrail',
      'C. AWS Config',
      'D. AWS X-Ray',
    ],
    correctIndex: 0,
    explanation: 'Amazon CloudWatch は、メトリクス・ログ・イベントを収集し、アラームやダッシュボードでAWSリソースとアプリケーションのパフォーマンスを監視するサービスです。',
    reference: `${D}/AmazonCloudWatch/latest/monitoring/WhatIsCloudWatch.html`,
    questionEn: 'Which service monitors AWS resources and applications by collecting metrics, logs, and alarms?',
    choicesEn: [
      'A. Amazon CloudWatch',
      'B. AWS CloudTrail',
      'C. AWS Config',
      'D. AWS X-Ray',
    ],
    explanationEn: 'Amazon CloudWatch collects metrics, logs, and events and monitors the performance of AWS resources and applications with alarms and dashboards.',
  },
  {
    question: '1年または3年の利用をコミットすることで、EC2やFargate、Lambdaの料金を大幅に割引できる柔軟な料金モデルはどれですか？',
    choices: [
      'A. Savings Plans',
      'B. スポットインスタンス',
      'C. オンデマンド',
      'D. 無料利用枠',
    ],
    correctIndex: 0,
    explanation: 'Savings Plans は、1年または3年の一定の使用量($/時)をコミットすることで割引を受けられる料金モデルです。EC2、Fargate、Lambda に適用される Compute Savings Plans は最大66%、特定リージョンのインスタンスファミリーに限定される EC2 Instance Savings Plans は最大72%の割引です。',
    reference: `${D}/savingsplans/latest/userguide/plan-types.html`,
    questionEn: 'Which flexible pricing model offers significant discounts on EC2, Fargate, and Lambda in exchange for a 1- or 3-year usage commitment?',
    choicesEn: [
      'A. Savings Plans',
      'B. Spot Instances',
      'C. On-Demand',
      'D. Free Tier',
    ],
    explanationEn: 'Savings Plans offer discounts in exchange for a commitment to a consistent amount of usage ($/hour) for 1 or 3 years. Compute Savings Plans, which apply to EC2, Fargate, and Lambda, save up to 66%; EC2 Instance Savings Plans, limited to an instance family in a Region, save up to 72%.',
  },
  {
    question: 'AWSクラウドの利用を開始したばかりの企業が、無料のデジタルコースでAWSの基礎を学びたい。どのリソースが適切ですか？',
    choices: [
      'A. AWS Skill Builder',
      'B. AWS Trusted Advisor',
      'C. AWS Artifact',
      'D. AWS Config',
    ],
    correctIndex: 0,
    explanation: 'AWS Skill Builder は、AWSが提供するオンライン学習センターで、多数の無料デジタルコースを提供しています。ハンズオンラボや公式模擬試験の多くは、有料のサブスクリプションに含まれます。',
    reference: 'https://aws.amazon.com/training/digital/',
    questionEn: 'A company new to AWS wants to learn AWS fundamentals with free digital courses. Which resource is appropriate?',
    choicesEn: [
      'A. AWS Skill Builder',
      'B. AWS Trusted Advisor',
      'C. AWS Artifact',
      'D. AWS Config',
    ],
    explanationEn: 'AWS Skill Builder is AWS\'s online learning center and offers many free digital courses. Many hands-on labs and the official practice exams are part of a paid subscription.',
  },
  {
    question: 'サーバーレスアーキテクチャの利点として最も適切なものはどれですか？',
    choices: [
      'A. サーバーの管理が不要で、実際の使用量に応じて自動的にスケールする',
      'B. 常に固定台数のサーバーを手動で管理する必要がある',
      'C. 使っていなくてもサーバーの起動料金が常にかかる',
      'D. スケールできない',
    ],
    correctIndex: 0,
    explanation: 'サーバーレス（Lambda など）では、サーバーのプロビジョニングや管理が不要で、リクエストに応じて自動的にスケールし、実行した分だけ課金されるため、運用負荷とコストを削減できます。',
    reference: `${D}/lambda/latest/dg/welcome.html`,
    questionEn: 'Which is the most accurate benefit of a serverless architecture?',
    choicesEn: [
      'A. No servers to manage, and it scales automatically with actual usage',
      'B. You must manually manage a fixed number of servers at all times',
      'C. You always pay for server uptime even when idle',
      'D. It cannot scale',
    ],
    explanationEn: 'With serverless (such as Lambda), there are no servers to provision or manage; it scales automatically with requests and bills only for what you run, reducing operational burden and cost.',
  },
];

/**
 * Associate レベル（SAA-C03 / DVA-C03 / SOA-C03 / MLA-C01 / MLA-C02 / DEA-C01 など）の問題プール。
 * シナリオベースの設計・運用・トラブルシューティング問題を含む。
 */
export const ASSOCIATE_QUESTIONS = [
  {
    question: '3層Webアプリケーションを単一AZで運用しており、可用性を高めたい。データベース層(Amazon RDS)を最小の運用負荷で高可用化する方法はどれですか？',
    choices: [
      'A. RDSのマルチAZ配置を有効にする',
      'B. リードレプリカを同一AZに1つ追加する',
      'C. EC2上に自前でDBを構築する',
      'D. 毎晩スナップショットを手動で取得する',
    ],
    correctIndex: 0,
    explanation: 'RDSのマルチAZ配置は、別AZに同期スタンバイを自動で維持し、障害時に自動フェイルオーバーします。リードレプリカは読み取りスケール用で、それ自体は自動フェイルオーバーの高可用性を提供しません。',
    reference: `${D}/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html`,
    questionEn: 'A three-tier web app runs in a single AZ and you want higher availability. How do you make the database tier (Amazon RDS) highly available with the least operational effort?',
    choicesEn: [
      'A. Enable RDS Multi-AZ deployment',
      'B. Add one read replica in the same AZ',
      'C. Build your own DB on EC2',
      'D. Take manual snapshots every night',
    ],
    explanationEn: 'RDS Multi-AZ automatically maintains a synchronous standby in another AZ and fails over automatically on failure. Read replicas are for read scaling and do not by themselves provide automatic-failover high availability.',
  },
  {
    question: 'EC2上のアプリが、S3バケットへ安全にアクセスする必要があります。認証情報をコードに埋め込まないベストプラクティスはどれですか？',
    choices: [
      'A. IAMユーザーのアクセスキーをEC2のuser-dataに書く',
      'B. EC2インスタンスプロファイル(IAMロール)を割り当てる',
      'C. ルートユーザーの認証情報を使う',
      'D. S3バケットを公開する',
    ],
    correctIndex: 1,
    explanation: 'EC2にIAMロール（インスタンスプロファイル）を割り当てると、一時的な認証情報が自動的にローテーションされて付与され、長期のアクセスキーをコードや構成に埋め込む必要がなくなります。',
    reference: `${D}/IAM/latest/UserGuide/id_roles_use_switch-role-ec2.html`,
    questionEn: 'An app on EC2 must access an S3 bucket securely. What is the best practice to avoid embedding credentials in code?',
    choicesEn: [
      'A. Put an IAM user access key in the EC2 user-data',
      'B. Attach an EC2 instance profile (IAM role)',
      'C. Use root user credentials',
      'D. Make the S3 bucket public',
    ],
    explanationEn: 'Attaching an IAM role (instance profile) to EC2 provides automatically rotated temporary credentials, removing the need to embed long-term access keys in code or configuration.',
  },
  {
    question: '注文処理システムで、急なトラフィックスパイクによりバックエンドが過負荷になります。フロントエンドとバックエンドを疎結合にしてバッファリングする最適な方法はどれですか？',
    choices: [
      'A. Amazon SQSキューを間に挟み、バックエンドがポーリングして処理する',
      'B. EC2インスタンスを1台に固定する',
      'C. RDSのインスタンスサイズを最大にする',
      'D. すべての通信を同期的にする',
    ],
    correctIndex: 0,
    explanation: 'Amazon SQSでフロントとバックを疎結合にすると、スパイク時にメッセージをキューにバッファし、バックエンドが自分のペースで処理できるため、過負荷やメッセージ喪失を防げます。',
    reference: `${D}/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html`,
    questionEn: 'An order-processing system overloads its backend during sudden traffic spikes. What is the best way to decouple front and back ends and buffer requests?',
    choicesEn: [
      'A. Put an Amazon SQS queue in between and have the backend poll and process',
      'B. Fix the system to a single EC2 instance',
      'C. Maximize the RDS instance size',
      'D. Make all communication synchronous',
    ],
    explanationEn: 'Using Amazon SQS to decouple front and back ends buffers messages in a queue during spikes so the backend can process at its own pace, preventing overload and message loss.',
  },
  {
    question: '静的なSPA(シングルページアプリ)を、低コストかつ高スケーラビリティでグローバル配信したい。最適な構成はどれですか？',
    choices: [
      'A. Amazon S3で静的ホスティングし、Amazon CloudFrontで配信する',
      'B. 常時稼働のEC2インスタンス群でホストする',
      'C. RDSに保存してクエリで返す',
      'D. AWS Lambdaで毎回HTMLを生成する',
    ],
    correctIndex: 0,
    explanation: 'S3の静的ウェブサイトホスティングとCloudFrontを組み合わせると、サーバー管理なしで高い耐久性・スケーラビリティ・低遅延なグローバル配信を低コストで実現できます。',
    reference: `${D}/AmazonS3/latest/userguide/WebsiteHosting.html`,
    questionEn: 'You want to deliver a static SPA globally with low cost and high scalability. Which is the best architecture?',
    choicesEn: [
      'A. Host statically on Amazon S3 and deliver via Amazon CloudFront',
      'B. Host on an always-on fleet of EC2 instances',
      'C. Store it in RDS and return it via queries',
      'D. Generate the HTML on every request with AWS Lambda',
    ],
    explanationEn: 'Combining S3 static website hosting with CloudFront delivers durable, scalable, low-latency global content with no servers to manage at low cost.',
  },
  {
    question: 'DynamoDBテーブルで、特定のパーティションキーへのアクセスが集中しスロットリングが発生します。まず検討すべき対策はどれですか？',
    choices: [
      'A. より高いカーディナリティを持つパーティションキー設計に見直す',
      'B. テーブルを削除して作り直す',
      'C. リージョンを変更する',
      'D. すべての読み取りを強整合性にする',
    ],
    correctIndex: 0,
    explanation: 'ホットパーティションによるスロットリングは、パーティションキーの設計を高カーディナリティ（値が分散する）にしてアクセスを均等に分散することで緩和できます。',
    reference: `${D}/amazondynamodb/latest/developerguide/bp-partition-key-design.html`,
    questionEn: 'A DynamoDB table experiences throttling because access concentrates on a specific partition key. What should you consider first?',
    choicesEn: [
      'A. Redesign the partition key to have higher cardinality',
      'B. Delete and recreate the table',
      'C. Change the Region',
      'D. Make all reads strongly consistent',
    ],
    explanationEn: 'Throttling from a hot partition is mitigated by designing a high-cardinality partition key (values that spread out) so access is distributed evenly.',
  },
  {
    question: 'Auto ScalingグループのEC2が、スケールインの際にセッション状態を失いユーザーがログアウトされます。ステートレス化のベストプラクティスはどれですか？',
    choices: [
      'A. セッションをローカルディスクに保存する',
      'B. セッションをAmazon ElastiCacheやDynamoDBなどの外部ストアに保存する',
      'C. スケールインを無効にする',
      'D. インスタンスを1台に固定する',
    ],
    correctIndex: 1,
    explanation: 'セッション状態をElastiCache(Redis)やDynamoDBなどの共有外部ストアに外出しすると、EC2をステートレスにでき、スケールイン/アウトやインスタンス障害時もセッションを維持できます。',
    reference: `${D}/AmazonElastiCache/latest/dg/WhatIs.html`,
    questionEn: 'EC2 instances in an Auto Scaling group lose session state on scale-in, logging users out. What is the best practice to make them stateless?',
    choicesEn: [
      'A. Store sessions on local disk',
      'B. Store sessions in an external store such as Amazon ElastiCache or DynamoDB',
      'C. Disable scale-in',
      'D. Fix to a single instance',
    ],
    explanationEn: 'Externalizing session state to a shared store such as ElastiCache (Redis) or DynamoDB makes EC2 stateless, preserving sessions across scale-in/out and instance failures.',
  },
  {
    question: 'アプリのログをリアルタイムに近い形で収集・分析し、CloudWatch Logsへ集約したい。EC2からログを送る標準的な方法はどれですか？',
    choices: [
      'A. CloudWatch エージェントをインストールしてログを送信する',
      'B. 手動でファイルをS3へコピーする',
      'C. SSHでログを都度確認する',
      'D. ログを無効にする',
    ],
    correctIndex: 0,
    explanation: 'CloudWatch エージェントをEC2にインストールすると、OSやアプリのログ・メトリクスをCloudWatch Logs/Metricsへ自動的に送信し、集中的な監視・分析が可能になります。',
    reference: `${D}/AmazonCloudWatch/latest/monitoring/Install-CloudWatch-Agent.html`,
    questionEn: 'You want to collect and analyze application logs in near real time and aggregate them in CloudWatch Logs. What is the standard way to ship logs from EC2?',
    choicesEn: [
      'A. Install the CloudWatch agent to send logs',
      'B. Manually copy files to S3',
      'C. Check logs over SSH each time',
      'D. Disable logging',
    ],
    explanationEn: 'Installing the CloudWatch agent on EC2 automatically ships OS and application logs and metrics to CloudWatch Logs/Metrics, enabling centralized monitoring and analysis.',
  },
  {
    question: 'プライベートサブネットのEC2が、インターネットへアウトバウンド接続（パッチ取得など）する必要がありますが、インバウンドは受けたくありません。適切なコンポーネントはどれですか？',
    choices: [
      'A. インターネットゲートウェイ',
      'B. NATゲートウェイ',
      'C. VPCエンドポイント(Gateway型)のみ',
      'D. Egress-Only Internet Gateway (IPv4)',
    ],
    correctIndex: 1,
    explanation: 'NATゲートウェイをパブリックサブネットに配置し、プライベートサブネットのルートを向けると、内部からのアウトバウンド通信のみを許可し、インターネットからの受動的なインバウンドは遮断できます。',
    reference: `${D}/vpc/latest/userguide/vpc-nat-gateway.html`,
    questionEn: 'EC2 instances in a private subnet must make outbound internet connections (e.g., for patches) but must not receive inbound connections. Which component is appropriate?',
    choicesEn: [
      'A. Internet gateway',
      'B. NAT gateway',
      'C. Only a Gateway-type VPC endpoint',
      'D. Egress-Only Internet Gateway (IPv4)',
    ],
    explanationEn: 'Placing a NAT gateway in a public subnet and routing the private subnet through it allows only outbound connections from inside while blocking unsolicited inbound traffic from the internet.',
  },
  {
    question: 'S3に保存された機密データを保管時に暗号化したいが、鍵管理の運用負荷は最小にしたい。最も簡単な方法はどれですか？',
    choices: [
      'A. SSE-S3 (Amazon S3マネージドキーによるサーバーサイド暗号化)を有効にする',
      'B. クライアント側で独自に暗号化してからアップロードする',
      'C. 暗号化しない',
      'D. EBSボリュームに保存する',
    ],
    correctIndex: 0,
    explanation: 'SSE-S3は、Amazonが管理する鍵でオブジェクトをサーバーサイド暗号化する方式で、鍵のローテーションや管理をAWSに任せられ、運用負荷が最小です（現在は既定で有効）。',
    reference: `${D}/AmazonS3/latest/userguide/UsingServerSideEncryption.html`,
    questionEn: 'You want to encrypt sensitive data at rest in S3 with minimal key-management overhead. What is the simplest method?',
    choicesEn: [
      'A. Enable SSE-S3 (server-side encryption with Amazon S3-managed keys)',
      'B. Encrypt on the client before upload',
      'C. Do not encrypt',
      'D. Store it on an EBS volume',
    ],
    explanationEn: 'SSE-S3 encrypts objects server-side using AWS-managed keys, letting AWS handle key rotation and management with minimal operational overhead (now enabled by default).',
  },
  {
    question: 'マイクロサービス間のイベント駆動連携で、複数のサービスへイベントをルーティングし、SaaSイベントも扱いたい。最適なサービスはどれですか？',
    choices: [
      'A. Amazon EventBridge',
      'B. Amazon SQS標準キュー',
      'C. AWS Direct Connect',
      'D. Amazon Kinesis Data Streams',
    ],
    correctIndex: 0,
    explanation: 'Amazon EventBridge は、AWSサービス、カスタムアプリ、SaaSからのイベントをルールでフィルタ・ルーティングできるサーバーレスイベントバスで、疎結合なイベント駆動アーキテクチャに適します。',
    reference: `${D}/eventbridge/latest/userguide/eb-what-is.html`,
    questionEn: 'For event-driven integration among microservices, you need to route events to multiple targets and also handle SaaS events. Which service is best?',
    choicesEn: [
      'A. Amazon EventBridge',
      'B. Amazon SQS standard queue',
      'C. AWS Direct Connect',
      'D. Amazon Kinesis Data Streams',
    ],
    explanationEn: 'Amazon EventBridge is a serverless event bus that filters and routes events from AWS services, custom apps, and SaaS via rules, ideal for loosely coupled event-driven architectures.',
  },
  {
    question: 'RESTful APIを公開し、認証・スロットリング・キャッシュを備えたマネージドなフロントドアを構築したい。バックエンドはLambdaです。最適なサービスはどれですか？',
    choices: [
      'A. Amazon API Gateway',
      'B. Elastic Load Balancing (Classic)',
      'C. Amazon CloudFront単体',
      'D. AWS AppConfig',
    ],
    correctIndex: 0,
    explanation: 'Amazon API Gateway は、REST/HTTP/WebSocket APIを作成・公開・管理でき、認証、スロットリング、キャッシュ、Lambda統合を提供するフルマネージドサービスです。',
    reference: `${D}/apigateway/latest/developerguide/welcome.html`,
    questionEn: 'You want to expose a RESTful API with a managed front door offering authentication, throttling, and caching, backed by Lambda. Which service is best?',
    choicesEn: [
      'A. Amazon API Gateway',
      'B. Elastic Load Balancing (Classic)',
      'C. Amazon CloudFront alone',
      'D. AWS AppConfig',
    ],
    explanationEn: 'Amazon API Gateway is a fully managed service to create, publish, and manage REST/HTTP/WebSocket APIs with authentication, throttling, caching, and Lambda integration.',
  },
  {
    question: 'アプリケーションのトレース情報を収集し、マイクロサービス間のボトルネックやエラーを可視化・分析したい。どのサービスを使いますか？',
    choices: [
      'A. AWS X-Ray',
      'B. AWS CloudTrail',
      'C. Amazon Macie',
      'D. AWS Config',
    ],
    correctIndex: 0,
    explanation: 'AWS X-Ray は、リクエストがマイクロサービスを通過する経路をトレースし、レイテンシーやエラーのボトルネックを可視化・分析できる分散トレーシングサービスです。',
    reference: `${D}/xray/latest/devguide/aws-xray.html`,
    questionEn: 'You want to collect trace information and visualize and analyze bottlenecks and errors across microservices. Which service do you use?',
    choicesEn: [
      'A. AWS X-Ray',
      'B. AWS CloudTrail',
      'C. Amazon Macie',
      'D. AWS Config',
    ],
    explanationEn: 'AWS X-Ray is a distributed tracing service that traces the path of requests through microservices, visualizing and analyzing latency and error bottlenecks.',
  },
  {
    question: '複数リージョンのユーザーに、各リージョンでの低レイテンシーな読み取りと、アクティブ-アクティブな書き込みを提供する必要があるNoSQLワークロードに最適なのはどれですか？',
    choices: [
      'A. DynamoDBグローバルテーブル',
      'B. 単一リージョンのRDS',
      'C. S3クロスリージョンレプリケーション',
      'D. ElastiCache単体',
    ],
    correctIndex: 0,
    explanation: 'DynamoDBグローバルテーブルは、複数リージョンにレプリケートされたマルチアクティブなテーブルを提供し、各リージョンでの低レイテンシー読み書きとリージョン間の自動レプリケーションを実現します。既定はマルチリージョン結果整合性(MREC)で、リージョンをまたいだ強整合性の読み取りが必要な場合は MRSC を選びます。',
    reference: `${D}/amazondynamodb/latest/developerguide/GlobalTables.html`,
    questionEn: 'Which is best for a NoSQL workload that needs low-latency reads and active-active writes in each of multiple Regions?',
    choicesEn: [
      'A. DynamoDB global tables',
      'B. Single-Region RDS',
      'C. S3 cross-region replication',
      'D. ElastiCache alone',
    ],
    explanationEn: 'DynamoDB global tables provide a multi-active table replicated across Regions, enabling low-latency reads/writes in each Region with automatic cross-Region replication. The default is multi-Region eventual consistency (MREC); choose MRSC if you need strongly consistent reads across Regions.',
  },
  {
    question: 'CI/CDパイプラインを構築し、ソース→ビルド→デプロイを自動化したい。ビルドを担うマネージドサービスはどれですか？',
    choices: [
      'A. AWS CodeBuild',
      'B. AWS CodeCommit',
      'C. AWS CodeDeploy',
      'D. AWS CodePipeline',
    ],
    correctIndex: 0,
    explanation: 'AWS CodeBuild は、ソースコードのコンパイル、テスト実行、成果物パッケージングを行うフルマネージドのビルドサービスです。CodePipeline が全体を、CodeDeploy がデプロイを担います。',
    reference: `${D}/codebuild/latest/userguide/welcome.html`,
    questionEn: 'You build a CI/CD pipeline to automate source, build, and deploy. Which managed service performs the build?',
    choicesEn: [
      'A. AWS CodeBuild',
      'B. AWS CodeCommit',
      'C. AWS CodeDeploy',
      'D. AWS CodePipeline',
    ],
    explanationEn: 'AWS CodeBuild is a fully managed build service that compiles source, runs tests, and packages artifacts. CodePipeline orchestrates the whole flow and CodeDeploy handles deployment.',
  },
  {
    question: 'ストリーミングデータ(クリックストリーム等)をリアルタイムに取り込み、複数のコンシューマーで処理したい。最適なサービスはどれですか？',
    choices: [
      'A. Amazon Kinesis Data Streams',
      'B. Amazon SQS FIFOキュー',
      'C. Amazon RDS',
      'D. AWS Glue',
    ],
    correctIndex: 0,
    explanation: 'Amazon Kinesis Data Streams は、大量のストリーミングデータをリアルタイムに取り込み、複数のコンシューマーアプリで並行処理できるサービスです。順序保持とリプレイが可能です。',
    reference: `${D}/streams/latest/dev/introduction.html`,
    questionEn: 'You want to ingest streaming data (e.g., clickstream) in real time and process it with multiple consumers. Which service is best?',
    choicesEn: [
      'A. Amazon Kinesis Data Streams',
      'B. Amazon SQS FIFO queue',
      'C. Amazon RDS',
      'D. AWS Glue',
    ],
    explanationEn: 'Amazon Kinesis Data Streams ingests large volumes of streaming data in real time and lets multiple consumer applications process it in parallel, with ordering and replay.',
  },
  {
    question: 'Lambda関数がVPC内のRDSにアクセスする必要があります。正しい設定はどれですか？',
    choices: [
      'A. LambdaをVPCに接続し、サブネットとセキュリティグループを指定する',
      'B. RDSをインターネットに公開する',
      'C. Lambdaは常にVPC外なので接続できない',
      'D. NATゲートウェイをRDSに直接アタッチする',
    ],
    correctIndex: 0,
    explanation: 'Lambda関数をVPCに接続（サブネットとセキュリティグループを指定）することで、VPC内のRDSなどのプライベートリソースへ安全にアクセスできます。',
    reference: `${D}/lambda/latest/dg/configuration-vpc.html`,
    questionEn: 'A Lambda function must access an RDS instance inside a VPC. Which is the correct configuration?',
    choicesEn: [
      'A. Connect Lambda to the VPC, specifying subnets and security groups',
      'B. Expose RDS to the internet',
      'C. Lambda is always outside a VPC, so it cannot connect',
      'D. Attach a NAT gateway directly to RDS',
    ],
    explanationEn: 'By connecting the Lambda function to the VPC (specifying subnets and security groups), it can securely access private resources such as RDS inside the VPC.',
  },
  {
    question: 'S3にアップロードされたオブジェクトをトリガーに、自動でサムネイル生成処理を実行したい。最もサーバーレスな構成はどれですか？',
    choices: [
      'A. S3イベント通知でLambda関数を起動する',
      'B. EC2で定期的にバケットをポーリングする',
      'C. 手動でスクリプトを実行する',
      'D. RDSトリガーを使う',
    ],
    correctIndex: 0,
    explanation: 'S3のイベント通知（s3:ObjectCreated）でLambda関数を直接起動すると、オブジェクトのアップロードをトリガーにサーバーレスで処理を実行できます。',
    reference: `${D}/AmazonS3/latest/userguide/NotificationHowTo.html`,
    questionEn: 'You want to automatically generate thumbnails when objects are uploaded to S3. Which is the most serverless design?',
    choicesEn: [
      'A. Trigger a Lambda function via S3 event notifications',
      'B. Poll the bucket periodically from EC2',
      'C. Run a script manually',
      'D. Use an RDS trigger',
    ],
    explanationEn: 'Triggering a Lambda function directly from S3 event notifications (s3:ObjectCreated) runs processing serverlessly on object upload.',
  },
  {
    question: 'ある企業がRDS for MySQLの読み取り負荷が高く、レポート用の重いクエリが本番に影響しています。運用負荷を抑えつつ読み取りをスケールする方法はどれですか？',
    choices: [
      'A. リードレプリカを作成し、読み取り/レポートクエリをそこへ向ける',
      'B. インスタンスを毎回再起動する',
      'C. スタンバイが1つのマルチAZ DBインスタンス配置に変更するだけで解決する',
      'D. テーブルをすべて削除する',
    ],
    correctIndex: 0,
    explanation: 'RDSのリードレプリカを作成して読み取り/レポートクエリを分離すると、プライマリの書き込み性能を維持しながら読み取りをスケールできます。スタンバイが1つのマルチAZ DBインスタンス配置は可用性のためのもので、スタンバイは読み取りに使えません（読み取り可能なスタンバイを2つ持つマルチAZ DBクラスター配置は別の構成です）。',
    reference: `${D}/AmazonRDS/latest/UserGuide/USER_ReadRepl.html`,
    questionEn: 'RDS for MySQL has high read load, and heavy reporting queries affect production. How can you scale reads with low operational effort?',
    choicesEn: [
      'A. Create a read replica and direct read/reporting queries to it',
      'B. Restart the instance each time',
      'C. Rely only on a Multi-AZ DB instance deployment (one standby)',
      'D. Delete all tables',
    ],
    explanationEn: 'Creating an RDS read replica and offloading read/reporting queries scales reads while preserving primary write performance. A Multi-AZ DB instance deployment (one standby) is for availability, and its standby cannot serve reads; a Multi-AZ DB cluster deployment, with two readable standbys, is a different option.',
  },
  {
    question: 'CloudFrontで配信するコンテンツを、特定のS3バケットからのみ、CloudFront経由でのアクセスに限定したい。適切な仕組みはどれですか？',
    choices: [
      'A. Origin Access Control (OAC) を使い、バケットへの直接アクセスをブロックする',
      'B. バケットを完全公開する',
      'C. IAMユーザーのキーをHTMLに埋め込む',
      'D. 署名なしで誰でもアクセス可能にする',
    ],
    correctIndex: 0,
    explanation: 'Origin Access Control (OAC) を使うと、S3オリジンへのアクセスをCloudFront経由に限定し、バケットへの直接アクセスをブロックできます（従来のOAIの後継）。',
    reference: `${D}/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html`,
    questionEn: 'You want content served by CloudFront to be accessible only via CloudFront from a specific S3 bucket. Which mechanism is appropriate?',
    choicesEn: [
      'A. Use Origin Access Control (OAC) and block direct access to the bucket',
      'B. Make the bucket fully public',
      'C. Embed IAM user keys in the HTML',
      'D. Allow anyone to access it without signing',
    ],
    explanationEn: 'Origin Access Control (OAC) restricts access to the S3 origin to CloudFront only and blocks direct bucket access (the successor to the legacy OAI).',
  },
  {
    question: 'デプロイ済みアプリの環境変数や機能フラグを、再デプロイなしで動的に変更・配信したい。どのサービスが適していますか？',
    choices: [
      'A. AWS AppConfig (Systems Manager)',
      'B. Amazon S3のみ',
      'C. Amazon Route 53',
      'D. AWS CloudTrail',
    ],
    correctIndex: 0,
    explanation: 'AWS AppConfig は、機能フラグや設定を検証付きで安全に配信し、再デプロイなしで動的に変更できるようにするサービスで、ロールアウトの安全性を高めます。',
    reference: `${D}/appconfig/latest/userguide/what-is-appconfig.html`,
    questionEn: 'You want to change and distribute environment variables and feature flags for a deployed app dynamically without redeploying. Which service fits?',
    choicesEn: [
      'A. AWS AppConfig (Systems Manager)',
      'B. Amazon S3 only',
      'C. Amazon Route 53',
      'D. AWS CloudTrail',
    ],
    explanationEn: 'AWS AppConfig safely deploys feature flags and configuration with validation and lets you change them dynamically without redeploying, improving rollout safety.',
  },
  {
    question: 'ALBの背後にあるEC2ターゲットの一部が不健全になっても、ユーザーへ影響を出したくありません。ALBが自動的に行うのはどれですか？',
    choices: [
      'A. ヘルスチェックに失敗したターゲットへのルーティングを停止する',
      'B. すべてのターゲットを再起動する',
      'C. リージョンを切り替える',
      'D. データベースをフェイルオーバーする',
    ],
    correctIndex: 0,
    explanation: 'Application Load Balancer はターゲットのヘルスチェックを継続的に行い、失敗したターゲットへのトラフィックを自動的に停止して、健全なターゲットのみにルーティングします。',
    reference: `${D}/elasticloadbalancing/latest/application/target-group-health-checks.html`,
    questionEn: 'Some EC2 targets behind an ALB become unhealthy and you do not want users to be affected. What does the ALB do automatically?',
    choicesEn: [
      'A. Stop routing to targets that fail health checks',
      'B. Restart all targets',
      'C. Switch Regions',
      'D. Fail over the database',
    ],
    explanationEn: 'An Application Load Balancer continuously health-checks targets and automatically stops sending traffic to failed targets, routing only to healthy ones.',
  },
  {
    question: '大量の小さなファイルを分析用に定期的にETL処理したい。サーバーレスでスキーマ検出とETLジョブを実行できるサービスはどれですか？',
    choices: [
      'A. AWS Glue',
      'B. Amazon EC2',
      'C. Amazon Route 53',
      'D. AWS Shield',
    ],
    correctIndex: 0,
    explanation: 'AWS Glue は、データカタログによるスキーマ検出とサーバーレスなETLジョブ実行を提供するフルマネージドサービスで、分析パイプラインの構築を簡素化します。',
    reference: `${D}/glue/latest/dg/what-is-glue.html`,
    questionEn: 'You want to periodically ETL many small files for analytics, serverlessly, with schema discovery and ETL jobs. Which service fits?',
    choicesEn: [
      'A. AWS Glue',
      'B. Amazon EC2',
      'C. Amazon Route 53',
      'D. AWS Shield',
    ],
    explanationEn: 'AWS Glue is a fully managed service providing a data catalog for schema discovery and serverless ETL jobs, simplifying analytics pipeline construction.',
  },
  {
    question: 'アプリケーションが一時的にAWSサービスの認証情報を必要とします。IAMロールを引き受けて一時的な認証情報を発行するサービスはどれですか？',
    choices: [
      'A. AWS STS (Security Token Service)',
      'B. AWS KMS',
      'C. Amazon Cognito Identity Pools のみ',
      'D. AWS Secrets Manager',
    ],
    correctIndex: 0,
    explanation: 'AWS STS は、IAMロールを引き受ける(AssumeRole)ことで、限定的な権限を持つ一時的なセキュリティ認証情報を発行します。長期キーを配布せずに済むため安全です。',
    reference: `${D}/IAM/latest/UserGuide/id_credentials_temp.html`,
    questionEn: 'An application temporarily needs credentials for AWS services. Which service issues temporary credentials by assuming an IAM role?',
    choicesEn: [
      'A. AWS STS (Security Token Service)',
      'B. AWS KMS',
      'C. Amazon Cognito Identity Pools only',
      'D. AWS Secrets Manager',
    ],
    explanationEn: 'AWS STS issues temporary security credentials with scoped permissions by assuming an IAM role (AssumeRole), which is safer because no long-term keys are distributed.',
  },
  {
    question: 'Webアプリのユーザー認証（サインアップ/サインイン）を最小の実装で提供したい。ユーザーディレクトリとトークン発行を担うサービスはどれですか？',
    choices: [
      'A. Amazon Cognito ユーザープール',
      'B. AWS IAM ユーザー',
      'C. Amazon RDS',
      'D. AWS Directory Service のみ',
    ],
    correctIndex: 0,
    explanation: 'Amazon Cognito ユーザープールは、アプリのユーザーのサインアップ/サインイン、ユーザーディレクトリ、JWTトークン発行を提供するマネージドの認証サービスです。',
    reference: `${D}/cognito/latest/developerguide/cognito-user-identity-pools.html`,
    questionEn: 'You want to provide user authentication (sign-up/sign-in) for a web app with minimal implementation. Which service handles the user directory and token issuance?',
    choicesEn: [
      'A. Amazon Cognito user pools',
      'B. AWS IAM users',
      'C. Amazon RDS',
      'D. AWS Directory Service only',
    ],
    explanationEn: 'Amazon Cognito user pools provide managed sign-up/sign-in, a user directory, and JWT token issuance for application users.',
  },
  {
    question: 'DynamoDBで、直近に更新された項目を別システムへリアルタイムに連携したい。どの機能を使いますか？',
    choices: [
      'A. DynamoDB Streams',
      'B. DynamoDB TTL',
      'C. グローバルセカンダリインデックスのみ',
      'D. DAXのみ',
    ],
    correctIndex: 0,
    explanation: 'DynamoDB Streams は、テーブルの項目レベルの変更を時系列で記録し、Lambdaなどでリアルタイムに処理・連携できるようにします。',
    reference: `${D}/amazondynamodb/latest/developerguide/Streams.html`,
    questionEn: 'You want to propagate recently updated DynamoDB items to another system in real time. Which feature do you use?',
    choicesEn: [
      'A. DynamoDB Streams',
      'B. DynamoDB TTL',
      'C. Global secondary index only',
      'D. DAX only',
    ],
    explanationEn: 'DynamoDB Streams captures item-level changes to a table in time order and lets you process and integrate them in real time with services such as Lambda.',
  },
  {
    question: 'コスト最適化のため、開発環境のEC2を夜間・週末に自動停止/起動したい。運用負荷を抑えて実現する方法はどれですか？',
    choices: [
      'A. EventBridgeスケジュールでLambdaまたはSystems Manager Automationを実行する',
      'B. 毎回手動で停止する',
      'C. インスタンスを削除して作り直す',
      'D. 無料利用枠に切り替える',
    ],
    correctIndex: 0,
    explanation: 'EventBridge Scheduler でLambdaやSystems Manager Automationを起動し、EC2を自動停止/起動すると、非稼働時間のコストを削減できます。',
    reference: `${D}/lambda/latest/dg/with-eventbridge-scheduler.html`,
    questionEn: 'For cost optimization, you want to auto-stop/start dev EC2 instances nights and weekends. How do you achieve this with low operational effort?',
    choicesEn: [
      'A. Run Lambda or Systems Manager Automation on an EventBridge schedule',
      'B. Stop them manually every time',
      'C. Delete and recreate the instances',
      'D. Switch to the free tier',
    ],
    explanationEn: 'Using EventBridge Scheduler to trigger Lambda or Systems Manager Automation to stop/start EC2 reduces costs during idle hours.',
  },
  {
    question: '複数のEC2インスタンスに共通の設定ファイルやスクリプトを安全に配布・管理したい。追加コストなしで機密でない設定値を保存できるのはどれですか？',
    choices: [
      'A. AWS Systems Manager Parameter Store (標準パラメータ)',
      'B. Amazon S3の公開バケット',
      'C. EC2のuser-dataにハードコード',
      'D. RDSのテーブル',
    ],
    correctIndex: 0,
    explanation: 'Systems Manager Parameter Store の標準パラメータは、設定値やシークレット参照を階層的に保存・取得でき、標準パラメータは追加コストなしで利用できます。',
    reference: `${D}/systems-manager/latest/userguide/systems-manager-parameter-store.html`,
    questionEn: 'You want to securely distribute and manage common config files and scripts for multiple EC2 instances, storing non-sensitive values at no extra cost. Which fits?',
    choicesEn: [
      'A. AWS Systems Manager Parameter Store (standard parameters)',
      'B. A public S3 bucket',
      'C. Hardcode in EC2 user-data',
      'D. An RDS table',
    ],
    explanationEn: 'Systems Manager Parameter Store standard parameters store and retrieve configuration values and secret references hierarchically, and standard parameters are available at no additional charge.',
  },
  {
    question: '本番デプロイのリスクを下げるため、新バージョンを少数のユーザーに段階的に公開し、問題があれば自動でロールバックしたい。Lambdaで使えるデプロイ手法はどれですか？',
    choices: [
      'A. CodeDeployのカナリア/リニアなトラフィックシフト',
      'B. すべてのトラフィックを一度に切り替える',
      'C. 手動でエイリアスを削除する',
      'D. リージョンを変更する',
    ],
    correctIndex: 0,
    explanation: 'AWS CodeDeploy は、Lambdaのエイリアスに対してカナリアやリニアのトラフィックシフトを行い、CloudWatchアラームに基づいて自動ロールバックできるため、安全な段階的デプロイが可能です。',
    reference: `${D}/codedeploy/latest/userguide/deployment-configurations.html`,
    questionEn: 'To reduce production deployment risk, you want to gradually expose a new Lambda version to a few users and auto-rollback on problems. Which deployment method fits?',
    choicesEn: [
      'A. CodeDeploy canary/linear traffic shifting',
      'B. Switch all traffic at once',
      'C. Manually delete the alias',
      'D. Change the Region',
    ],
    explanationEn: 'AWS CodeDeploy performs canary or linear traffic shifting on a Lambda alias and can automatically roll back based on CloudWatch alarms, enabling safe gradual deployments.',
  },
  {
    question: '複数のアカウント・VPCを相互接続し、スケーラブルにルーティングを一元管理したい。最適なサービスはどれですか？',
    choices: [
      'A. AWS Transit Gateway',
      'B. VPCピアリングのフルメッシュ',
      'C. AWS Direct Connectのみ',
      'D. Amazon CloudFront',
    ],
    correctIndex: 0,
    explanation: 'AWS Transit Gateway は、多数のVPCやオンプレミス接続をハブとして一元的にルーティングでき、VPCピアリングのフルメッシュより運用がシンプルでスケーラブルです。',
    reference: `${D}/vpc/latest/tgw/what-is-transit-gateway.html`,
    questionEn: 'You want to interconnect many accounts/VPCs and centrally manage routing at scale. Which service is best?',
    choicesEn: [
      'A. AWS Transit Gateway',
      'B. A full mesh of VPC peering',
      'C. AWS Direct Connect only',
      'D. Amazon CloudFront',
    ],
    explanationEn: 'AWS Transit Gateway acts as a hub to centrally route many VPCs and on-premises connections, and is simpler to operate and more scalable than a full mesh of VPC peering.',
  },
  {
    question: 'S3バケット内の重要データを誤削除や上書きから守りたい。どの機能を有効にしますか？',
    choices: [
      'A. S3バージョニング',
      'B. S3静的ウェブホスティング',
      'C. S3 Transfer Acceleration',
      'D. S3イベント通知',
    ],
    correctIndex: 0,
    explanation: 'S3バージョニングを有効にすると、オブジェクトの複数バージョンを保持し、誤った上書きや削除から以前のバージョンを復元できます。',
    reference: `${D}/AmazonS3/latest/userguide/Versioning.html`,
    questionEn: 'You want to protect important data in an S3 bucket from accidental deletion or overwrite. Which feature do you enable?',
    choicesEn: [
      'A. S3 Versioning',
      'B. S3 static website hosting',
      'C. S3 Transfer Acceleration',
      'D. S3 event notifications',
    ],
    explanationEn: 'Enabling S3 Versioning keeps multiple versions of an object, letting you restore previous versions after accidental overwrite or deletion.',
  },
  {
    question: 'アプリのMLモデル推論を、事前学習済みモデルで画像分類として組み込みたいが、MLの専門知識は限られています。最小の労力で始められるのはどれですか？',
    choices: [
      'A. Amazon Rekognition のラベル検出APIを使う',
      'B. SageMaker AIでモデルを一から学習する',
      'C. EC2上に独自の学習基盤を構築する',
      'D. Redshiftで推論する',
    ],
    correctIndex: 0,
    explanation: 'Amazon Rekognition は事前学習済みのマネージドAIサービスで、画像のラベル検出などをAPI呼び出しだけで利用でき、ML専門知識が限られていても最小の労力で組み込めます。',
    reference: `${D}/rekognition/latest/dg/labels.html`,
    questionEn: 'You want to add image classification using a pre-trained model, but ML expertise is limited. What lets you start with the least effort?',
    choicesEn: [
      'A. Use the Amazon Rekognition label detection API',
      'B. Train a model from scratch in SageMaker AI',
      'C. Build your own training platform on EC2',
      'D. Do inference in Redshift',
    ],
    explanationEn: 'Amazon Rekognition is a pre-trained managed AI service that provides image label detection via simple API calls, letting you integrate with minimal effort even with limited ML expertise.',
  },
  {
    question: 'SageMaker AIで学習したモデルを、リアルタイムに低レイテンシーで推論提供したい。どの方法を使いますか？',
    choices: [
      'A. SageMaker リアルタイム推論エンドポイントをデプロイする',
      'B. モデルをS3に置くだけ',
      'C. モデルをメールで送る',
      'D. RDSに保存する',
    ],
    correctIndex: 0,
    explanation: 'SageMaker AI のリアルタイム推論エンドポイントは、学習済みモデルをホストし、低レイテンシーの同期推論をHTTPS経由で提供します。バッチ推論には Batch Transform を使います。',
    reference: `${D}/sagemaker/latest/dg/realtime-endpoints.html`,
    questionEn: 'You want to serve a model trained in SageMaker AI for real-time, low-latency inference. Which method do you use?',
    choicesEn: [
      'A. Deploy a SageMaker real-time inference endpoint',
      'B. Just put the model in S3',
      'C. Email the model',
      'D. Store it in RDS',
    ],
    explanationEn: 'SageMaker AI real-time inference endpoints host a trained model and provide low-latency synchronous inference over HTTPS. Use Batch Transform for batch inference.',
  },
  {
    question: 'MLのデータ前処理で、欠損値の補完やカテゴリ変数のエンコーディングを指す用語はどれですか？',
    choices: [
      'A. 特徴量エンジニアリング (Feature Engineering)',
      'B. ハイパーパラメータチューニング',
      'C. モデルデプロイ',
      'D. A/Bテスト',
    ],
    correctIndex: 0,
    explanation: '特徴量エンジニアリングは、生データを機械学習に適した特徴量へ変換するプロセスで、欠損値補完、スケーリング、カテゴリ変数のエンコーディングなどを含みます。',
    reference: `${D}/sagemaker/latest/dg/data-wrangler-transform.html`,
    questionEn: 'In ML data preprocessing, which term refers to imputing missing values and encoding categorical variables?',
    choicesEn: [
      'A. Feature engineering',
      'B. Hyperparameter tuning',
      'C. Model deployment',
      'D. A/B testing',
    ],
    explanationEn: 'Feature engineering transforms raw data into features suitable for machine learning, including imputing missing values, scaling, and encoding categorical variables.',
  },
  {
    question: '分類モデルが訓練データでは高精度だがテストデータで精度が大きく落ちます。この現象と一般的な対策の組み合わせはどれですか？',
    choices: [
      'A. 過学習(オーバーフィッティング); 正則化やデータ追加で緩和',
      'B. 未学習(アンダーフィッティング); 特徴量を削減',
      'C. データリーク; モデルを大きくする',
      'D. 正常; 対策不要',
    ],
    correctIndex: 0,
    explanation: '訓練精度は高いが汎化性能が低いのは過学習(オーバーフィッティング)です。正則化、データ拡張、より多くの訓練データ、モデルの単純化などで緩和します。',
    reference: `${D}/machine-learning/latest/dg/model-fit-underfitting-vs-overfitting.html`,
    questionEn: 'A classification model has high accuracy on training data but drops sharply on test data. Which is the phenomenon and a common remedy?',
    choicesEn: [
      'A. Overfitting; mitigate with regularization or more data',
      'B. Underfitting; reduce features',
      'C. Data leakage; make the model bigger',
      'D. Normal; no action needed',
    ],
    explanationEn: 'High training accuracy with poor generalization is overfitting. Remedies include regularization, data augmentation, more training data, and simplifying the model.',
  },
  {
    question: '分析用に、S3のデータレイクからペタバイト級データを高速に集計するレポートを日次で生成したい。最適なサービスはどれですか？',
    choices: [
      'A. Amazon Redshift (Spectrum含む)',
      'B. Amazon SQS',
      'C. AWS Lambda単体で全件処理',
      'D. Amazon Route 53',
    ],
    correctIndex: 0,
    explanation: 'Amazon Redshift は大規模データの集計・分析に最適化されたデータウェアハウスで、Redshift Spectrum を使えばS3上のデータも直接クエリできます。',
    reference: `${D}/redshift/latest/dg/c-using-spectrum.html`,
    questionEn: 'You want to generate daily reports aggregating petabyte-scale data from an S3 data lake quickly. Which service is best?',
    choicesEn: [
      'A. Amazon Redshift (including Spectrum)',
      'B. Amazon SQS',
      'C. Process everything with Lambda alone',
      'D. Amazon Route 53',
    ],
    explanationEn: 'Amazon Redshift is a data warehouse optimized for large-scale aggregation and analytics, and Redshift Spectrum lets you query data directly in S3.',
  },
  {
    question: 'データエンジニアリングで、ストリーミングデータをほぼリアルタイムにS3やRedshiftへロードするフルマネージドな配信サービスはどれですか？',
    choices: [
      'A. Amazon Data Firehose',
      'B. Amazon SQS',
      'C. AWS Batch',
      'D. Amazon EFS',
    ],
    correctIndex: 0,
    explanation: 'Amazon Data Firehose (旧 Kinesis Data Firehose) は、ストリーミングデータをバッファ・変換して S3、Redshift、OpenSearch などへ自動配信するフルマネージドなサービスです。',
    reference: `${D}/firehose/latest/dev/what-is-this-service.html`,
    questionEn: 'In data engineering, which fully managed delivery service loads streaming data into S3 or Redshift in near real time?',
    choicesEn: [
      'A. Amazon Data Firehose',
      'B. Amazon SQS',
      'C. AWS Batch',
      'D. Amazon EFS',
    ],
    explanationEn: 'Amazon Data Firehose (formerly Kinesis Data Firehose) is a fully managed service that buffers, transforms, and automatically delivers streaming data to destinations such as S3, Redshift, and OpenSearch.',
  },
  {
    question: 'RDSのバックアップから特定の時点にデータベースを復元したい。追加設定なしで既定で使えるRDSの機能はどれですか？',
    choices: [
      'A. 自動バックアップとポイントインタイムリカバリ',
      'B. S3バージョニング',
      'C. EBSスナップショットのみ',
      'D. CloudFrontキャッシュ',
    ],
    correctIndex: 0,
    explanation: 'RDSの自動バックアップは、日次スナップショットとトランザクションログを保持し、保持期間内の任意の時点(ポイントインタイム)へ復元できます。',
    reference: `${D}/AmazonRDS/latest/UserGuide/USER_PIT.html`,
    questionEn: 'You want to restore an RDS database to a specific point in time. Which built-in RDS feature enables this?',
    choicesEn: [
      'A. Automated backups and point-in-time recovery',
      'B. S3 Versioning',
      'C. EBS snapshots only',
      'D. CloudFront caching',
    ],
    explanationEn: 'RDS automated backups retain daily snapshots and transaction logs, allowing restore to any point in time within the retention window.',
  },
  {
    question: 'グローバルな読み書きスループットが高く、リレーショナルながらクラウドネイティブな高可用DBが必要です。ストレージが自動で拡張しマルチAZ耐障害性を持つのはどれですか？',
    choices: [
      'A. Amazon Aurora',
      'B. 自前でEC2上に構築したMySQL',
      'C. Amazon DynamoDB',
      'D. Amazon ElastiCache',
    ],
    correctIndex: 0,
    explanation: 'Amazon Aurora は、MySQL/PostgreSQL互換のクラウドネイティブなリレーショナルDBで、ストレージが自動拡張し、複数AZに6重にレプリケートされる高可用・高性能なアーキテクチャを持ちます。',
    reference: `${D}/AmazonRDS/latest/AuroraUserGuide/CHAP_AuroraOverview.html`,
    questionEn: 'You need a cloud-native, highly available relational DB with high global throughput, auto-scaling storage, and Multi-AZ fault tolerance. Which is it?',
    choicesEn: [
      'A. Amazon Aurora',
      'B. Self-managed MySQL on EC2',
      'C. Amazon DynamoDB',
      'D. Amazon ElastiCache',
    ],
    explanationEn: 'Amazon Aurora is a MySQL/PostgreSQL-compatible cloud-native relational DB with auto-scaling storage and a highly available architecture that replicates data six ways across multiple AZs.',
  },
  {
    question: '複数のマイクロサービスをコンテナで動かし、Kubernetesの標準的なエコシステムをそのまま活用したい。マネージドなコントロールプレーンを提供するのはどれですか？',
    choices: [
      'A. Amazon EKS',
      'B. Amazon EC2のみ',
      'C. AWS Lambda',
      'D. Amazon Lightsail',
    ],
    correctIndex: 0,
    explanation: 'Amazon EKS は、マネージドなKubernetesコントロールプレーンを提供し、標準のKubernetesツールやエコシステムをそのまま利用できます。',
    reference: `${D}/eks/latest/userguide/what-is-eks.html`,
    questionEn: 'You want to run microservices in containers and use the standard Kubernetes ecosystem as-is, with a managed control plane. Which service is it?',
    choicesEn: [
      'A. Amazon EKS',
      'B. Amazon EC2 only',
      'C. AWS Lambda',
      'D. Amazon Lightsail',
    ],
    explanationEn: 'Amazon EKS provides a managed Kubernetes control plane and lets you use standard Kubernetes tooling and the ecosystem as-is.',
  },
  {
    question: 'コンプライアンス上、S3オブジェクトを一定期間、削除・上書き不可(WORM)で保持する必要があります。どの機能を使いますか？',
    choices: [
      'A. S3 Object Lock',
      'B. S3ライフサイクル削除',
      'C. S3 Transfer Acceleration',
      'D. S3イベント通知',
    ],
    correctIndex: 0,
    explanation: 'S3 Object Lock は、WORM(Write Once Read Many)モデルでオブジェクトを保持期間中は削除・上書き不可にでき、コンプライアンス要件を満たすのに役立ちます。',
    reference: `${D}/AmazonS3/latest/userguide/object-lock.html`,
    questionEn: 'For compliance, you must retain S3 objects as non-deletable/non-overwritable (WORM) for a period. Which feature do you use?',
    choicesEn: [
      'A. S3 Object Lock',
      'B. S3 lifecycle deletion',
      'C. S3 Transfer Acceleration',
      'D. S3 event notifications',
    ],
    explanationEn: 'S3 Object Lock enforces a WORM (Write Once Read Many) model, making objects non-deletable and non-overwritable during a retention period to help meet compliance requirements.',
  },
  {
    question: 'VPC内のEC2がインターネットに出ずにS3へアクセスし、データ転送料とセキュリティを最適化したい。どの機能を使いますか？',
    choices: [
      'A. S3用のゲートウェイVPCエンドポイント',
      'B. NATゲートウェイ経由でインターネットに出る',
      'C. パブリックIPを付与する',
      'D. Direct Connect',
    ],
    correctIndex: 0,
    explanation: 'S3用のゲートウェイVPCエンドポイントを使うと、トラフィックがAWSネットワーク内に留まり、インターネットゲートウェイやNATを経由せずにS3へプライベートにアクセスできます。',
    reference: `${D}/vpc/latest/privatelink/vpc-endpoints-s3.html`,
    questionEn: 'You want EC2 in a VPC to access S3 without going to the internet, optimizing data transfer cost and security. Which feature do you use?',
    choicesEn: [
      'A. A gateway VPC endpoint for S3',
      'B. Go out to the internet via a NAT gateway',
      'C. Assign a public IP',
      'D. Direct Connect',
    ],
    explanationEn: 'A gateway VPC endpoint for S3 keeps traffic within the AWS network, accessing S3 privately without an internet gateway or NAT.',
  },
  {
    question: 'ある企業がDRリージョンで、データベースのレプリケーションなどデータ層だけを常時稼働させています。アプリケーションサーバーは停止状態で用意しておき、災害時に起動してスケールアウトします。どのDR戦略に該当しますか？',
    choices: [
      'A. パイロットライト',
      'B. バックアップ&リストアのみ',
      'C. マルチサイトアクティブ/アクティブ',
      'D. ウォームスタンバイ',
    ],
    correctIndex: 0,
    explanation: 'パイロットライトは、コアシステム(例: DB)だけを最小構成で常時稼働させ、災害時にその他のリソースを迅速に起動・スケールする、コストとRTOのバランスがよいDR戦略です。ウォームスタンバイは、縮小版の環境が常に稼働していて、すぐにトラフィックを処理できる点が異なります。',
    reference: `${D}/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html`,
    questionEn: 'In its DR Region, a company keeps only the data layer (such as database replication) always on. Application servers are provisioned but switched off, to be turned on and scaled out when a disaster occurs. Which DR strategy is this?',
    choicesEn: [
      'A. Pilot light',
      'B. Backup and restore only',
      'C. Multi-site active/active',
      'D. Warm standby',
    ],
    explanationEn: 'Pilot light keeps only core systems (e.g., the database) running minimally and rapidly launches and scales the rest on disaster, balancing cost and RTO well. Warm standby differs in that a scaled-down but fully functional environment is always running and can handle traffic immediately.',
  },
  {
    question: 'アプリケーションのデプロイで、環境をまるごと新バージョンで並行構築し、問題なければ一括で切り替え、問題があれば即座に戻したい。この手法はどれですか？',
    choices: [
      'A. Blue/Greenデプロイ',
      'B. インプレースデプロイ',
      'C. ローリング再起動',
      'D. 手動SSHデプロイ',
    ],
    correctIndex: 0,
    explanation: 'Blue/Greenデプロイは、新バージョン(Green)を別環境に構築し、検証後にトラフィックを切り替え、問題があれば旧環境(Blue)へ即座にロールバックできる手法です。',
    reference: `${D}/whitepapers/latest/blue-green-deployments/welcome.html`,
    questionEn: 'For deployment, you want to build a full new-version environment in parallel, switch all at once if healthy, and revert instantly on problems. Which method is this?',
    choicesEn: [
      'A. Blue/Green deployment',
      'B. In-place deployment',
      'C. Rolling restart',
      'D. Manual SSH deployment',
    ],
    explanationEn: 'Blue/Green deployment builds the new version (Green) in a separate environment, switches traffic after validation, and can instantly roll back to the old (Blue) on problems.',
  },
  {
    question: 'セキュリティグループとネットワークACL(NACL)の違いとして正しいものはどれですか？',
    choices: [
      'A. セキュリティグループはステートフル、NACLはステートレス',
      'B. どちらもステートレス',
      'C. セキュリティグループはサブネット単位、NACLはインスタンス単位',
      'D. NACLは拒否ルールを持てない',
    ],
    correctIndex: 0,
    explanation: 'セキュリティグループはインスタンス単位でステートフル(戻りトラフィックは自動許可)、NACLはサブネット単位でステートレス(戻りも明示的に許可が必要)です。NACLは拒否ルールも設定できます。',
    reference: `${D}/vpc/latest/userguide/infrastructure-security.html`,
    questionEn: 'Which correctly states a difference between security groups and network ACLs (NACLs)?',
    choicesEn: [
      'A. Security groups are stateful; NACLs are stateless',
      'B. Both are stateless',
      'C. Security groups are per-subnet; NACLs are per-instance',
      'D. NACLs cannot have deny rules',
    ],
    explanationEn: 'Security groups are per-instance and stateful (return traffic is automatically allowed); NACLs are per-subnet and stateless (return traffic must be explicitly allowed). NACLs can also have deny rules.',
  },
  {
    question: '長時間実行される画像変換処理を、ピーク時に数千の並列ジョブとして効率的に実行したい。ジョブのキューイングとコンピューティングのプロビジョニングを管理するサービスはどれですか？',
    choices: [
      'A. AWS Batch',
      'B. Amazon SNS',
      'C. Amazon Route 53',
      'D. AWS Config',
    ],
    correctIndex: 0,
    explanation: 'AWS Batch は、バッチジョブのキューイングとスケジューリングを行い、ジョブ要件に応じてコンピューティングリソース(EC2/Fargate/Spot)を自動的にプロビジョニング・スケールします。',
    reference: `${D}/batch/latest/userguide/what-is-batch.html`,
    questionEn: 'You want to efficiently run long image-conversion tasks as thousands of parallel jobs at peak. Which service manages job queuing and compute provisioning?',
    choicesEn: [
      'A. AWS Batch',
      'B. Amazon SNS',
      'C. Amazon Route 53',
      'D. AWS Config',
    ],
    explanationEn: 'AWS Batch queues and schedules batch jobs and automatically provisions and scales compute resources (EC2/Fargate/Spot) based on job requirements.',
  },
  {
    question: 'モバイル/Webアプリから直接、一時的で限定的な権限でAWSリソース(例: 特定S3プレフィックス)へアクセスさせたい。どのサービスの組み合わせが適切ですか？',
    choices: [
      'A. Amazon Cognito Identity Pools でIAMロールの一時認証情報を発行する',
      'B. IAMユーザーのアクセスキーをアプリに埋め込む',
      'C. ルートユーザーのキーを配布する',
      'D. S3バケットを完全公開する',
    ],
    correctIndex: 0,
    explanation: 'Amazon Cognito Identity Pools(フェデレーテッドID)は、認証済みユーザーにIAMロールを介した一時的な認証情報を発行し、最小権限でAWSリソースへ直接アクセスさせられます。',
    reference: `${D}/cognito/latest/developerguide/cognito-identity.html`,
    questionEn: 'You want a mobile/web app to access AWS resources (e.g., a specific S3 prefix) directly with temporary, scoped permissions. Which combination fits?',
    choicesEn: [
      'A. Use Amazon Cognito Identity Pools to issue temporary IAM role credentials',
      'B. Embed IAM user access keys in the app',
      'C. Distribute root user keys',
      'D. Make the S3 bucket fully public',
    ],
    explanationEn: 'Amazon Cognito Identity Pools (federated identities) issue temporary credentials via an IAM role to authenticated users, letting them access AWS resources directly with least privilege.',
  },
  {
    question: 'CloudWatchアラームがしきい値を超えたときに、Auto Scalingでスケールアウトさせたい。アラームのアクションとして設定するのはどれですか？',
    choices: [
      'A. Auto Scalingポリシーを実行するアクション',
      'B. インスタンスを削除する',
      'C. リージョンを変更する',
      'D. バケットを作成する',
    ],
    correctIndex: 0,
    explanation: 'CloudWatchアラームは、しきい値超過時にAuto Scalingポリシーを実行するアクションをトリガーでき、これによりメトリクスに応じた自動スケールアウト/インが実現します。',
    reference: `${D}/autoscaling/ec2/userguide/as-scaling-simple-step.html`,
    questionEn: 'You want Auto Scaling to scale out when a CloudWatch alarm exceeds a threshold. What do you configure as the alarm action?',
    choicesEn: [
      'A. An action that executes an Auto Scaling policy',
      'B. Delete instances',
      'C. Change the Region',
      'D. Create a bucket',
    ],
    explanationEn: 'A CloudWatch alarm can trigger an action that executes an Auto Scaling policy when a threshold is breached, enabling automatic scale-out/in based on metrics.',
  },
  {
    question: 'DynamoDBの読み取りが非常に高頻度で、マイクロ秒レベルの応答が必要になりました。アプリ変更を最小にして高速化する方法はどれですか？',
    choices: [
      'A. DynamoDB Accelerator (DAX) を使う',
      'B. RDSに移行する',
      'C. すべての読み取りを強整合性にする',
      'D. テーブルをS3にエクスポートする',
    ],
    correctIndex: 0,
    explanation: 'DynamoDB Accelerator (DAX) は、DynamoDB向けのフルマネージドなインメモリキャッシュで、読み取りをマイクロ秒レベルに高速化し、アプリ側の変更を最小限に抑えられます。',
    reference: `${D}/amazondynamodb/latest/developerguide/DAX.html`,
    questionEn: 'DynamoDB reads are very frequent and now require microsecond responses. How do you speed this up with minimal app changes?',
    choicesEn: [
      'A. Use DynamoDB Accelerator (DAX)',
      'B. Migrate to RDS',
      'C. Make all reads strongly consistent',
      'D. Export the table to S3',
    ],
    explanationEn: 'DynamoDB Accelerator (DAX) is a fully managed in-memory cache for DynamoDB that accelerates reads to microseconds with minimal application changes.',
  },
  {
    question: '複数リージョンにまたがるS3データを、規制対応のために別リージョンへ自動的に複製したい。どの機能を使いますか？',
    choices: [
      'A. S3クロスリージョンレプリケーション(CRR)',
      'B. S3 Transfer Acceleration',
      'C. S3 Select',
      'D. S3 Object Lambda',
    ],
    correctIndex: 0,
    explanation: 'S3クロスリージョンレプリケーション(CRR)は、バケット間でオブジェクトを別リージョンへ自動的に非同期複製し、規制対応やレイテンシー低減、DRに役立ちます。',
    reference: `${D}/AmazonS3/latest/userguide/replication.html`,
    questionEn: 'You want to automatically replicate S3 data to another Region for regulatory compliance. Which feature do you use?',
    choicesEn: [
      'A. S3 Cross-Region Replication (CRR)',
      'B. S3 Transfer Acceleration',
      'C. S3 Select',
      'D. S3 Object Lambda',
    ],
    explanationEn: 'S3 Cross-Region Replication (CRR) automatically and asynchronously replicates objects to another Region, helping with compliance, latency reduction, and DR.',
  },
  {
    question: 'アプリのエラーレートが急増した際、開発チームへ即座にSlackやEメールで通知したい。CloudWatchアラームと組み合わせる標準的な仕組みはどれですか？',
    choices: [
      'A. CloudWatchアラームからAmazon SNSトピックへ通知する',
      'B. RDSにログを書く',
      'C. S3にファイルを置く',
      'D. EC2を再起動する',
    ],
    correctIndex: 0,
    explanation: 'CloudWatchアラームのアクションにAmazon SNSトピックを設定すると、しきい値超過時にEメール、SMS、Lambda(Slack連携)などの複数チャネルへ通知を配信できます。',
    reference: `${D}/AmazonCloudWatch/latest/monitoring/US_SetupSNS.html`,
    questionEn: 'When app error rate spikes, you want to immediately notify the dev team via Slack or email. What is the standard mechanism with CloudWatch alarms?',
    choicesEn: [
      'A. Notify an Amazon SNS topic from the CloudWatch alarm',
      'B. Write logs to RDS',
      'C. Put a file in S3',
      'D. Restart EC2',
    ],
    explanationEn: 'Configuring an Amazon SNS topic as a CloudWatch alarm action delivers notifications to multiple channels such as email, SMS, and Lambda (Slack integration) when a threshold is breached.',
  },
  {
    question: 'Lambda関数の同時実行数が急増し、下流のRDSがコネクション枯渇を起こします。運用負荷を抑えつつ緩和する方法はどれですか？',
    choices: [
      'A. Lambdaの予約済み同時実行数を設定し、RDS Proxyでコネクションをプールする',
      'B. RDSを削除する',
      'C. Lambdaを無効にする',
      'D. すべてを1つの関数にまとめる',
    ],
    correctIndex: 0,
    explanation: 'Lambdaの予約済み同時実行数で並列度を制限し、RDS Proxyでデータベースコネクションをプール・再利用すると、急増するLambda呼び出しからRDSのコネクション枯渇を防げます。',
    reference: `${D}/AmazonRDS/latest/UserGuide/rds-proxy.html`,
    questionEn: 'Lambda concurrency spikes and exhausts RDS connections downstream. How do you mitigate with low operational effort?',
    choicesEn: [
      'A. Set Lambda reserved concurrency and pool connections with RDS Proxy',
      'B. Delete RDS',
      'C. Disable Lambda',
      'D. Merge everything into one function',
    ],
    explanationEn: 'Limiting parallelism with Lambda reserved concurrency and pooling/reusing database connections via RDS Proxy prevents RDS connection exhaustion from spiking Lambda invocations.',
  },
  {
    question: 'あるAPIが、認証済みユーザーごとに異なるレート制限を適用したい。API Gatewayで使える標準機能はどれですか？',
    choices: [
      'A. 使用量プラン(Usage Plans)とAPIキー',
      'B. S3バージョニング',
      'C. RDSトリガー',
      'D. CloudFrontのTTL',
    ],
    correctIndex: 0,
    explanation: 'API Gateway の使用量プランとAPIキーを使うと、クライアントごとにスロットリング（レート/バースト）とクォータを設定でき、利用者別のレート制限を実現できます。',
    reference: `${D}/apigateway/latest/developerguide/api-gateway-api-usage-plans.html`,
    questionEn: 'An API needs different rate limits per authenticated consumer. Which standard API Gateway feature enables this?',
    choicesEn: [
      'A. Usage plans and API keys',
      'B. S3 Versioning',
      'C. RDS triggers',
      'D. CloudFront TTL',
    ],
    explanationEn: 'API Gateway usage plans and API keys let you set throttling (rate/burst) and quotas per client, enabling per-consumer rate limits.',
  },
  {
    question: 'コンテナイメージを安全に保存・バージョン管理し、ECS/EKSからプルしたい。マネージドなコンテナレジストリはどれですか？',
    choices: [
      'A. Amazon ECR',
      'B. Amazon S3',
      'C. AWS CodeCommit',
      'D. Amazon EFS',
    ],
    correctIndex: 0,
    explanation: 'Amazon ECR (Elastic Container Registry) は、Dockerコンテナイメージを保存・管理・デプロイできるフルマネージドなコンテナレジストリで、ECSやEKSと統合されています。',
    reference: `${D}/AmazonECR/latest/userguide/what-is-ecr.html`,
    questionEn: 'You want to securely store and version container images and pull them from ECS/EKS. Which managed container registry fits?',
    choicesEn: [
      'A. Amazon ECR',
      'B. Amazon S3',
      'C. AWS CodeCommit',
      'D. Amazon EFS',
    ],
    explanationEn: 'Amazon ECR (Elastic Container Registry) is a fully managed container registry to store, manage, and deploy Docker container images, integrated with ECS and EKS.',
  },
  {
    question: 'あるバッチMLジョブのために、GPUを使う推論をコスト効率よく大量に実行したい。ジョブ完了後にすぐ結果を必要としない場合の推論方式はどれですか？',
    choices: [
      'A. SageMaker Batch Transform',
      'B. SageMaker リアルタイムエンドポイント',
      'C. Lambda同期呼び出し',
      'D. RDSクエリ',
    ],
    correctIndex: 0,
    explanation: 'SageMaker Batch Transform は、大量データに対するオフラインのバッチ推論を実行し、常時稼働のエンドポイントを維持せずコスト効率よく処理できます。リアルタイム性が不要な場合に適します。',
    reference: `${D}/sagemaker/latest/dg/batch-transform.html`,
    questionEn: 'For a batch ML job, you want cost-efficient large-scale inference where results are not needed immediately. Which inference method fits?',
    choicesEn: [
      'A. SageMaker Batch Transform',
      'B. SageMaker real-time endpoint',
      'C. Synchronous Lambda invocation',
      'D. RDS query',
    ],
    explanationEn: 'SageMaker Batch Transform runs offline batch inference over large datasets cost-efficiently without maintaining an always-on endpoint, ideal when real-time results are not required.',
  },
  {
    question: 'MLモデルの評価で、不均衡な分類データセット（陽性が非常に少ない）に対して、単純な「正解率(Accuracy)」が誤解を招く理由の対策として適切な指標はどれですか？',
    choices: [
      'A. 適合率(Precision)・再現率(Recall)・F1スコア',
      'B. 学習時間',
      'C. モデルサイズ',
      'D. エポック数',
    ],
    correctIndex: 0,
    explanation: '不均衡データでは正解率が高く見えても少数クラスを捉えられていないことがあります。適合率・再現率・F1スコアやAUCなどが、少数クラスの検出性能をより適切に評価します。',
    reference: `${D}/machine-learning/latest/dg/binary-classification.html`,
    questionEn: 'For evaluating an ML model on an imbalanced classification dataset (very few positives), which metrics address why plain accuracy is misleading?',
    choicesEn: [
      'A. Precision, recall, and F1 score',
      'B. Training time',
      'C. Model size',
      'D. Number of epochs',
    ],
    explanationEn: 'On imbalanced data, high accuracy can hide poor minority-class detection. Precision, recall, F1 score, and AUC better evaluate performance on the minority class.',
  },
  {
    question: 'データレイクへ様々なソースからデータを取り込み、権限管理やカタログを一元化して構築を効率化したい。どのサービスを使いますか？',
    choices: [
      'A. AWS Lake Formation',
      'B. Amazon SQS',
      'C. AWS Shield',
      'D. Amazon Polly',
    ],
    correctIndex: 0,
    explanation: 'AWS Lake Formation は、S3ベースのデータレイクの構築・管理を簡素化し、集中したアクセス許可管理やデータカタログ連携(AWS Glue)を提供します。',
    reference: `${D}/lake-formation/latest/dg/what-is-lake-formation.html`,
    questionEn: 'You want to ingest data from various sources into a data lake and centralize permissions and cataloging to streamline construction. Which service do you use?',
    choicesEn: [
      'A. AWS Lake Formation',
      'B. Amazon SQS',
      'C. AWS Shield',
      'D. Amazon Polly',
    ],
    explanationEn: 'AWS Lake Formation simplifies building and managing an S3-based data lake, providing centralized permissions management and data catalog integration (AWS Glue).',
  },
  {
    question: 'あるワークロードで、SQS標準キューを使うと稀にメッセージが重複処理されます。厳密に1回・順序保証が必要な場合の選択はどれですか？',
    choices: [
      'A. SQS FIFOキューを使う',
      'B. メッセージを暗号化する',
      'C. キューを削除する',
      'D. Lambdaのタイムアウトを延ばす',
    ],
    correctIndex: 0,
    explanation: 'SQS FIFOキューは、メッセージの順序保証(First-In-First-Out)と重複排除(Exactly-Once処理)を提供し、順序と一意性が重要なワークロードに適します。',
    reference: `${D}/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues.html`,
    questionEn: 'A workload occasionally processes duplicate messages with an SQS standard queue. What do you choose when strict once-only processing and ordering are required?',
    choicesEn: [
      'A. Use an SQS FIFO queue',
      'B. Encrypt the messages',
      'C. Delete the queue',
      'D. Increase the Lambda timeout',
    ],
    explanationEn: 'SQS FIFO queues provide ordering (First-In-First-Out) and deduplication (exactly-once processing), suitable for workloads where order and uniqueness matter.',
  },
  {
    question: 'あるアプリが世界中のユーザー向けに動的コンテンツを配信し、TLS終端とWAF保護、キャッシュを1か所で行いたい。どの構成が適切ですか？',
    choices: [
      'A. Amazon CloudFront + AWS WAF をオリジンの前段に配置する',
      'B. 各EC2にTLS証明書を手動配布する',
      'C. RDSで配信する',
      'D. S3のみで動的コンテンツを生成する',
    ],
    correctIndex: 0,
    explanation: 'CloudFront をオリジン(ALB/S3/API Gateway)の前段に置き、AWS WAF を関連付けると、エッジでのTLS終端、キャッシュ、Web攻撃の防御を一元的に行えます。',
    reference: `${D}/AmazonCloudFront/latest/DeveloperGuide/distribution-web-awswaf.html`,
    questionEn: 'An app serves dynamic content to global users and needs TLS termination, WAF protection, and caching in one place. Which setup fits?',
    choicesEn: [
      'A. Put Amazon CloudFront + AWS WAF in front of the origin',
      'B. Manually distribute TLS certs to each EC2',
      'C. Serve from RDS',
      'D. Generate dynamic content with S3 only',
    ],
    explanationEn: 'Placing CloudFront in front of the origin (ALB/S3/API Gateway) and associating AWS WAF centralizes edge TLS termination, caching, and web attack protection.',
  },
  {
    question: 'CloudFormationで作成したスタックのリソースを、意図しない更新・削除から守りたい。どの機能を使いますか？',
    choices: [
      'A. スタックポリシーとスタックの削除保護（termination protection）',
      'B. S3バージョニング',
      'C. IAMのMFA削除',
      'D. CloudFrontの署名付きURL',
    ],
    correctIndex: 0,
    explanation: 'CloudFormationのスタックポリシーは、スタック更新時に特定リソースの変更を防ぎ、削除保護(termination protection)はスタック自体の誤削除を防ぎます。',
    reference: `${D}/AWSCloudFormation/latest/UserGuide/protect-stack-resources.html`,
    questionEn: 'You want to protect resources created by a CloudFormation stack from unintended updates or deletion. Which features do you use?',
    choicesEn: [
      'A. Stack policies and stack termination protection',
      'B. S3 Versioning',
      'C. IAM MFA delete',
      'D. CloudFront signed URLs',
    ],
    explanationEn: 'CloudFormation stack policies prevent changes to specific resources during stack updates, and termination protection prevents accidental deletion of the stack itself.',
  },
  {
    question: 'あるチームが、複数のAWSアカウント全体でセキュリティグループやWAFルールなどのポリシーを一元的に適用・監査したい。どのサービスを使いますか？',
    choices: [
      'A. AWS Firewall Manager',
      'B. Amazon Inspector',
      'C. AWS Config単体',
      'D. Amazon Macie',
    ],
    correctIndex: 0,
    explanation: 'AWS Firewall Manager は、AWS Organizations 全体で WAF ルール、Shield Advanced、セキュリティグループなどのポリシーを一元的に適用・監査できるサービスです。',
    reference: `${D}/waf/latest/developerguide/fms-chapter.html`,
    questionEn: 'A team wants to centrally apply and audit policies like security groups and WAF rules across many AWS accounts. Which service do you use?',
    choicesEn: [
      'A. AWS Firewall Manager',
      'B. Amazon Inspector',
      'C. AWS Config alone',
      'D. Amazon Macie',
    ],
    explanationEn: 'AWS Firewall Manager centrally applies and audits policies such as WAF rules, Shield Advanced, and security groups across an AWS Organizations.',
  },
  {
    question: 'あるアプリで、頻繁に変わらない設定と、頻繁にアクセスされるDBクエリ結果をキャッシュしてレイテンシーを下げたい。Redis互換で永続化・レプリケーションもしたい場合の選択はどれですか？',
    choices: [
      'A. Amazon ElastiCache（Valkey / Redis OSS）',
      'B. Amazon S3',
      'C. Amazon Athena',
      'D. AWS Glue',
    ],
    correctIndex: 0,
    explanation: 'Amazon ElastiCache（Valkey / Redis OSS）は、永続化、レプリケーション、フェイルオーバーをサポートするインメモリキャッシュで、DBクエリ結果やセッションのキャッシュに広く使われます。',
    reference: `${D}/AmazonElastiCache/latest/red-ug/WhatIs.html`,
    questionEn: 'You want to cache infrequently changing config and frequently accessed DB query results to reduce latency, with Redis compatibility plus persistence and replication. Which fits?',
    choicesEn: [
      'A. Amazon ElastiCache (Valkey or Redis OSS)',
      'B. Amazon S3',
      'C. Amazon Athena',
      'D. AWS Glue',
    ],
    explanationEn: 'Amazon ElastiCache (Valkey or Redis OSS) is an in-memory cache supporting persistence, replication, and failover, widely used to cache DB query results and sessions.',
  },
  {
    question: 'ある企業がオンプレミスのファイルサーバーをAWSに接続し、オンプレのアプリからは低遅延で、クラウド側ではS3として扱いたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Storage Gateway (File Gateway)',
      'B. Amazon EFSのみ',
      'C. Amazon Snowball',
      'D. Amazon CloudFront',
    ],
    correctIndex: 0,
    explanation: 'AWS Storage Gateway の File Gateway は、オンプレからはNFS/SMBのファイル共有として見え、バックエンドではオブジェクトをS3に格納するハイブリッドストレージを提供します。',
    reference: `${D}/filegateway/latest/files3/what-is-file-s3.html`,
    questionEn: 'A company wants to connect an on-premises file server to AWS, with low latency for on-prem apps and S3 on the cloud side. Which service do you use?',
    choicesEn: [
      'A. AWS Storage Gateway (File Gateway)',
      'B. Amazon EFS only',
      'C. Amazon Snowball',
      'D. Amazon CloudFront',
    ],
    explanationEn: 'AWS Storage Gateway File Gateway presents NFS/SMB file shares on-premises while storing objects in S3 on the backend, providing hybrid storage.',
  },
  {
    question: 'あるサーバーレスAPIで、コールドスタートによる初回レイテンシーを削減したい。Lambdaで使える機能はどれですか？',
    choices: [
      'A. プロビジョニング済み同時実行(Provisioned Concurrency)',
      'B. 予約済み同時実行を0にする',
      'C. メモリを最小にする',
      'D. VPCから切り離す',
    ],
    correctIndex: 0,
    explanation: 'Lambdaのプロビジョニング済み同時実行は、初期化済みの実行環境を事前に用意しておくことで、コールドスタートによる初回レイテンシーを大幅に削減します。',
    reference: `${D}/lambda/latest/dg/provisioned-concurrency.html`,
    questionEn: 'You want to reduce first-invocation latency from cold starts in a serverless API. Which Lambda feature helps?',
    choicesEn: [
      'A. Provisioned Concurrency',
      'B. Set reserved concurrency to 0',
      'C. Minimize memory',
      'D. Detach from the VPC',
    ],
    explanationEn: 'Lambda Provisioned Concurrency keeps initialized execution environments ready in advance, significantly reducing first-invocation latency from cold starts.',
  },
  {
    question: 'あるチャットボットアプリで、自然言語の会話インターフェース（意図認識とスロット抽出）を構築したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Lex',
      'B. Amazon Polly',
      'C. Amazon Translate',
      'D. Amazon Textract',
    ],
    correctIndex: 0,
    explanation: 'Amazon Lex は、音声とテキストの会話型インターフェース(チャットボット)を構築するサービスで、意図認識(intent)とスロット抽出を提供します。',
    reference: `${D}/lexv2/latest/dg/what-is.html`,
    questionEn: 'For a chatbot app, you want to build a natural-language conversational interface (intent recognition and slot filling). Which service do you use?',
    choicesEn: [
      'A. Amazon Lex',
      'B. Amazon Polly',
      'C. Amazon Translate',
      'D. Amazon Textract',
    ],
    explanationEn: 'Amazon Lex builds conversational interfaces (chatbots) for voice and text, providing intent recognition and slot filling.',
  },
  {
    question: 'スキャンした請求書などの文書から、テキストやフォーム、表を抽出したい。どのAIサービスを使いますか？',
    choices: [
      'A. Amazon Textract',
      'B. Amazon Rekognition',
      'C. Amazon Comprehend',
      'D. Amazon Polly',
    ],
    correctIndex: 0,
    explanation: 'Amazon Textract は、スキャン文書からテキスト、フォームのキーと値、表を抽出するOCR+機械学習のサービスで、単純なOCRを超えて構造を認識します。',
    reference: `${D}/textract/latest/dg/what-is.html`,
    questionEn: 'You want to extract text, forms, and tables from scanned documents such as invoices. Which AI service do you use?',
    choicesEn: [
      'A. Amazon Textract',
      'B. Amazon Rekognition',
      'C. Amazon Comprehend',
      'D. Amazon Polly',
    ],
    explanationEn: 'Amazon Textract extracts text, form key-value pairs, and tables from scanned documents using OCR plus machine learning, recognizing structure beyond simple OCR.',
  },
];

/**
 * Professional / Specialty / Business レベルの共有問題プール。
 * 上級シナリオ問題。現状は各試験で「取得可能な最大数」を組みます（65問に満たない場合あり）。
 * 後から拡張可能です。
 */
export const PROFESSIONAL_QUESTIONS = [
  {
    question: '大規模なマルチアカウント環境で、全アカウントに対して一貫したガードレール（予防的・発見的統制）を適用しつつ、新規アカウントの発行も標準化したい。最適な組み合わせはどれですか？',
    choices: [
      'A. AWS Control Tower + AWS Organizations の SCP',
      'B. 各アカウントで手動設定',
      'C. IAMユーザーの共有',
      'D. 単一アカウントに集約',
    ],
    correctIndex: 0,
    explanation: 'AWS Control Tower はランディングゾーンを自動構築し、Organizations の SCP(予防的)と Config ルール(発見的)によるガードレールを全アカウントへ一貫適用でき、アカウント発行も標準化します。',
    reference: `${D}/controltower/latest/userguide/guardrails.html`,
    questionEn: 'In a large multi-account environment, you want consistent guardrails (preventive and detective) across all accounts plus standardized new account vending. Which combination is best?',
    choicesEn: [
      'A. AWS Control Tower + AWS Organizations SCPs',
      'B. Manual configuration in each account',
      'C. Sharing IAM users',
      'D. Consolidating into a single account',
    ],
    explanationEn: 'AWS Control Tower automatically builds a landing zone and consistently applies guardrails across accounts via Organizations SCPs (preventive) and Config rules (detective), while standardizing account vending.',
  },
  {
    question: '複数リージョンにまたがるアクティブ/アクティブなアプリで、リージョン障害時に自動的にフェイルオーバーし、ユーザー影響を最小化したい。DNSレベルの最適な設計はどれですか？',
    choices: [
      'A. Route 53 のヘルスチェック付きフェイルオーバー/レイテンシールーティング',
      'B. 単一リージョンに集約',
      'C. TTLを非常に長くする',
      'D. 静的IPをハードコード',
    ],
    correctIndex: 0,
    explanation: 'Route 53 のヘルスチェックと組み合わせたフェイルオーバー/レイテンシーベースルーティングにより、障害リージョンを検知して健全なリージョンへDNSレベルで振り分け、可用性を高められます。検知までの時間はチェック間隔(30秒または10秒)と失敗しきい値、切り替わるまでの時間はTTL(60秒以下を推奨)に左右されます。',
    reference: `${D}/Route53/latest/DeveloperGuide/dns-failover.html`,
    questionEn: 'For a multi-Region active/active app, you want to fail over automatically on a Regional failure and minimize user impact. What is the best DNS-level design?',
    choicesEn: [
      'A. Route 53 failover/latency routing with health checks',
      'B. Consolidate into a single Region',
      'C. Make TTL very long',
      'D. Hardcode static IPs',
    ],
    explanationEn: 'Route 53 failover or latency-based routing combined with health checks detects a failed Region and directs traffic to a healthy Region at the DNS level, improving availability. Detection time depends on the check interval (30 or 10 seconds) and failure threshold, and client switchover depends on the TTL (60 seconds or less is recommended).',
  },
  {
    question: '大規模な移行プロジェクトで、オンプレミスのサーバー群を最小のダウンタイムでAWSへ移行(リホスト)したい。どのサービスを使いますか？',
    choices: [
      'A. AWS Transform MGN（旧 AWS Application Migration Service）',
      'B. Amazon S3のみ',
      'C. AWS Budgets',
      'D. Amazon Polly',
    ],
    correctIndex: 0,
    explanation: 'AWS Transform MGN（旧 AWS Application Migration Service） は、継続的なブロックレベルレプリケーションでオンプレサーバーをAWSへリホストし、カットオーバー時のダウンタイムを最小化します。',
    reference: `${D}/mgn/latest/ug/what-is-application-migration-service.html`,
    questionEn: 'In a large migration, you want to rehost on-premises servers to AWS with minimal downtime. Which service do you use?',
    choicesEn: [
      'A. AWS Transform MGN (formerly AWS Application Migration Service)',
      'B. Amazon S3 only',
      'C. AWS Budgets',
      'D. Amazon Polly',
    ],
    explanationEn: 'AWS Transform MGN (formerly AWS Application Migration Service) rehosts on-premises servers to AWS using continuous block-level replication, minimizing cutover downtime.',
  },
  {
    question: 'CI/CDパイプライン全体（ソース→ビルド→テスト→デプロイ）をオーケストレーションし、承認ステージや複数環境への段階的デリバリーを構成したい。どのサービスが中心になりますか？',
    choices: [
      'A. AWS CodePipeline',
      'B. Amazon SQS',
      'C. AWS Config',
      'D. Amazon Athena',
    ],
    correctIndex: 0,
    explanation: 'AWS CodePipeline は、ソース、ビルド、テスト、デプロイの各ステージをオーケストレーションする継続的デリバリーサービスで、手動承認や複数環境への段階的リリースを構成できます。',
    reference: `${D}/codepipeline/latest/userguide/welcome.html`,
    questionEn: 'You want to orchestrate the whole CI/CD pipeline (source, build, test, deploy) with approval stages and staged delivery to multiple environments. Which service is central?',
    choicesEn: [
      'A. AWS CodePipeline',
      'B. Amazon SQS',
      'C. AWS Config',
      'D. Amazon Athena',
    ],
    explanationEn: 'AWS CodePipeline is a continuous delivery service that orchestrates source, build, test, and deploy stages and supports manual approvals and staged releases across environments.',
  },
  {
    question: 'コスト最適化のプロフェッショナルな取り組みとして、組織全体のコンピューティング支出を分析し、Savings Plansの最適な購入推奨を得たい。どのツールを使いますか？',
    choices: [
      'A. AWS Cost Explorer の Savings Plans 推奨',
      'B. Amazon Inspector',
      'C. AWS Shield',
      'D. Amazon Rekognition',
    ],
    correctIndex: 0,
    explanation: 'AWS Cost Explorer は、過去の使用状況を分析して Savings Plans やリザーブドインスタンスの購入推奨を提示し、組織全体のコンピューティングコストを最適化するのに役立ちます。',
    reference: `${D}/savingsplans/latest/userguide/sp-recommendations.html`,
    questionEn: 'As a professional cost optimization effort, you want to analyze org-wide compute spend and get optimal Savings Plans purchase recommendations. Which tool do you use?',
    choicesEn: [
      'A. AWS Cost Explorer Savings Plans recommendations',
      'B. Amazon Inspector',
      'C. AWS Shield',
      'D. Amazon Rekognition',
    ],
    explanationEn: 'AWS Cost Explorer analyzes historical usage and provides Savings Plans and Reserved Instance purchase recommendations, helping optimize org-wide compute costs.',
  },
  {
    question: 'DevOpsのプロフェッショナルとして、EC2フリート全体へのパッチ適用やコマンド実行、コンプライアンス管理を、SSHを開けずに一元管理したい。どのサービスを使いますか？',
    choices: [
      'A. AWS Systems Manager (Session Manager / Patch Manager / Run Command)',
      'B. Amazon Route 53',
      'C. Amazon SQS',
      'D. AWS Artifact',
    ],
    correctIndex: 0,
    explanation: 'AWS Systems Manager は、Session Manager(SSHなしのシェル)、Patch Manager(パッチ適用)、Run Command(一括コマンド実行)などで、フリート全体の運用とコンプライアンスを一元管理できます。',
    reference: `${D}/systems-manager/latest/userguide/what-is-systems-manager.html`,
    questionEn: 'As a DevOps professional, you want to centrally manage patching, command execution, and compliance across an EC2 fleet without opening SSH. Which service do you use?',
    choicesEn: [
      'A. AWS Systems Manager (Session Manager / Patch Manager / Run Command)',
      'B. Amazon Route 53',
      'C. Amazon SQS',
      'D. AWS Artifact',
    ],
    explanationEn: 'AWS Systems Manager centrally manages fleet operations and compliance with Session Manager (SSH-less shell), Patch Manager (patching), and Run Command (bulk command execution).',
  },
];

export const SPECIALTY_QUESTIONS = [
  {
    question: 'ネットワークのスペシャリティとして、オンプレミスとAWS間で複数のVPCへ冗長かつ高帯域な専用接続を構成したい。どの組み合わせが適切ですか？',
    choices: [
      'A. AWS Direct Connect + Direct Connect Gateway + Transit Gateway',
      'B. 単一のVPN接続のみ',
      'C. CloudFront',
      'D. S3 Transfer Acceleration',
    ],
    correctIndex: 0,
    explanation: 'Direct Connect で専用接続を確立し、Direct Connect Gateway と Transit Gateway を組み合わせると、複数リージョン・複数VPCへ冗長かつ高帯域なプライベート接続を効率的に構成できます。',
    reference: `${D}/directconnect/latest/UserGuide/direct-connect-gateways-intro.html`,
    questionEn: 'As a networking specialty, you want redundant, high-bandwidth dedicated connectivity between on-premises and multiple VPCs. Which combination is appropriate?',
    choicesEn: [
      'A. AWS Direct Connect + Direct Connect Gateway + Transit Gateway',
      'B. A single VPN connection only',
      'C. CloudFront',
      'D. S3 Transfer Acceleration',
    ],
    explanationEn: 'Establishing dedicated connectivity with Direct Connect and combining a Direct Connect Gateway with Transit Gateway efficiently provides redundant, high-bandwidth private connectivity to multiple Regions and VPCs.',
  },
  {
    question: 'セキュリティのスペシャリティとして、複数アカウントのセキュリティ検出結果(GuardDuty, Inspector等)を一元的に集約・優先順位付けしたい。どのサービスを使いますか？',
    choices: [
      'A. AWS Security Hub',
      'B. Amazon Polly',
      'C. AWS Budgets',
      'D. Amazon Athena',
    ],
    correctIndex: 0,
    explanation: 'AWS Security Hub は、GuardDuty、Inspector、Macie などの検出結果を自動的に関連付け、重要なセキュリティ問題を優先順位付けする統合サービスです。セキュリティ標準に対する自動チェックは、AWS Security Hub CSPM が担います。',
    reference: `${D}/securityhub/latest/userguide/what-is-securityhub.html`,
    questionEn: 'As a security specialty, you want to centrally aggregate and prioritize security findings (GuardDuty, Inspector, etc.) across multiple accounts. Which service do you use?',
    choicesEn: [
      'A. AWS Security Hub',
      'B. Amazon Polly',
      'C. AWS Budgets',
      'D. Amazon Athena',
    ],
    explanationEn: 'AWS Security Hub is a unified service that automatically correlates findings from GuardDuty, Inspector, Macie, and more and prioritizes critical security issues. Automated checks against security standards are performed by AWS Security Hub CSPM.',
  },
  {
    question: 'セキュリティ調査のスペシャリティとして、セキュリティ検出結果の根本原因を、関連するログやリソースの関係グラフから分析したい。どのサービスを使いますか？',
    choices: [
      'A. Amazon Detective',
      'B. Amazon Comprehend',
      'C. AWS Config単体',
      'D. Amazon SNS',
    ],
    correctIndex: 0,
    explanation: 'Amazon Detective は、VPCフローログ、CloudTrail、GuardDuty検出結果などを自動的に関連付けてグラフ化し、セキュリティインシデントの根本原因分析を支援します。',
    reference: `${D}/detective/latest/userguide/what-is-detective.html`,
    questionEn: 'As a security investigation specialty, you want to analyze the root cause of findings from related logs and a relationship graph. Which service do you use?',
    choicesEn: [
      'A. Amazon Detective',
      'B. Amazon Comprehend',
      'C. AWS Config alone',
      'D. Amazon SNS',
    ],
    explanationEn: 'Amazon Detective automatically correlates and graphs VPC Flow Logs, CloudTrail, and GuardDuty findings to support root-cause analysis of security incidents.',
  },
  {
    question: 'ネットワークのスペシャリティとして、VPC内のトラフィックをミラーリングして侵入検知や分析ツールへ送りたい。どの機能を使いますか？',
    choices: [
      'A. VPC Traffic Mirroring',
      'B. S3イベント通知',
      'C. CloudFrontログ',
      'D. Route 53 Resolver',
    ],
    correctIndex: 0,
    explanation: 'VPC Traffic Mirroring は、ENIのネットワークトラフィックをコピーして監視・分析アプライアンス(IDS等)へ転送でき、詳細なパケットレベルの検査を可能にします。',
    reference: `${D}/vpc/latest/mirroring/what-is-traffic-mirroring.html`,
    questionEn: 'As a networking specialty, you want to mirror VPC traffic to intrusion-detection or analysis tools. Which feature do you use?',
    choicesEn: [
      'A. VPC Traffic Mirroring',
      'B. S3 event notifications',
      'C. CloudFront logs',
      'D. Route 53 Resolver',
    ],
    explanationEn: 'VPC Traffic Mirroring copies network traffic from an ENI to monitoring/analysis appliances (such as an IDS), enabling detailed packet-level inspection.',
  },
];

export const BUSINESS_QUESTIONS = [
  {
    question: 'ビジネス視点で、生成AIアプリを社内の顧客対応に導入する際、まず評価すべき責任あるAI(Responsible AI)の観点として適切なものはどれですか？',
    choices: [
      'A. 公平性、説明可能性、プライバシー、安全性などの観点で評価する',
      'B. モデルのパラメータ数だけを比較する',
      'C. GPUの価格だけを見る',
      'D. 何も評価しない',
    ],
    correctIndex: 0,
    explanation: '責任あるAIでは、公平性(バイアス)、説明可能性、堅牢性、プライバシー、安全性、透明性などの観点で評価します。AWSはこれらを支援するツール(例: Amazon Bedrock Evaluations、Amazon Bedrock Guardrails)を提供します。',
    reference: `${D}/bedrock/latest/userguide/guardrails.html`,
    questionEn: 'From a business perspective, when adopting a generative AI app for internal customer support, which responsible-AI aspects should you evaluate first?',
    choicesEn: [
      'A. Evaluate fairness, explainability, privacy, safety, and similar aspects',
      'B. Compare only the number of model parameters',
      'C. Look only at GPU prices',
      'D. Evaluate nothing',
    ],
    explanationEn: 'Responsible AI evaluates aspects such as fairness (bias), explainability, robustness, privacy, safety, and transparency. AWS provides tools to support this (e.g., Amazon Bedrock Evaluations and Amazon Bedrock Guardrails).',
  },
  {
    question: 'ビジネスとして、生成AIの導入価値を測る際に最も適切な初期アプローチはどれですか？',
    choices: [
      'A. 明確なユースケースとKPIを定め、小さく実証(PoC)してから拡大する',
      'B. 全社システムを一度に置き換える',
      'C. KPIを定めずに導入する',
      'D. コストを一切考慮しない',
    ],
    correctIndex: 0,
    explanation: '生成AIの導入は、明確なユースケースと測定可能なKPIを設定し、小規模なPoCで価値とリスクを検証してから段階的に拡大するのが、ビジネス価値を最大化する定石です。',
    reference: `${D}/bedrock/latest/userguide/what-is-bedrock.html`,
    questionEn: 'As a business, what is the most appropriate initial approach to measure the value of adopting generative AI?',
    choicesEn: [
      'A. Define clear use cases and KPIs, prove it small (PoC), then scale',
      'B. Replace all company systems at once',
      'C. Adopt without defining KPIs',
      'D. Ignore cost entirely',
    ],
    explanationEn: 'The standard way to maximize business value from generative AI is to define clear use cases and measurable KPIs, validate value and risk with a small PoC, then scale gradually.',
  },
  {
    question: 'ビジネスとして、基盤モデルの利用コストを予測・管理する際に重要な、生成AI特有のコスト要因はどれですか？',
    choices: [
      'A. 入力・出力のトークン数（および呼び出し回数）',
      'B. アカウント数',
      'C. IAMユーザー数',
      'D. S3バケット名の長さ',
    ],
    correctIndex: 0,
    explanation: '多くの基盤モデルは、処理する入力・出力のトークン数に基づいて課金されます。したがって、プロンプト設計や呼び出し回数がコストに直結し、コスト管理の要点になります。',
    reference: `${D}/bedrock/latest/userguide/what-is-bedrock.html`,
    questionEn: 'As a business, which generative-AI-specific cost driver is important when forecasting and managing foundation model usage costs?',
    choicesEn: [
      'A. The number of input/output tokens (and number of invocations)',
      'B. The number of accounts',
      'C. The number of IAM users',
      'D. The length of S3 bucket names',
    ],
    explanationEn: 'Many foundation models are billed based on the number of input and output tokens processed, so prompt design and invocation counts directly drive cost and are central to cost management.',
  },
];

/**
 * 試験レベル名 → 問題プールのマッピング。
 * getExamLevel(examId) は 'Foundational' | 'Associate' | 'Professional' | 'Specialty' | 'Business' を返す。
 */
const LEVEL_POOLS = {
  Foundational: FOUNDATIONAL_QUESTIONS,
  Associate: ASSOCIATE_QUESTIONS,
  Professional: PROFESSIONAL_QUESTIONS,
  Specialty: SPECIALTY_QUESTIONS,
  Business: BUSINESS_QUESTIONS,
};

/**
 * 文字列を決定的な整数シードへ変換する（FNV-1a）。daily-challenge.js と同じ方式。
 * @param {string} str
 * @returns {number} 32bit 符号なし整数
 */
function stringToSeed(str) {
  let h = 2166136261 >>> 0; // FNV-1a offset basis
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * mulberry32: 小さく決定的な擬似乱数生成器。daily-challenge.js と同じ実装。
 * @param {number} seed
 * @returns {() => number} 0以上1未満の擬似乱数を返す関数
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * プールの問題を指定 locale のレンダラー形状へ正規化する。
 * en フィールドが欠落している場合は ja フィールドにフォールバックする。
 * 出典 URL は解説末尾に追記して、buildMockQuizSystemPrompt の出典可視化と整合させる。
 * 選択肢は rand で並べ替える（バンク上の正解位置は A に偏っているため）。
 * @param {object} q
 * @param {string} locale
 * @param {() => number} rand
 * @returns {{ question: string, choices: string[], correctIndex: number, explanation: string }}
 */
function localizeQuestion(q, locale, rand) {
  // ja: 日本語 / en: 英語 / その他: コンテンツ・オーバーレイ翻訳 → 英語（js/localeContent.js）
  const baseExplanation = localizedField(q, 'explanation', locale);
  // ja / en は従来どおりの URL、その他のロケールは AWS ドキュメントのロケールパスへ。
  const refUrl = locale === 'ja' || locale === 'en' ? q.reference : localizeAwsDocsUrl(q.reference, locale);
  const ref = q.reference ? `\n\n${localizedValue(REFERENCE_LABEL, locale)}: ${refUrl}` : '';
  const { choices, correctIndex } = shuffleChoices(localizedField(q, 'choices', locale) || [], q.correctIndex, rand);
  return {
    question: localizedField(q, 'question', locale),
    choices,
    correctIndex,
    explanation: `${baseExplanation}${ref}`,
  };
}

/**
 * 指定した試験レベルに対応する静的問題プールを返す。
 * @param {string} level
 * @returns {Array<object>}
 */
export function getPoolForLevel(level) {
  return LEVEL_POOLS[level] || ASSOCIATE_QUESTIONS;
}

/**
 * APIキー不要の本番形式模擬試験用に、静的バンクから決定的に問題を返す。
 *
 * examId から試験レベルを解決し（js/quiz.js の getExamLevel を再利用）、そのレベルの
 * 共有プールから決定的にシャッフルした問題を count 件返します。count はプールサイズで
 * クランプされます。AI プロバイダーや API キーは一切不要な、純粋・同期・副作用なしの関数です。
 *
 * @param {string} examId 対象の試験ID（例: 'clf-c02', 'saa-c03'）
 * @param {number} [count=65] 返す問題数（プールサイズ上限でクランプ）
 * @param {{ locale?: string, seed?: string|number }} [opts]
 * @returns {Array<{ question: string, choices: string[], correctIndex: number, explanation: string }>}
 */
export function getOfflineExamQuestions(examId, count = 65, opts = {}) {
  const locale = opts.locale || 'ja';
  const level = getExamLevel(examId);
  const pool = getPoolForLevel(level);
  const total = pool.length;
  const n = Math.max(0, Math.min(Number(count) || 0, total));
  if (n === 0) return [];

  // シードは、明示指定があればそれを、なければ examId + level を用いて決定的にする。
  // UI は受験のたびに違うシードを渡す（同じ並びを覚えてしまわないように）。
  const seedSource = opts.seed != null ? String(opts.seed) : `${examId || ''}::${level}`;
  const rand = mulberry32(stringToSeed(seedSource));

  // インデックス配列を決定的にシャッフル(Fisher-Yates)し、先頭 n 件を選ぶ。
  const indices = pool.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = indices[i];
    indices[i] = indices[j];
    indices[j] = tmp;
  }

  return indices.slice(0, n).map((idx) => localizeQuestion(pool[idx], locale, rand));
}

/**
 * 指定した試験でオフライン模擬試験に利用できる問題数（プールサイズ）を返す。
 * UI ラベルで実際の出題数を正直に表示するために使う。
 * @param {string} examId
 * @returns {number}
 */
export function getOfflineExamPoolSize(examId) {
  return getPoolForLevel(getExamLevel(examId)).length;
}

/**
 * オフライン模擬試験の実際の規模を返す。
 *
 * プールが本番の問題数に足りない試験（Professional / Specialty / Business）では、本番の制限時間を
 * そのまま使うと 6 問に 180 分のようになる。1 問あたりの時間が本番と同じになるよう、分単位に切り上げて縮める。
 *
 * @param {string} examId
 * @returns {{ questionCount: number, timeLimitMin: number, isFullLength: boolean }}
 */
export function getOfflineExamPlan(examId) {
  const official = EXAM_MOCK_CONFIG[examId] || { questionCount: 65, timeLimitMin: 130 };
  const questionCount = Math.min(official.questionCount, getOfflineExamPoolSize(examId));
  return {
    questionCount,
    timeLimitMin: Math.ceil((official.timeLimitMin * questionCount) / official.questionCount),
    isFullLength: questionCount === official.questionCount,
  };
}
