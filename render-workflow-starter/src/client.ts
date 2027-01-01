import { Render } from "@renderinc/sdk";

const topic = process.argv[2] ?? "NEXOpsFlow workflow orchestration";
const render = new Render();

if (process.env.RENDER_USE_LOCAL_DEV === "true") {
  // Render's local server exposes task-run routes for both tasks and flows.
  // The flow-specific runFlow() method calls /v1/flow-runs, which local dev
  // does not implement.
  const startedRun = await render.workflows.startTask("researchAgent", [topic]);
  const run = await startedRun.get();
  console.log(JSON.stringify(run, null, 2));
} else {
  const slug = process.env.WORKFLOW_SLUG ?? "nexopsflow-render-workflow-starter";
  const run = await render.workflows.runFlow(`${slug}/researchAgent`, [topic]);
  console.log(JSON.stringify(run, null, 2));
}
