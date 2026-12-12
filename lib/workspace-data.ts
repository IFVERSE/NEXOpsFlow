export const navigation = [
  { key: 'overview', label: 'Overview', icon: 'space_dashboard', href: '#overview', purpose: 'Your personal dashboard and summaries' },
  { key: 'workspace', label: 'My Workspace', icon: 'workspaces', href: '#workspace', purpose: 'Your assigned functional workspace' },
  { key: 'tasks', label: 'Tasks & Workflow', icon: 'task_alt', href: '#tasks', purpose: 'Tasks, progress and handovers' },
  { key: 'deliverables', label: 'Deliverables', icon: 'inventory_2', href: '#deliverables', purpose: 'Submitted and approved outputs' },
  { key: 'performance', label: 'Performance', icon: 'monitoring', href: '#performance', purpose: 'Relevant analytics and KPIs' },
  { key: 'knowledge', label: 'Knowledge Centre', icon: 'menu_book', href: '#knowledge', purpose: 'Guides, documentation and resources' },
] as const;

export type NavKey = (typeof navigation)[number]['key'] | 'settings';

export type Tool = {
  id: string;
  title: string;
  icon: string;
  description: string;
  /** Only tools backed by a working service are available. */
  available: boolean;
  href?: string;
};

export type WorkspaceDefinition = {
  key: string;
  name: string;
  short: string;
  icon: string;
  summary: string;
  tools: Tool[];
};

export const workspaces: WorkspaceDefinition[] = [
  {
    key: 'research', name: 'Research & Intelligence', short: 'Research', icon: 'search',
    summary: 'Discover what students are searching for and find new opportunities.',
    tools: [
      { id: 'request-brief', title: 'Request brief', icon: 'bolt', available: true, href: '#requests', description: 'Describe what you need researched. The workflow runs its tools and returns a written brief you can review.' },
      { id: 'keyword-research', title: 'Keyword research', icon: 'key', available: false, description: 'Group search terms by intent and map them to pages. Needs a search data connection.' },
      { id: 'search-console', title: 'Search Console insights', icon: 'query_stats', available: false, description: 'See which queries bring students to Examtice. Needs a Google Search Console connection.' },
    ],
  },
  {
    key: 'content', name: 'Content & Editorial', short: 'Content', icon: 'edit_note',
    summary: 'Plan, write and review the articles students read.',
    tools: [
      { id: 'brief-writer', title: 'Brief writer', icon: 'description', available: false, description: 'Turn a keyword opportunity into a clear writing brief.' },
      { id: 'editorial-calendar', title: 'Editorial calendar', icon: 'calendar_month', available: false, description: 'See what is being written, reviewed and published.' },
    ],
  },
  {
    key: 'social', name: 'Social Media & Community', short: 'Social', icon: 'forum',
    summary: 'Share exam updates and talk with the student community.',
    tools: [
      { id: 'post-scheduler', title: 'Post scheduler', icon: 'schedule_send', available: false, description: 'Prepare posts and choose when they go out.' },
      { id: 'community-inbox', title: 'Community inbox', icon: 'inbox', available: false, description: 'Read and answer questions from students in one place.' },
    ],
  },
  {
    key: 'marketing', name: 'Marketing & Growth', short: 'Marketing', icon: 'trending_up',
    summary: 'Plan campaigns and track what brings new students.',
    tools: [
      { id: 'campaign-planner', title: 'Campaign planner', icon: 'campaign', available: false, description: 'Outline a campaign with goals, dates and owners.' },
      { id: 'utm-builder', title: 'Link tracker', icon: 'link', available: false, description: 'Build tagged links so you can see which campaign works.' },
    ],
  },
  {
    key: 'email', name: 'Email & Retention', short: 'Email', icon: 'mail',
    summary: 'Keep students informed and coming back to practise.',
    tools: [
      { id: 'newsletter-builder', title: 'Newsletter builder', icon: 'drafts', available: false, description: 'Start from a familiar template and prepare your weekly newsletter.' },
      { id: 'audience-segments', title: 'Audience segments', icon: 'groups', available: false, description: 'Choose who should receive each message.' },
    ],
  },
  {
    key: 'data', name: 'Data & Database Ops', short: 'Data', icon: 'database',
    summary: 'Keep question banks and student records accurate.',
    tools: [
      { id: 'data-console', title: 'Database console', icon: 'dataset', available: false, description: 'Review and correct records with approval for every change.' },
      { id: 'export-builder', title: 'Export builder', icon: 'download', available: false, description: 'Create a data export without writing queries.' },
    ],
  },
  {
    key: 'engineering', name: 'Engineering & Technical SEO', short: 'Engineering', icon: 'code',
    summary: 'Keep the site fast, crawlable and easy for search engines to read.',
    tools: [
      { id: 'schema-generator', title: 'Schema markup generator', icon: 'data_object', available: false, description: 'Create JSON-LD for exam pages, FAQs and breadcrumbs.' },
      { id: 'technical-audit', title: 'Technical SEO audit', icon: 'fact_check', available: false, description: 'Check pages for broken links, missing titles and slow loading.' },
    ],
  },
];

