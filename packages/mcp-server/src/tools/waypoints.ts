import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { buildUrl, fetchJson } from '../api-client';

// --- API client ---

type CreateInput = {
  title: string;
  summary?: string;
  detail?: string;
  prompt?: string;
  categories?: string[];
};

type UpdateInput = {
  title?: string;
  summary?: string;
  status?: string;
  detail?: string | null;
  prompt?: string | null;
  sortOrder?: number;
  categories?: string[];
};

const list = (): Promise<unknown> => fetchJson(buildUrl('/waypoints'));

const create = (data: CreateInput): Promise<unknown> =>
  fetchJson(buildUrl('/waypoints'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

const update = (waypointId: number, data: UpdateInput): Promise<unknown> =>
  fetchJson(buildUrl(`/waypoints/${waypointId}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

const remove = async (waypointId: number): Promise<void> => {
  await fetchJson(buildUrl(`/waypoints/${waypointId}`), {
    method: 'DELETE',
  });
};

// --- Tool registration ---

export const registerWaypointTools = (server: McpServer): void => {
  server.registerTool(
    'list_waypoints',
    {
      description: 'List all waypoints for the current quest',
    },
    async () => {
      const result = await list();
      return {
        content: [
          { type: 'text' as const, text: JSON.stringify(result, null, 2) },
        ],
      };
    }
  );

  server.registerTool(
    'create_waypoint',
    {
      description: 'Create a new waypoint for the current quest',
      inputSchema: {
        title: z.string().describe('Waypoint title'),
        summary: z.string().optional().describe('Summary of changes (no code)'),
        detail: z
          .string()
          .optional()
          .describe('Detailed changes including code snippets'),
        prompt: z
          .string()
          .optional()
          .describe('Prompt for implementing this waypoint'),
        categories: z
          .array(z.string())
          .optional()
          .describe('Categories (e.g. "schema", "backend", "frontend")'),
      },
    },
    async (params) => {
      const result = await create(params);
      return {
        content: [
          { type: 'text' as const, text: JSON.stringify(result, null, 2) },
        ],
      };
    }
  );

  server.registerTool(
    'update_waypoint',
    {
      description: 'Update an existing waypoint',
      inputSchema: {
        waypointId: z.number().describe('ID of the waypoint'),
        title: z.string().optional().describe('New title'),
        summary: z.string().optional().describe('New summary'),
        status: z
          .enum(['pending', 'approved', 'reviewing'])
          .optional()
          .describe('New status'),
        detail: z.string().nullable().optional().describe('New detail'),
        prompt: z.string().nullable().optional().describe('New prompt'),
        sortOrder: z.number().optional().describe('New sort order'),
        categories: z.array(z.string()).optional().describe('New categories'),
      },
    },
    async ({ waypointId, ...data }) => {
      const result = await update(waypointId, data);
      return {
        content: [
          { type: 'text' as const, text: JSON.stringify(result, null, 2) },
        ],
      };
    }
  );

  server.registerTool(
    'delete_waypoint',
    {
      description: 'Delete a waypoint',
      inputSchema: {
        waypointId: z.number().describe('ID of the waypoint'),
      },
    },
    async ({ waypointId }) => {
      await remove(waypointId);
      return {
        content: [
          { type: 'text' as const, text: `Waypoint ${waypointId} deleted` },
        ],
      };
    }
  );
};
