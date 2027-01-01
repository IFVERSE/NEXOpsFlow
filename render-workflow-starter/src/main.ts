import { flow, task, StepError, type TaskContext } from "@renderinc/sdk/workflows";

const retry = { maxRetries: 2, waitDurationMs: 500, backoffScaling: 2 };

type Note = { source: string; note: string };

function gatherNotes(topic: string): Note[] {
  return [
    { source: "workflow-guide", note: `Core concepts and durable execution for ${topic}` },
    { source: "operations-checklist", note: `A safe validation path for ${topic}` },
  ];
}

const analyzeNotes = task(
  { name: "analyzeNotes", retry },
  async (_ctx: TaskContext, topic: string, notes: Note[]) => ({
    topic,
    findings: notes.map((item) => `${item.source}: ${item.note}`),
    analyzed: true,
  }),
);

flow({ name: "researchAgent" }, async (ctx, topic: string) => {
  const notes = await ctx.step("gatherNotes", gatherNotes, [topic], { retry });
  await ctx.sleep("2s");
  let analysis: { topic: string; findings: string[]; analyzed: boolean };
  try {
    analysis = await ctx.invoke(analyzeNotes, [topic, notes]);
  } catch (error) {
    if (!(error instanceof StepError)) throw error;
    analysis = {
      topic,
      findings: [`Fallback analysis for ${topic}; isolated analysis task failed.`],
      analyzed: false,
    };
  }
  return await ctx.step("synthesize", (subject: string, result: typeof analysis) => ({
    topic: subject,
    mode: "zero-key-demo",
    summary: `Research workflow completed for ${subject}.`,
    findings: result.findings,
    analysisTaskSucceeded: result.analyzed,
  }), [topic, analysis]);
});
