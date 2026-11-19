// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TutorTeachingBlocks } from "./tutor-teaching-blocks";
import type { TutorTeachingBlock } from "@/lib/tutor-teaching-blocks";
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(cleanup);
const base = { schemaVersion: 1 as const, id: "teaching-1", title: "Meet at one point", description: "Compare the two given functions." };
const graph: TutorTeachingBlock = { ...base, kind: "function_graph", expressions: [{ expression: "x", label: "First" }, { expression: "4-x", label: "Second" }], viewport: { xMin: 0, xMax: 4, yMin: 0, yMax: 4 }, xLabel: "Time (s)", yLabel: "Position (m)" };

describe("tutor demonstrations", () => {
  it("shows real plotted curves, an exact intersection and an accessible value table", () => {
    const { container } = render(<TutorTeachingBlocks blocks={[graph]} />);
    expect(screen.getByRole("img", { name: /function graph of Position/i })).toBeTruthy();
    expect(container.querySelectorAll("path[data-plot-series]")).toHaveLength(2);
    expect(screen.getByText(/Exact intersection \(2, 2\)/)).toBeTruthy();
    fireEvent.click(screen.getByText("Table of values", { exact: true }));
    const table = screen.getByRole("table", { name: "Sampled curve values" });
    expect(within(table).getByRole("columnheader", { name: "Time (s)" })).toBeTruthy();
    expect(within(table).getAllByRole("row")).toHaveLength(10);
    expect(screen.getByText("Diana example")).toBeTruthy();
  });

  it("demonstrates the actual supplied fraction and geometry instead of fixed icons", () => {
    const { container } = render(<TutorTeachingBlocks blocks={[{ ...base, kind: "fraction", numerator: 2, denominator: 3 }, { ...base, id: "square", title: "A square", kind: "geometry", points: [{ label: "A", x: 0, y: 0 }, { label: "B", x: 2, y: 0 }, { label: "C", x: 2, y: 2 }, { label: "D", x: 0, y: 2 }], closed: true }]} />);
    expect(screen.getByRole("img", { name: /2 over 3/ })).toBeTruthy();
    expect(container.querySelector('[data-teaching-kind="fraction"] svg')!.querySelectorAll("rect")).toHaveLength(3);
    expect(container.querySelector('[data-teaching-kind="geometry"] polygon')!.getAttribute("points")!.split(" ")).toHaveLength(4);
    expect(screen.getByText(/D \(0, 2\)/)).toBeTruthy();
  });

  it("keeps code as inert text, renders equation MathML and permits student-confirmed saving", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const code: TutorTeachingBlock = { ...base, kind: "code", language: "HTML", code: '<img src=x onerror="alert(1)">' };
    const { container } = render(<TutorTeachingBlocks blocks={[code, { ...base, id: "equation", title: "Balance", kind: "equation_steps", steps: [{ expression: "x + 4 = 9", explanation: "Subtract four from both sides." }, { expression: "x = 5", explanation: "Check with the original equation." }] }]} onSaveToWork={save} />);
    expect(container.querySelector("pre img")).toBeNull();
    expect(container.querySelector("math")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "Save example to my work" })[0]);
    await screen.findByRole("status");
    expect(save).toHaveBeenCalledWith(code);
    fireEvent.click(screen.getAllByRole("button", { name: "Expand demonstration" })[0]);
    expect(screen.getByRole("dialog", { name: "Meet at one point" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close demonstration" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens outside the clipped feed, closes on Escape/cancel and restores focus", () => {
    render(<TutorTeachingBlocks blocks={[graph]} />);
    const trigger = screen.getByRole("button", { name: "Expand demonstration" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: graph.title });
    expect(dialog.tagName).toBe("DIALOG");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent(dialog, new Event("cancel", { bubbles: false, cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("lets the student choose one focused demonstration without gating or saving it",()=>{
    const save=vi.fn();
    const equation: TutorTeachingBlock={...base,id:"steps",kind:"equation_steps",title:"Check the substitution",steps:[{expression:"2=4-2",explanation:"Both expressions equal two."}]};
    render(<TutorTeachingBlocks blocks={[graph,equation]} presentation="lesson" onSaveToWork={save}/>);
    const choices=screen.getByRole("group",{name:"Choose a demonstration"});
    expect(within(choices).getByRole("button",{name:graph.title}).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(choices).getByRole("button",{name:equation.title}));
    expect(screen.queryByRole("img",{name:/function graph/i})).toBeNull();
    expect(screen.getByRole("list",{name:"Worked equation steps"})).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(within(choices).getByRole("button",{name:graph.title}));
    expect(screen.getByText("Graph details and values",{exact:true})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Expand demonstration"})).toBeTruthy();
  });

  it("omits malformed stored teaching data without crashing", () => {
    const { container } = render(<TutorTeachingBlocks blocks={[{ ...base, kind: "equation_steps", steps: "not an array" } as unknown as TutorTeachingBlock]} />);
    expect(container.textContent).toBe("");
  });
});
