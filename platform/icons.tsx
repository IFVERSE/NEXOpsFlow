import {
  Activity, BookOpen, ChartNoAxesCombined, Database, FolderCheck, LayoutDashboard, PanelsTopLeft,
  Settings, Sparkles, Workflow,
} from 'lucide-react';
import type { Module } from './catalog';

export const icons = {
  overview: LayoutDashboard, workspaces: PanelsTopLeft, workflows: Workflow, intelligence: Sparkles,
  validation: Database, deliverables: FolderCheck, growth: ChartNoAxesCombined, analytics: Activity,
  knowledge: BookOpen, administration: Settings,
} satisfies Record<Module, typeof LayoutDashboard>;
