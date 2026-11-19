/** Versioned, bounded teaching specifications shared by Edge, storage and UI. No executable content. */
export const TUTOR_TEACHING_BLOCK_VERSION = 1 as const;
export const MAX_TUTOR_TEACHING_BLOCKS = 6;
export const MAX_TUTOR_TEACHING_BYTES = 50_000;

type TeachingBase = { schemaVersion: 1; id: string; title: string; description: string };
export type TutorTeachingBlock = TeachingBase & (
  | { kind: "function_graph"; expressions: { expression: string; label: string }[]; viewport: { xMin: number; xMax: number; yMin: number; yMax: number }; xLabel: string; yLabel: string }
  | { kind: "data_chart"; chartType: "line" | "bar" | "scatter"; points: { x: number; y: number }[]; xLabel: string; yLabel: string }
  | { kind: "table"; columns: string[]; rows: string[][] }
  | { kind: "equation_steps"; steps: { expression: string; explanation: string }[] }
  | { kind: "fraction"; numerator: number; denominator: number }
  | { kind: "geometry"; points: { label: string; x: number; y: number }[]; closed: boolean }
  | { kind: "process"; steps: string[] }
  | { kind: "worked_example"; steps: { label: string; text: string }[] }
  | { kind: "code"; language: string; code: string }
);

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function text(value: unknown, max: number, allowEmpty = false): string | null {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) return null;
  const cleaned = value.trim();
  return cleaned || allowEmpty ? cleaned : null;
}
function numeric(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1_000_000; }
function list(value: unknown, max: number, min = 1): value is unknown[] { return Array.isArray(value) && value.length >= min && value.length <= max; }

export function parseTutorTeachingBlock(value: unknown): TutorTeachingBlock | null {
  const source = record(value);
  if (!source || source.schemaVersion !== 1) return null;
  const id = text(source.id, 64), title = text(source.title, 160), description = text(source.description, 1_000);
  if (!id || !/^[a-zA-Z0-9._:-]+$/u.test(id) || !title || !description) return null;
  const base: TeachingBase = { schemaVersion: 1, id, title, description };
  switch (source.kind) {
    case "function_graph": {
      const viewport = record(source.viewport);
      const xLabel = text(source.xLabel, 48), yLabel = text(source.yLabel, 48);
      if (!viewport || !numeric(viewport.xMin) || !numeric(viewport.xMax) || !numeric(viewport.yMin) || !numeric(viewport.yMax) ||
        viewport.xMax - viewport.xMin < 0.000001 || viewport.yMax - viewport.yMin < 0.000001 || !xLabel || !yLabel || !list(source.expressions, 3)) return null;
      const expressions = source.expressions.map((value) => {
        const curve = record(value);
        const expression = text(curve?.expression, 160), label = text(curve?.label, 48, true);
        return expression && label !== null && /^[\da-zA-Z\sπ−×·÷²³()+*/^=.,-]+$/u.test(expression) ? { expression, label } : null;
      });
      if (expressions.some((entry) => !entry)) return null;
      return { ...base, kind: source.kind, expressions: expressions as { expression: string; label: string }[], viewport: { xMin: viewport.xMin, xMax: viewport.xMax, yMin: viewport.yMin, yMax: viewport.yMax }, xLabel, yLabel };
    }
    case "data_chart": {
      const xLabel = text(source.xLabel, 48), yLabel = text(source.yLabel, 48);
      if (!xLabel || !yLabel || !["line", "bar", "scatter"].includes(String(source.chartType)) || !list(source.points, 80)) return null;
      const points = source.points.map((value) => { const point = record(value); return point && numeric(point.x) && numeric(point.y) ? { x: point.x, y: point.y } : null; });
      if (points.some((point) => !point)) return null;
      return { ...base, kind: source.kind, chartType: source.chartType as "line" | "bar" | "scatter", points: points as { x: number; y: number }[], xLabel, yLabel };
    }
    case "table": {
      if (!list(source.columns, 8) || !list(source.rows, 40)) return null;
      const columns = source.columns.map((value) => text(value, 100));
      if (columns.some((column) => !column)) return null;
      const rows: string[][] = [];
      for (const value of source.rows) {
        if (!Array.isArray(value) || value.length !== columns.length) return null;
        const row = value.map((cell) => text(cell, 240, true));
        if (row.some((cell) => cell === null)) return null;
        rows.push(row as string[]);
      }
      return { ...base, kind: source.kind, columns: columns as string[], rows };
    }
    case "equation_steps": {
      if (!list(source.steps, 12)) return null;
      const steps = source.steps.map((value) => { const step = record(value); const expression = text(step?.expression, 240), explanation = text(step?.explanation, 500); return expression && explanation ? { expression, explanation } : null; });
      return steps.some((step) => !step) ? null : { ...base, kind: source.kind, steps: steps as { expression: string; explanation: string }[] };
    }
    case "fraction": {
      const { numerator, denominator } = source;
      if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || (denominator as number) < 1 || (denominator as number) > 24 || (numerator as number) < 0 || (numerator as number) > 4 * (denominator as number)) return null;
      return { ...base, kind: source.kind, numerator: numerator as number, denominator: denominator as number };
    }
    case "geometry": {
      if (!list(source.points, 12, 2) || typeof source.closed !== "boolean" || (source.closed && source.points.length < 3)) return null;
      const points = source.points.map((value) => { const point = record(value); const label = text(point?.label, 48); return point && label && numeric(point.x) && numeric(point.y) ? { label, x: point.x, y: point.y } : null; });
      return points.some((point) => !point) ? null : { ...base, kind: source.kind, points: points as { label: string; x: number; y: number }[], closed: source.closed };
    }
    case "process": {
      if (!list(source.steps, 12)) return null;
      const steps = source.steps.map((value) => text(value, 500));
      return steps.some((step) => !step) ? null : { ...base, kind: source.kind, steps: steps as string[] };
    }
    case "worked_example": {
      if (!list(source.steps, 12)) return null;
      const steps = source.steps.map((value) => { const step = record(value); const label = text(step?.label, 120), body = text(step?.text, 1_000); return label && body ? { label, text: body } : null; });
      return steps.some((step) => !step) ? null : { ...base, kind: source.kind, steps: steps as { label: string; text: string }[] };
    }
    case "code": {
      const language = text(source.language, 40), code = text(source.code, 5_000);
      return language && code ? { ...base, kind: source.kind, language, code } : null;
    }
    default: return null;
  }
}