export const brand = {
  name: 'NEXOpsFlow',
  tagline: 'From Request to Execution',
  description: 'A unified operational orchestration system that turns requests and objectives into completed, verified and approved outcomes.',
};

/** What a person does versus what NEXOpsFlow coordinates. */
export const lifecycle = [
  { key: 'request', label: 'Request', actor: 'You', icon: 'edit_note', text: 'Tell NEXOpsFlow what you need and provide the required information.' },
  { key: 'plan', label: 'Plan', actor: 'NEXOpsFlow', icon: 'account_tree', text: 'The right workflow, tools and owners are chosen for you.' },
  { key: 'execute', label: 'Execute', actor: 'NEXOpsFlow', icon: 'play_circle', text: 'Permitted actions run and every step is tracked.' },
  { key: 'verify', label: 'Verify', actor: 'NEXOpsFlow', icon: 'fact_check', text: 'Results are checked before they reach you.' },
  { key: 'approve', label: 'Approve', actor: 'You', icon: 'verified', text: 'You review the result and make the decision.' },
  { key: 'outcome', label: 'Outcome', actor: 'NEXOpsFlow', icon: 'flag', text: 'The approved result is delivered and recorded.' },
] as const;

export const stages = ['Research', 'Validate', 'Create', 'Optimise', 'Implement', 'Publish', 'Promote'] as const;

export const statuses = ['To do', 'In progress', 'In review', 'Approved'] as const;
export type Status = (typeof statuses)[number];

/** Stored status values stay stable; these are the plain-language labels shown to people. */
export const statusLabels: Record<Status, string> = {
  'To do': 'Ready to start',
  'In progress': 'In progress',
  'In review': 'Awaiting approval',
  Approved: 'Approved',
};

export const roles = ['Admin', 'Supervisor', 'Contributor'] as const;
export type Role = (typeof roles)[number];

export const currentUser = {
  name: 'Ayuk Nicholas',
  title: 'Developer Intern',
  initials: 'AN',
  role: 'Admin' as Role,
  workspace: 'research',
};

export const organizationTemplates = [
  { name: 'EdTech', icon: 'school' },
  { name: 'Software team', icon: 'code' },
  { name: 'Agency', icon: 'work' },
  { name: 'Examtice', icon: 'quiz' },
] as const;

export const sampleActivity = [
  { title: 'Research brief submitted', who: 'Info Team', when: '2h ago', status: 'Approved' },
  { title: 'Content awaiting approval', who: 'Blogger', when: '3h ago', status: 'Pending' },
  { title: 'SEO optimisation completed', who: 'Digital Marketer', when: '4h ago', status: 'Done' },
] as const;

export const guides = [
  {
    id: 'start',
    title: 'Getting started in three minutes',
    body: [
      'Open My Workspace to see the tasks and tools that belong to your role.',
      'Pick a task. The page always tells you the next action.',
      'Write your deliverable and submit it for review. You will see a confirmation when it is sent.',
    ],
  },
  {
    id: 'stages',
    title: 'How work moves through seven stages',
    body: [
      'Every task follows the same path: Research, Validate, Create, Optimise, Implement, Publish and Promote.',
      'The progress bar on each task shows the current stage and what comes next.',
    ],
  },
  {
    id: 'deliverable',
    title: 'Submitting a deliverable',
    body: [
      'Write your result in the deliverable box. Use Save draft to keep it without sending.',
      'Choose Submit for review when it is ready. A reviewer will approve it or ask for changes.',
      'If changes are requested, the feedback appears on the task. Edit the text and submit again.',
    ],
  },
  {
    id: 'review',
    title: 'Reviewing work (supervisors and admins)',
    body: [
      'Open a task that is In review. Read the deliverable, then choose Approve or Request revision.',
      'Requesting a revision needs a short note so the contributor knows what to change.',
    ],
  },
  {
    id: 'shortcuts',
    title: 'Keyboard shortcuts',
    body: ['Ctrl + K (or Cmd + K) opens search so you can jump to any page, workspace or action.', 'Esc closes dialogs and menus.'],
  },
] as const;
