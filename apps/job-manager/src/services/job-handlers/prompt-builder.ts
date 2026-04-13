import type { Waypoint, QuestPlanningMessage } from '@expedition/shared';
import type { JobContext } from './types';

export const buildQuestSection = (context: JobContext): string => {
  const lines = [`## Quest`, `タイトル: ${context.quest.title}`];
  if (context.quest.description) {
    lines.push(`説明: ${context.quest.description}`);
  }
  return lines.join('\n');
};

export const buildRepoSection = (context: JobContext): string => {
  if (context.repos.length === 0) return '';

  const repoList = context.repos
    .map((r) => `- ${r.name}: ${r.path}`)
    .join('\n');

  return `\n## 対象リポジトリ\n${repoList}`;
};

export const buildWaypointsSection = (waypoints: Waypoint[]): string => {
  if (waypoints.length === 0) return '';

  const items = waypoints
    .map((w, i) => {
      const parts = [`${i + 1}. ${w.title}`];
      if (w.summary) parts.push(`   概要: ${w.summary}`);
      if (w.categories.length > 0)
        parts.push(`   カテゴリ: ${w.categories.join(', ')}`);
      parts.push(`   ステータス: ${w.status}`);
      return parts.join('\n');
    })
    .join('\n');

  return `\n## 現在のWaypoint一覧\n${items}`;
};

export const buildConversationSection = (
  messages: QuestPlanningMessage[]
): string => {
  // content が存在するメッセージのみ（assistant の content は DB に
  // 保存されないため user メッセージが中心）
  const withContent = messages.filter((m) => m.content);
  if (withContent.length === 0) return '';

  const lines = withContent.map((m) => `[${m.role}]: ${m.content}`);
  return `\n## これまでの会話\n${lines.join('\n')}`;
};

export const buildToolGuide = (): string => `
## 利用可能なツール
Waypointを変更する必要がある場合は、以下のMCPツールを使って直接変更してください。テキストで提案するだけでなく、実際にツールを呼び出してください。

- list_waypoints: 現在のWaypoint一覧を取得
- create_waypoint: 新しいWaypointを作成（title, summary?, detail?, prompt?, categories?）
- update_waypoint: Waypointを更新（waypointId, title?, summary?, status?, detail?, prompt?, sortOrder?, categories?）
- delete_waypoint: Waypointを削除（waypointId）
- delete_all_waypoints: Quest配下のWaypointを全削除
- create_dependency: Waypoint間の依存関係を作成（fromWaypointId, toWaypointId, type?, label?）
  - type: "data_migration" | "deployment" | "test" | "manual" | "review"`;

export const buildExplorationStep = (context: JobContext): string => {
  if (context.repos.length === 0) return '';

  return `
## 手順
1. まず、対象リポジトリのコードベースを調査してください。
   - ディレクトリ構造の把握（Glob）と主要ファイルの確認（Read）に留めてください。
   - ファイルの中身を深く読み込む必要はありません。構造と命名から推測してください。
   - 調査は最小限にとどめ、素早くサブタスク分解に進んでください。
2. 調査結果に基づき、具体的で実行可能なサブタスクに分解してください。
   - 各サブタスクで変更が必要なファイルやモジュールを特定してください。
   - 既存のコードパターンやアーキテクチャに整合するタスク分割にしてください。`;
};
