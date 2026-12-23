import type { AssignmentArtifactBlockInput } from "@/lib/assignment-artifact";
import { evaluateGraphExpression, analyzeGraph } from "@/lib/native-tools/graphing";
import { assignmentPlotForBlock, graphSeriesLabel, projectAssignmentGraph, type AssignmentPlotProjection } from "@/lib/specialist-artifacts/assignment-plots";
import { canonicalRenderBlockFromArtifact } from "@/lib/specialist-artifacts/render-blocks";
import type { SpecialistGraphPayload } from "@/lib/specialist-artifacts/contracts";
import { parseTutorTeachingBlock, type TutorTeachingBlock } from "@/supabase/functions/_shared/tutor-teaching-blocks";
export * from "@/supabase/functions/_shared/tutor-teaching-blocks";

export function tutorTeachingBlockText(block: TutorTeachingBlock): string {
  const heading = `${block.title}\n${block.description}`;
  switch (block.kind) {
    case "function_graph": return `${heading}\n${block.expressions.map((curve) => graphSeriesLabel(curve.expression, curve.label)).join("\n")}\nHorizontal axis: ${block.xLabel}. Vertical axis: ${block.yLabel}.`;
    case "data_chart": return `${heading}\n${block.xLabel} | ${block.yLabel}\n${block.points.map((point) => `${point.x} | ${point.y}`).join("\n")}`;
    case "table": return `${heading}\n${block.columns.join(" | ")}\n${block.rows.map((row) => row.join(" | ")).join("\n")}`;
    case "equation_steps": return `${heading}\n${block.steps.map((step) => `${step.expression}: ${step.explanation}`).join("\n")}`;
    case "fraction": return `${heading}\n${block.numerator}/${block.denominator}: ${block.numerator} shaded parts, each one ${block.denominator}th of a whole.`;
    case "geometry": return `${heading}\n${block.closed ? "Closed" : "Open"} coordinate diagram. ${block.points.map((point) => `${point.label} (${point.x}, ${point.y})`).join("; ")}.`;
    case "process": return `${heading}\n${block.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`;
    case "worked_example": return `${heading}\n${block.steps.map((step) => `${step.label}: ${step.text}`).join("\n")}`;
    case "code": return `${heading}\n${block.language} example (not executed):\n${block.code}`;
  }
}

export function tutorTeachingGraphContent(block: Extract<TutorTeachingBlock, { kind: "function_graph" }>): SpecialistGraphPayload {
  return { expression: block.expressions[0]?.expression ?? "", series: block.expressions, viewport: block.viewport, xLabel: block.xLabel, yLabel: block.yLabel, points: [] };
}

/** Returns a normal existing assignment artifact. Caller must obtain explicit student adoption first. */
export function tutorTeachingBlockToArtifact(value: TutorTeachingBlock): AssignmentArtifactBlockInput | null {
  const block = parseTutorTeachingBlock(value);
  if (!block) return null;
  const common = { key: `diana-teaching-${block.id}`, label: `Tutor example: ${block.title}`, position: 180, plainText: `Tutor example (student adopted)\n${tutorTeachingBlockText(block)}` };
  const origin = { tutorExample: true, authoredBy: "Tutoring Academy", tutorTeachingBlock: block, studentAdopted: true };
  switch (block.kind) {
    case "function_graph": return { ...common, type: "graph", capability: "graphing", content: { ...tutorTeachingGraphContent(block), ...origin } };
    case "data_chart": return { ...common, type: "data_table", capability: "data_lab", content: { rows: [], dataset: { fileName: "tutoring-academy-example.csv", columns: [block.xLabel, block.yLabel], rows: block.points.map((point) => [String(point.x), String(point.y)]) }, chartConfig: { type: block.chartType, xColumn: 0, yColumn: 1 }, ...origin } };
    case "table": return { ...common, type: "data_table", capability: "data_lab", content: { rows: [], dataset: { fileName: "tutoring-academy-example.csv", columns: block.columns, rows: block.rows }, chartConfig: null, ...origin } };
    case "equation_steps": return { ...common, type: "equation", capability: "equation_editor", content: { problemText: block.title, latex: block.steps.map((step) => step.expression).join("\\\\"), explanation: block.steps.map((step) => step.explanation).join("\n"), reasoning: common.plainText, studentAuthoredText: "", ...origin } };
    case "code": return { ...common, type: "code", capability: "code_runner", content: { language: block.language, source: block.code, output: [], ...origin } };
    default: return { ...common, type: "rich_text", capability: "rich_text", content: { text: common.plainText, ...origin } };
  }
}

export function tutorTeachingBlockPlot(block: TutorTeachingBlock): AssignmentPlotProjection {
  if (block.kind === "function_graph") return projectAssignmentGraph(tutorTeachingGraphContent(block));
  if (block.kind !== "data_chart") return null;
  const artifact = tutorTeachingBlockToArtifact(block);
  if (!artifact) return null;
  const canonical = canonicalRenderBlockFromArtifact(artifact);
  return canonical ? assignmentPlotForBlock(canonical) : null;
}

export function tutorTeachingGraphSamples(block: Extract<TutorTeachingBlock, { kind: "function_graph" }>) {
  return Array.from({ length: 9 }, (_, index) => {
    const x = block.viewport.xMin + (block.viewport.xMax - block.viewport.xMin) * index / 8;
    return { x, values: block.expressions.map((curve) => evaluateGraphExpression(curve.expression, x)) };
  });
}

export function tutorTeachingGraphIntersections(block: Extract<TutorTeachingBlock, { kind: "function_graph" }>) {
  return block.expressions.flatMap((curve, index) => block.expressions.slice(index + 1).map((other) => ({
    left: curve.label || curve.expression,
    right: other.label || other.expression,
    result: analyzeGraph({ expression: curve.expression, comparison: other.expression, range: { min: block.viewport.xMin, max: block.viewport.xMax } }).intersections,
  })));
}
