export const PRODUCT_NAME = 'NEXOpsFlow';
export const TAGLINE = 'Simplify Work. Connect Teams. Accelerate Growth.';

export const modules = [
  ['overview', 'Overview'],
  ['workspaces', 'Workspaces'],
  ['workflows', 'Workflows'],
  ['intelligence', 'AI Intelligence'],
  ['validation', 'Data & Validation'],
  ['deliverables', 'Deliverables'],
  ['growth', 'Product & Growth'],
  ['analytics', 'Performance Analytics'],
  ['knowledge', 'Knowledge Centre'],
  ['administration', 'Administration'],
] as const;

export type Module = typeof modules[number][0];
export const stages = ['Research', 'Validate', 'Create', 'Optimise', 'Implement', 'Publish', 'Promote', 'Measure', 'Improve'] as const;

export const templates = {
  examtice: [
    ['research', 'Research & Intelligence', 'Verify the search demand, examination information and source evidence.'],
    ['editorial', 'Content & Editorial', 'Turn approved research into useful exam and subject content.'],
    ['social', 'Social Media & Community', 'Publish tracked content and capture community feedback.'],
    ['marketing', 'Marketing & Growth', 'Plan acquisition campaigns and review search opportunities.'],
    ['email', 'Email & Retention', 'Coordinate consent-based updates and retention campaigns.'],
    ['data', 'Data & Database Operations', 'Maintain an accurate exam catalogue, identifiers and sample records.'],
    ['engineering', 'Engineering & Technical SEO', 'Implement, test and release improvements to public pages.'],
  ],
  edtech: [
    ['learning', 'Learning Operations', 'Coordinate curriculum, assessment and learner support.'],
    ['product', 'Product & Growth', 'Improve the learning product and measure adoption.'],
  ],
  software: [
    ['product', 'Product Management', 'Prioritize discovery, specifications and product outcomes.'],
    ['engineering', 'Engineering & Delivery', 'Build, review and ship product changes.'],
  ],
  agency: [
    ['client', 'Client Services', 'Collect client inputs and route deliverables for review.'],
    ['production', 'Production & Campaigns', 'Coordinate creative production and campaign delivery.'],
  ],
} as const;

export type Template = keyof typeof templates;
export const templateLabels: Record<Template, string> = {
  examtice: 'Examtice SEO', edtech: 'EdTech', software: 'Software teams', agency: 'Digital agency',
};
export type Workspace = { id: string; name: string; description: string };
export const roleNames = ['Admin', 'Supervisor', 'Contributor'] as const;