export function parseTutorTeachingBlocks(value: unknown): TutorTeachingBlock[] {
  if (!Array.isArray(value) || value.length > MAX_TUTOR_TEACHING_BLOCKS) return [];
  try { if (new TextEncoder().encode(JSON.stringify(value)).byteLength > MAX_TUTOR_TEACHING_BYTES) return []; } catch { return []; }
  const ids = new Set<string>();
  return value.flatMap((entry) => {
    const block = parseTutorTeachingBlock(entry);
    if (!block || ids.has(block.id)) return [];
    ids.add(block.id);
    return [block];
  });
}
export function isTutorTeachingBlock(value: unknown): value is TutorTeachingBlock { return parseTutorTeachingBlock(value) !== null; }

const string = (maxLength: number, minLength = 1) => ({ type: "string", minLength, maxLength });
const number = { type: "number", minimum: -1_000_000, maximum: 1_000_000 };
const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const array = (items: unknown, maxItems: number, minItems = 1) => ({ type: "array", items, minItems, maxItems });
const point = object({ x: number, y: number });
const baseSchema = { schemaVersion: { type: "integer", enum: [1] }, id: { ...string(64), pattern: "^[a-zA-Z0-9._:-]+$" }, title: string(160), description: string(1_000) };
const blockSchema = (kind: string, extra: Record<string, unknown>) => object({ ...baseSchema, kind: { type: "string", enum: [kind] }, ...extra });
export const TUTOR_TEACHING_BLOCKS_JSON_SCHEMA = array({ anyOf: [
  blockSchema("function_graph", { expressions: array(object({ expression: string(160), label: string(48, 0) }), 3), viewport: object({ xMin: number, xMax: number, yMin: number, yMax: number }), xLabel: string(48), yLabel: string(48) }),
  blockSchema("data_chart", { chartType: { type: "string", enum: ["line", "bar", "scatter"] }, points: array(point, 80), xLabel: string(48), yLabel: string(48) }),
  blockSchema("table", { columns: array(string(100), 8), rows: array(array(string(240, 0), 8), 40) }),
  blockSchema("equation_steps", { steps: array(object({ expression: string(240), explanation: string(500) }), 12) }),
  blockSchema("fraction", { numerator: { type: "integer", minimum: 0, maximum: 96 }, denominator: { type: "integer", minimum: 1, maximum: 24 } }),
  blockSchema("geometry", { points: array(object({ label: string(48), x: number, y: number }), 12, 2), closed: { type: "boolean" } }),
  blockSchema("process", { steps: array(string(500), 12) }),
  blockSchema("worked_example", { steps: array(object({ label: string(120), text: string(1_000) }), 12) }),
  blockSchema("code", { language: string(40), code: string(5_000) }),
] }, MAX_TUTOR_TEACHING_BLOCKS, 0);
