import { workspaceMemberships } from '@/lib/workspace-data';

export type ExamticeSeoBrief = {
  report_id: string;
  as_of: string;
  requested_period: string;
  report: {
    schema_version: number;
    report_id: string;
    as_of: string;
    title: string;
    status: string;
    property: string;
    evidence_period: string;
    period_notice: string;
    performance: { query_export: { rows: number; clicks: number; impressions: number; ctr_percent: number; impression_weighted_position: number }; trend: { note: string } };
    issues: { id: string; priority: string; title: string; source: string; evidence: string; interpretation: string; proposed_fix: string[]; approval_gate: string }[];
    approval_workflow: string[];
    team_workflow: Record<string, string>;
    method: string[];
    unavailable: string[];
    empty_exports: string[];
  };
  report_pdf: string;
  report_sha256: string;
};

export const examticeSeoAccess = async () => {
  const session = await workspaceMemberships();
  if (session.state !== 'ready') return session;
  const member = session.memberships.find((item) => item.config.key === 'workspace-7'
    && item.organizationName?.toLowerCase() === 'examtice'
    && (item.role === 'admin' || item.role === 'reviewer'));
  return member ? { ...session, member } : { state: 'denied' } as const;
};

export async function loadExamticeSeoBrief() {
  const access = await examticeSeoAccess();
  if (access.state !== 'ready') return { state: access.state } as const;
  const { data, error } = await access.supabase.from('examtice_seo_briefs')
    .select('report_id,as_of,requested_period,report,report_pdf,report_sha256')
    .eq('workspace_id', access.member.id)
    .eq('report_id', 'examtice-seo-update-2026-12-25')
    .maybeSingle().overrideTypes<ExamticeSeoBrief | null, { merge: false }>();
  if (error) return { state: 'unavailable' } as const;
  if (!data) return { state: 'missing' } as const;
  return { state: 'ready', access, brief: data } as const;
}
