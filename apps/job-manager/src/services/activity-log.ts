import { appendFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import type { JobStreamEvent } from '@expedition/shared';

/** ログファイルの保存先ディレクトリ */
const LOG_DIR = join(process.cwd(), 'data', 'activity-logs');

/** runtimeJobId → planningJobId のマッピング */
const aliasMap = new Map<string, number>();

/** ジョブごとの書き込みキュー（順序保証用） */
const writeQueues = new Map<string, Promise<void>>();

const logPath = (planningJobId: number): string =>
  join(LOG_DIR, `quest_planning_jobs_${planningJobId}.log`);

const formatTimestamp = (): string => new Date().toISOString();

const formatEvent = (event: JobStreamEvent): string => {
  const ts = formatTimestamp();
  switch (event.type) {
    case 'block_start':
      if (event.blockType === 'tool_use' && event.toolName) {
        return `${ts} [start] tool_use: ${event.toolName}`;
      }
      return `${ts} [start] ${event.blockType}`;
    case 'block_delta':
      if (event.blockType === 'tool_use') return '';
      if (event.text && event.text.length > 100) {
        return `${ts} [delta] ${event.blockType}: ${event.text.slice(0, 100)}...`;
      }
      return `${ts} [delta] ${event.blockType}: ${event.text ?? ''}`;
    case 'block_stop':
      if (event.status) {
        return `${ts} [stop] ${event.status}`;
      }
      return `${ts} [stop]`;
    case 'done':
      return `${ts} [done] ${event.status} (${event.durationMs ? `${(event.durationMs / 1000).toFixed(1)}s` : '?'}, $${event.costUsd ?? '?'})`;
    case 'error':
      return `${ts} [error] ${event.message}`;
    default:
      return `${ts} [unknown] ${JSON.stringify(event)}`;
  }
};

const enqueueWrite = (planningJobId: number, line: string): void => {
  const key = String(planningJobId);
  const prev = writeQueues.get(key) ?? Promise.resolve();
  const next = prev.then(async () => {
    const filePath = logPath(planningJobId);
    await mkdir(dirname(filePath), { recursive: true });
    await appendFile(filePath, line + '\n', 'utf-8');
  });
  writeQueues.set(
    key,
    next.catch(() => {})
  );
};

/** runtimeJobId と planningJobId を紐付ける */
export const registerActivityLog = (
  runtimeJobId: string,
  planningJobId: number
): void => {
  aliasMap.set(runtimeJobId, planningJobId);
  enqueueWrite(
    planningJobId,
    `${formatTimestamp()} [registered] runtimeJobId=${runtimeJobId}`
  );
};

/** ストリームイベントをアクティビティログに書き出す */
export const appendActivityLog = (
  runtimeJobId: string,
  event: JobStreamEvent
): void => {
  const planningJobId = aliasMap.get(runtimeJobId);
  if (planningJobId === undefined) return;

  const line = formatEvent(event);
  if (!line) return;

  enqueueWrite(planningJobId, line);
};

/** 任意のタグ付きログ行をアクティビティログに書き出す */
export const appendTaggedLog = (
  runtimeJobId: string,
  tag: string,
  message: string
): void => {
  const planningJobId = aliasMap.get(runtimeJobId);
  if (planningJobId === undefined) return;

  const line = `${formatTimestamp()} [${tag}] ${message}`;
  enqueueWrite(planningJobId, line);
};

/** マッピングを解除する */
export const unregisterActivityLog = (runtimeJobId: string): void => {
  aliasMap.delete(runtimeJobId);
};
