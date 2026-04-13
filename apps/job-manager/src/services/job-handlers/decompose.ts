import { updateQuestStatus } from '~/repos/quests.repo';
import type { JobHandler, JobContext } from './types';
import {
  buildQuestSection,
  buildRepoSection,
  buildWaypointsSection,
  buildConversationSection,
  buildToolGuide,
  buildExplorationStep,
} from './prompt-builder';

const buildDecomposeInstruction = (context: JobContext): string => {
  const hasRepos = context.repos.length > 0;

  return `
## 指示
以下の課題を、1タスク = 1 PR（100行以下の変更）の粒度でサブタスクに細分化し、MCPツールを使ってWaypointとして登録してください。

${context.quest.description ? '' : ''}${context.instruction ? `### 追加指示\n${context.instruction}\n` : ''}
### Waypoint作成の要件
- create_waypoint ツールで各サブタスクをWaypointとして作成してください。
- categories は複数指定可能です。変更対象に応じて適切な分類を選んでください。
- summary はコードを含めず、このサブタスクで何を達成するかを簡潔に記述してください。
- detail は具体的な変更コード（擬似コードでも可）を含め、作業のイメージが掴めるように記述してください。${hasRepos ? '（変更対象のファイルパスを含めてください）' : ''}
- prompt はこのサブタスクをClaude Codeに実装させるためのプロンプト案を記述してください。

### 依存関係
サブタスク間にコード変更以外の作業（デプロイ、データ移行、手動確認、テスト実行、レビューなど）が必要な場合は、create_dependency ツールで依存関係を作成してください。
例: DBスキーマ変更の後にデプロイが必要な場合、バックエンド変更後にフロントエンドが依存する場合のデプロイ、既存データの変換が必要な場合など。`;
};

const buildPrompt = (context: JobContext): string => {
  const sections = [
    buildQuestSection(context),
    buildRepoSection(context),
    buildWaypointsSection(context.waypoints),
    buildConversationSection(context.planningMessages),
    buildExplorationStep(context),
    buildToolGuide(),
    buildDecomposeInstruction(context),
  ];

  return sections.filter(Boolean).join('\n');
};

const onComplete = async (context: JobContext): Promise<void> => {
  await updateQuestStatus(context.quest.id, 'decomposed');
};

export const decomposeHandler: JobHandler = {
  buildPrompt,
  onComplete,
};
