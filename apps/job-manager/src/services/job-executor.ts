import type { JobStreamDone, Quest } from '@expedition/shared';
import { runClaude, getJob, getJobEmitter } from './claude-runner';
import { updateQuestStatus } from '~/repos/quests.repo';
import { findTerritoryById } from '~/repos/territories.repo';
import {
  insertQuestPlanningJob,
  updateQuestPlanningJobStatus,
} from '~/repos/quest-planning-jobs.repo';
import {
  countQuestPlanningMessages,
  findQuestPlanningMessagesByQuestId,
  insertQuestPlanningMessage,
} from '~/repos/quest-planning-messages.repo';
import { findWaypointsByQuestId } from '~/repos/waypoints.repo';
import { getHandler } from './job-handlers';
import type { RepoInfo } from './job-handlers/types';
import { registerActivityLog } from './activity-log';

export const executeJob = async (
  jobType: string,
  quest: Quest,
  instruction?: string
): Promise<{ jobId: string }> => {
  const handler = getHandler(jobType);

  // 全 territory のパスを解決（コード調査用）
  const repos: RepoInfo[] = (
    await Promise.all(quest.territoryIds.map((id) => findTerritoryById(id)))
  )
    .filter((t): t is NonNullable<typeof t> => t !== undefined)
    .map((t) => ({ name: t.name, path: t.path }));

  const [waypoints, planningMessages] = await Promise.all([
    findWaypointsByQuestId(quest.id),
    findQuestPlanningMessagesByQuestId(quest.id),
  ]);

  const context = { quest, instruction, repos, waypoints, planningMessages };

  if (jobType === 'decompose') {
    await updateQuestStatus(quest.id, 'decomposing');
  }

  const prompt = handler.buildPrompt(context);
  const cwd = repos[0]?.path;
  const maxBudgetUsd = jobType === 'decompose' ? 1.5 : undefined;
  const disallowedTools = jobType === 'decompose' ? ['Agent'] : undefined;
  const job = await runClaude({
    prompt,
    cwd,
    maxBudgetUsd,
    disallowedTools,
    questId: quest.id,
  });

  // end ハンドラは DB 操作より先に登録する
  // （高速に失敗した場合のレースコンディション防止）
  const emitter = getJobEmitter(job.id);
  let planningJobId: number | undefined;

  if (emitter) {
    emitter.on('stream', (event: JobStreamDone) => {
      if (event.type !== 'done') return;
      if (planningJobId === undefined) return;
      updateQuestPlanningJobStatus(planningJobId, event.status, {
        exitCode: event.exitCode,
        durationMs: event.durationMs,
        costUsd:
          event.costUsd !== null && event.costUsd !== undefined
            ? String(event.costUsd)
            : null,
      }).catch((err: unknown) => {
        console.error(
          `Failed to update planning job status for ${planningJobId}:`,
          err
        );
      });
    });

    emitter.on('end', () => {
      const completedJob = getJob(job.id);
      if (!completedJob) return;

      if (completedJob.status === 'completed') {
        handler.onComplete(context, completedJob.stdout).catch((err) => {
          console.error(`onComplete failed for job ${job.id}:`, err);
        });
      } else if (
        jobType === 'decompose' &&
        (completedJob.status === 'failed' ||
          completedJob.status === 'cancelled')
      ) {
        // stdout に出力があれば waypoint の救出を試みる
        // （予算超過・タイムアウトでも JSON 出力済みの場合がある）
        // onComplete 内の catch で parse 失敗時は draft にフォールバックする
        if (completedJob.stdout.trim()) {
          handler.onComplete(context, completedJob.stdout).catch((err) => {
            console.error(
              `onComplete (salvage) failed for job ${job.id}:`,
              err
            );
          });
        } else {
          updateQuestStatus(quest.id, 'draft').catch((err: unknown) => {
            console.error(`Failed to reset quest status for ${quest.id}:`, err);
          });
        }
      }
    });
  }

  // DB にジョブレコードを作成（runtimeJobId でストリーム復元可能にする）
  const planningJob = await insertQuestPlanningJob({
    questId: quest.id,
    runtimeJobId: job.id,
    jobType,
    prompt,
  });
  planningJobId = planningJob.id;

  // アクティビティログの紐付け
  registerActivityLog(job.id, planningJob.id);

  // 会話メッセージを保存（user → assistant の順）
  const msgCount = await countQuestPlanningMessages(quest.id);
  const userText = instruction ?? prompt;
  await insertQuestPlanningMessage({
    questId: quest.id,
    role: 'user',
    content: userText,
    sortOrder: msgCount,
  });
  await insertQuestPlanningMessage({
    questId: quest.id,
    role: 'assistant',
    planningJobId: planningJob.id,
    sortOrder: msgCount + 1,
  });

  // DB 操作中にジョブが完了していた場合のフォールバック
  const currentJob = getJob(job.id);
  if (
    currentJob &&
    currentJob.status !== 'running' &&
    currentJob.status !== 'queued'
  ) {
    // stream ハンドラが planningJobId 未設定で空振りした分を補完
    updateQuestPlanningJobStatus(planningJob.id, currentJob.status, {
      exitCode: currentJob.exitCode,
    }).catch((err: unknown) => {
      console.error(
        `Failed to update planning job status (fallback) for ${planningJob.id}:`,
        err
      );
    });
  }

  return { jobId: job.id };
};
