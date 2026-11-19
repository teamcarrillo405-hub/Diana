"use client";

import katex from "katex";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AssignmentPlotPreview } from "@/components/assignment-plot-preview";
import { parseTutorTeachingBlocks, tutorTeachingBlockPlot, tutorTeachingGraphIntersections, tutorTeachingGraphSamples, type TutorTeachingBlock } from "@/lib/tutor-teaching-blocks";
import styles from "./tutor-teaching-blocks.module.css";

type Props = { blocks: readonly TutorTeachingBlock[]; onSaveToWork?: (block: TutorTeachingBlock) => Promise<void> | void };

function MathExpression({ expression }: { expression: string }) {
  try {
    const markup = katex.renderToString(expression, { throwOnError: false, trust: false, strict: "ignore", output: "htmlAndMathml" });
    return <span className={styles.equation} dangerouslySetInnerHTML={{ __html: markup }} />;
  } catch { return <span className={styles.equation}>{expression}</span>; }
}

function ValueTable({ columns, rows, caption }: { columns: string[]; rows: string[][]; caption: string }) {
  return <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
    <table><caption>{caption}</caption><thead><tr>{columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

const numberText = (value: number | null) => value === null ? "Not defined" : Number(value.toPrecision(7)).toString();

function GraphDemonstration({ block }: { block: Extract<TutorTeachingBlock, { kind: "function_graph" | "data_chart" }> }) {
  const projection = useMemo(() => tutorTeachingBlockPlot(block), [block]);
  const intersections = useMemo(() => block.kind === "function_graph" ? tutorTeachingGraphIntersections(block) : [], [block]);
  const samples = useMemo(() => block.kind === "function_graph" ? tutorTeachingGraphSamples(block) : [], [block]);
  return <>
    {projection?.plot ? <AssignmentPlotPreview plot={projection.plot} /> : <p role="status">{projection?.fallback || "This expression is outside the supported graph format. The written specification remains available."}</p>}
    {block.kind === "function_graph" ? <>
      <p className={styles.note}>Curve coordinates are calculated from these expressions. This sampled plot is not a proof.</p>
      <ul className={styles.expressions}>{block.expressions.map((curve, index) => <li key={index}>{curve.label ? `${curve.label}: ` : ""}<MathExpression expression={curve.expression} /></li>)}</ul>
      {intersections.map(({ left, right, result }, index) => <p key={index} className={styles.note}>
        {left} and {right}: {result?.status === "matches" ? result.points.map((point) => `${point.precision === "exact" ? "Exact" : "Approximate"} intersection (${point.exactX ?? numberText(point.x)}, ${point.exactY ?? numberText(point.y)})`).join("; ") : result?.status === "no_match" ? "No intersection found in the shown range." : result?.status === "overlap" ? "The supported expressions overlap." : "Intersection checking is limited for these expressions."}
        {result?.limited ? " The numerical search may not find every intersection." : ""}
      </p>)}
      <details><summary>Table of values</summary><ValueTable caption="Sampled curve values" columns={[block.xLabel, ...block.expressions.map((curve) => curve.label || curve.expression)]} rows={samples.map((row) => [numberText(row.x), ...row.values.map(numberText)])} /></details>
    </> : <>
      <p className={styles.note}>Chart positions use the displayed data. Check the source of those values before drawing a conclusion.</p>
      <details><summary>Data behind this chart</summary><ValueTable caption={block.title} columns={[block.xLabel, block.yLabel]} rows={block.points.map((point) => [numberText(point.x), numberText(point.y)])} /></details>
    </>}
  </>;
}

function GeometryDemonstration({ block }: { block: Extract<TutorTeachingBlock, { kind: "geometry" }> }) {
  const xs = block.points.map((point) => point.x), ys = block.points.map((point) => point.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const project = (point: { x: number; y: number }) => ({ x: 50 + (point.x - minX) / span * 250, y: 290 - (point.y - minY) / span * 250 });
  const points = block.points.map(project);
  const pointsText = points.map((point) => `${point.x},${point.y}`).join(" ");
  return <figure className={styles.geometry}>
    <svg viewBox="0 0 350 340" role="img" aria-label={`${block.title}. ${block.points.map((point) => `${point.label} at (${point.x}, ${point.y})`).join("; ")}`}>
      {block.closed ? <polygon points={pointsText} fill="none" stroke="currentColor" strokeWidth="2" /> : <polyline points={pointsText} fill="none" stroke="currentColor" strokeWidth="2" />}
      {points.map((point, index) => <g key={index}><circle cx={point.x} cy={point.y} r="3" /><text x={point.x + 7} y={point.y - 7}>{block.points[index].label}</text></g>)}
    </svg>
    <figcaption>Coordinate diagram. {block.points.map((point) => `${point.label} (${point.x}, ${point.y})`).join("; ")}. Dimensions are represented by the supplied coordinates.</figcaption>
  </figure>;
}

function FractionDemonstration({ block }: { block: Extract<TutorTeachingBlock, { kind: "fraction" }> }) {
  const wholes = Math.max(1, Math.ceil(block.numerator / block.denominator));
  return <figure className={styles.fraction}>
    <svg viewBox={`0 0 490 ${wholes * 58}`} role="img" aria-label={`${block.numerator} over ${block.denominator}: ${block.numerator} shaded parts, ${block.denominator} equal parts per whole`}>
      {Array.from({ length: wholes }, (_, whole) => <g key={whole}>{Array.from({ length: block.denominator }, (_, part) => <rect key={part} x={8 + part * 474 / block.denominator} y={whole * 58 + 8} width={474 / block.denominator} height="38" className={whole * block.denominator + part < block.numerator ? styles.shaded : styles.unshaded} />)}</g>)}
    </svg>
    <figcaption>{block.numerator}/{block.denominator}: {block.numerator} shaded parts, with {block.denominator} equal parts in each whole.</figcaption>
  </figure>;
}

function TeachingBody({ block }: { block: TutorTeachingBlock }) {
  switch (block.kind) {
    case "function_graph": case "data_chart": return <GraphDemonstration block={block} />;
    case "table": return <ValueTable caption={block.title} columns={block.columns} rows={block.rows} />;
    case "equation_steps": return <ol className={styles.steps} aria-label="Worked equation steps">{block.steps.map((step, index) => <li key={index}><MathExpression expression={step.expression} /><p>{step.explanation}</p></li>)}</ol>;
    case "fraction": return <FractionDemonstration block={block} />;
    case "geometry": return <GeometryDemonstration block={block} />;
    case "process": return <ol className={styles.steps}>{block.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>;
    case "worked_example": return <ol className={styles.steps}>{block.steps.map((step, index) => <li key={index}><strong>{step.label}</strong><p>{step.text}</p></li>)}</ol>;
    case "code": return <><p className={styles.note}>{block.language} example. This code is shown for study and has not been executed.</p><pre className={styles.code} tabIndex={0}><code>{block.code}</code></pre></>;
  }
}

function TeachingCard({ block, onSaveToWork }: { block: TutorTeachingBlock; onSaveToWork?: Props["onSaveToWork"] }) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const dialog = dialogRef.current;
    const expandButton = expandButtonRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      expandButton?.focus();
    };
  }, [expanded]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  async function save() {
    if (!onSaveToWork || saving) return;
    setSaving(true);
    try { await onSaveToWork(block); setNotice("Saved to your work as a Diana example."); }
    catch { setNotice("This example could not be saved yet. It remains in your conversation."); }
    finally { setSaving(false); }
  }
  return <section className={`${styles.card} ${expanded ? styles.expanded : ""}`} aria-labelledby={`${id}-title`} data-teaching-kind={block.kind}>
    <header className={styles.header}><div><p className={styles.origin}>Diana example</p><h3 id={`${id}-title`}>{block.title}</h3></div><button type="button" ref={expandButtonRef} onClick={() => setExpanded(true)} aria-expanded={expanded} aria-haspopup="dialog" aria-controls={`${id}-expanded`}>Expand demonstration</button></header>
    <p className={styles.description}>{block.description}</p>
    <div id={`${id}-body`} className={styles.body}><TeachingBody block={block} /></div>
    {onSaveToWork ? <div className={styles.save}><button type="button" disabled={saving} onClick={() => void save()}>{saving ? "Saving example" : "Save example to my work"}</button><span className={styles.note}>This keeps Diana&apos;s attribution. Review it before hand-in.</span></div> : null}
    {notice ? <p role="status" className={styles.note}>{notice}</p> : null}
    {expanded ? <dialog ref={dialogRef} id={`${id}-expanded`} className={styles.dialog} aria-labelledby={`${id}-expanded-title`} aria-describedby={`${id}-expanded-description`} onCancel={(event) => { event.preventDefault(); setExpanded(false); }} onClose={() => setExpanded(false)}>
      <header className={styles.header}><div><p className={styles.origin}>Diana example</p><h2 id={`${id}-expanded-title`}>{block.title}</h2></div><button type="button" onClick={() => setExpanded(false)}>Close demonstration</button></header>
      <p id={`${id}-expanded-description`} className={styles.description}>{block.description}</p>
      <div className={styles.body}><TeachingBody block={block} /></div>
    </dialog> : null}
  </section>;
}

export function TutorTeachingBlocks({ blocks, onSaveToWork }: Props) {
  const safeBlocks = useMemo(() => parseTutorTeachingBlocks(blocks), [blocks]);
  if (!safeBlocks.length) return null;
  return <div className={styles.root} aria-label="Diana demonstrations">{safeBlocks.map((block) => <TeachingCard key={block.id} block={block} onSaveToWork={onSaveToWork} />)}</div>;
}
