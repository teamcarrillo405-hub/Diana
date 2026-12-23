import { describe, expect, it } from "vitest";
import { parseResult, STUDY_BUDDY_RESPONSE_SCHEMA } from "@/supabase/functions/_shared/study-buddy-prompt";
import { parseTutorTeachingBlock, parseTutorTeachingBlocks, tutorTeachingBlockToArtifact, tutorTeachingBlockPlot, tutorTeachingGraphIntersections, tutorTeachingGraphSamples, type TutorTeachingBlock } from "./tutor-teaching-blocks";
import { assignmentPlotForBlock } from "@/lib/specialist-artifacts/assignment-plots";
import { canonicalRenderBlockFromArtifact } from "@/lib/specialist-artifacts/render-blocks";

const base = { schemaVersion: 1 as const, id: "example-1", title: "Two lines", description: "Compare the supplied functions." };
const graph: TutorTeachingBlock = { ...base, kind: "function_graph", expressions: [{ expression: "x", label: "First" }, { expression: "4-x", label: "Second" }], viewport: { xMin: 0, xMax: 4, yMin: 0, yMax: 4 }, xLabel: "Time (s)", yLabel: "Position (m)" };

describe("versioned tutor teaching blocks", () => {
  it("preserves a provider graph and the explicit understanding check through the real response parser", () => {
    const parsed = parseResult(JSON.stringify({ title: "Compare", main: "Both positions meet.", reason: "The curves share a point.", steps: ["Read the two values."], anchor: "Supplied problem", nextStudentPrompt: "What does their meeting mean?", teachingBlocks: [graph] }));
    expect(parsed.usedFallback).toBe(false);
    expect(parsed.response.nextStudentPrompt).toBe("What does their meeting mean?");
    expect(parsed.response.teachingBlocks).toEqual([graph]);
    const plot = tutorTeachingBlockPlot(parsed.response.teachingBlocks![0]);
    expect(plot?.plot?.marks).toHaveLength(2);
    expect(plot?.plot?.xLabel).toBe("Time (s)");
  });

  it("keeps named curves and avoids duplicate equation labels", () => {
    const plot = tutorTeachingBlockPlot({ ...graph, expressions: [
      { expression: "x", label: "First" }, { expression: "4-x", label: "y = 4 − x" },
    ] });
    expect(plot?.plot?.marks.map((mark) => mark.label)).toEqual(["First: y = x", "y = 4-x"]);
  });

  it("keeps legacy text responses compatible", () => {
    const parsed = parseResult(JSON.stringify({ title: "Next move", main: "Try subtracting four.", reason: "Keep both sides balanced.", steps: ["What remains?"], anchor: "Problem" }));
    expect(parsed.usedFallback).toBe(false);
    expect(parsed.response.teachingBlocks).toBeUndefined();
  });

  it("uses the existing exact intersection engine and deterministic sampled values", () => {
    expect(tutorTeachingGraphIntersections(graph)[0].result).toMatchObject({ status: "matches", points: [{ x: 2, y: 2, precision: "exact", exactX: "2", exactY: "2" }] });
    expect(tutorTeachingGraphSamples(graph)[4]).toEqual({ x: 2, values: [2, 2] });
  });

  it("projects the identical graph after intentional conversion to a hand-in artifact", () => {
    const artifact = tutorTeachingBlockToArtifact(graph)!;
    expect(artifact.content).toMatchObject({ authoredBy: "Tutoring Academy", studentAdopted: true, tutorExample: true });
    const canonical = canonicalRenderBlockFromArtifact(artifact)!;
    expect(canonical.type).toBe("graph");
    expect(assignmentPlotForBlock(canonical)).toEqual(tutorTeachingBlockPlot(graph));
  });

  it("renders supplied dataset values through the existing canonical chart engine", () => {
    const data: TutorTeachingBlock = { ...base, kind: "data_chart", chartType: "line", points: [{ x: 0, y: 1 }, { x: 2, y: 5 }, { x: 4, y: 9 }], xLabel: "Time (s)", yLabel: "Distance (m)" };
    const artifact = tutorTeachingBlockToArtifact(data)!;
    expect(artifact.type).toBe("data_table");
    expect(artifact.content.dataset).toMatchObject({ fileName: "tutoring-academy-example.csv", rows: [["0", "1"], ["2", "5"], ["4", "9"]] });
    const plot = tutorTeachingBlockPlot(data);
    expect(plot?.plot?.kind).toBe("line chart");
    expect(plot?.plot?.marks[0]).toMatchObject({ kind: "line", label: "Distance (m)" });
  });

  it("rejects invalid viewports, nonfinite data and oversized demonstrations", () => {
    expect(parseTutorTeachingBlock({ ...graph, viewport: { xMin: 4, xMax: 0, yMin: 0, yMax: 4 } })).toBeNull();
    expect(parseTutorTeachingBlock({ ...base, kind: "data_chart", points: [{ x: 1, y: Infinity }], chartType: "line", xLabel: "x", yLabel: "y" })).toBeNull();
    expect(parseTutorTeachingBlocks(Array.from({ length: 7 }, (_, index) => ({ ...graph, id: `g-${index}` })))).toEqual([]);
    expect(parseTutorTeachingBlocks([{ ...graph, description: "x".repeat(1_001) }])).toEqual([]);
  });

  it("rejects malformed fractions and tables rather than inventing missing data", () => {
    expect(parseTutorTeachingBlock({ ...base, kind: "fraction", numerator: 5, denominator: 0 })).toBeNull();
    expect(parseTutorTeachingBlock({ ...base, kind: "fraction", numerator: 5, denominator: 1 })).toBeNull();
    expect(parseTutorTeachingBlock({ ...base, kind: "table", columns: ["a", "b"], rows: [["only one"]] })).toBeNull();
  });

  it("drops unknown/executable visual formats and duplicate block IDs", () => {
    expect(parseTutorTeachingBlock({ ...base, kind: "svg", svg: '<script>alert(1)</script>' })).toBeNull();
    expect(parseTutorTeachingBlocks([graph, graph])).toEqual([graph]);
    expect(tutorTeachingBlockPlot({ ...graph, expressions: [{ expression: "process.exit()", label: "unsupported" }] })?.plot).toBeUndefined();
  });

  it("makes every OpenAI structured object strict with all declared keys required", () => {
    function inspect(value: unknown) {
      if (!value || typeof value !== "object") return;
      if (Array.isArray(value)) { value.forEach(inspect); return; }
      const schema = value as Record<string, unknown>;
      if (schema.type === "object") {
        expect(schema.additionalProperties).toBe(false);
        expect(schema.required).toEqual(Object.keys(schema.properties as object));
      }
      Object.values(schema).forEach(inspect);
    }
    inspect(STUDY_BUDDY_RESPONSE_SCHEMA);
    expect(STUDY_BUDDY_RESPONSE_SCHEMA.required).toContain("teachingBlocks");
  });
});
