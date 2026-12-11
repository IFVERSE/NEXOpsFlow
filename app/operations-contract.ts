export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export const priorities: Priority[] = ['low', 'normal', 'high', 'urgent'];

export type Submission = {
  submissionId: string;
  title: string;
  description: string;
  priority: Priority;
};

export type Operation = Omit<Submission, 'submissionId'> & {
  id: string;
  createdAt: string;
  run: {
    id: string;
    workflowId: 'request-brief@1';
    status: 'queued' | 'running' | 'succeeded' | 'failed';
    steps: { toolId: string; status: 'pending' | 'running' | 'succeeded' | 'failed' | 'skipped' }[];
  };
  deliverable: { title: string; content: string } | null;
  events: { type: 'request.submitted' | 'workflow.succeeded' | 'workflow.failed'; at: string }[];
};

export type Operations = {
  source: 'local_execution' | 'supabase';
  tools: { id: string; title: string }[];
  requests: Operation[];
};
