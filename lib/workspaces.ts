import { z } from 'zod';
import config from '../02_design-tokens/workspaces.json' with { type: 'json' };

const navigationKeys = ['overview', 'my-workspace', 'tasks', 'deliverables', 'performance', 'knowledge'] as const;
export const WORKSPACE_AREAS = ['overview', 'my-tasks', 'tools', 'deliverables'] as const;
export type WorkspaceArea = (typeof WORKSPACE_AREAS)[number];

const label = z.string().min(1);
const workspaceSchema = z.object({
  key: z.string().regex(/^workspace-[1-7]$/),
  name: label,
  description: label,
  areas: z.array(z.enum(WORKSPACE_AREAS)).length(4),
});
const specification = z.object({
  note: label,
  primaryNavigation: z.array(z.object({
    key: z.enum(navigationKeys), label, purpose: label, href: z.string().startsWith('/'), icon: label,
  })).length(6),
  workspaceAreas: z.array(z.object({ key: z.enum(WORKSPACE_AREAS), label, question: label })).length(4),
  workspaces: z.array(workspaceSchema).length(7),
  restrictedSettings: z.array(label),
}).refine(
  (value) => value.primaryNavigation.every(({ key }, index) => key === navigationKeys[index]) &&
    new Set(value.primaryNavigation.map(({ href }) => href)).size === navigationKeys.length &&
    value.workspaceAreas.every(({ key }, index) => key === WORKSPACE_AREAS[index]) &&
    value.workspaces.every(({ key, areas }, index) => key === `workspace-${index + 1}` &&
      areas.every((area, position) => area === WORKSPACE_AREAS[position])),
  { message: 'Use the six ordered navigation destinations and seven uniquely identified workspaces with all four areas.' },
);

export const validateWorkspaceConfig = (value: unknown) => specification.parse(value);
const parsed = validateWorkspaceConfig(config);
export const PRIMARY_NAVIGATION = parsed.primaryNavigation;
// ASSUMPTION: The seven display names remain provisional until IRIS approves its workspace taxonomy.
export const WORKSPACES = parsed.workspaces;
export const AREA_DETAILS = parsed.workspaceAreas;
export const WORKSPACE_NAMING_NOTE = parsed.note;

export function isWorkspaceArea(value: unknown): value is WorkspaceArea {
  return z.enum(WORKSPACE_AREAS).safeParse(value).success;
}
