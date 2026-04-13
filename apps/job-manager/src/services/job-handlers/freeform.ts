import type { JobHandler, JobContext } from './types';
import {
  buildQuestSection,
  buildRepoSection,
  buildWaypointsSection,
  buildConversationSection,
  buildToolGuide,
} from './prompt-builder';

const buildPrompt = (context: JobContext): string => {
  if (!context.instruction) {
    throw new Error('freeform job requires an instruction');
  }

  const sections = [
    buildQuestSection(context),
    buildRepoSection(context),
    buildWaypointsSection(context.waypoints),
    buildConversationSection(context.planningMessages),
    buildToolGuide(),
    `\n## ユーザーの指示\n${context.instruction}`,
  ];

  return sections.filter(Boolean).join('\n');
};

const onComplete = async (): Promise<void> => {
  // freeform はストリーミング表示のみ。結果処理なし。
};

export const freeformHandler: JobHandler = {
  buildPrompt,
  onComplete,
};
