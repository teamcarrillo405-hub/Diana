import { describe, expect, it } from "vitest";
import {
  buildFallbackStudyArtifact,
  extractStudyTerms,
  parseStudyArtifactResponse,
  isUsableGeneratedArtifact,
  withEditedCards,
} from "./artifacts";

describe("study artifacts", () => {
  const sourceText = [
    "Photosynthesis converts light energy into chemical energy stored in glucose.",
    "Chlorophyll absorbs light in the chloroplast.",
    "Carbon dioxide and water are reactants, while glucose and oxygen are products.",
  ].join(" ");

  it("parses valid AI JSON while preserving trusted source metadata", () => {
    const artifact = parseStudyArtifactResponse(
      JSON.stringify({
        title: "Photosynthesis check",
        summary: "Practice the inputs, outputs, and location.",
        guide: [{ heading: "Core idea", bullets: ["Light energy becomes chemical energy."] }],
        quiz: [{
          question: "Where does photosynthesis happen?",
          choices: ["Chloroplast", "Nucleus"],
          answer: "Chloroplast",
          hint: "Look for the organelle.",
          sourceAnchor: "Note line 2",
        }],
        cards: [{ front: "Define chlorophyll", back: "A pigment that absorbs light.", sourceAnchor: "Note line 2" }],
        nextSteps: ["Try one recall question."],
        trustNote: "Built from notes.",
        authorshipReceipt: "Tutoring Academy created practice only.",
      }),
      {
        type: "practice_test",
        sourceTitle: "Biology notes",
        sourceType: "note",
        mode: "retrieval_quiz",
        sourceText,
      },
    );

    expect(artifact.title).toBe("Photosynthesis check");
    expect(artifact.sourceTitle).toBe("Biology notes");
    expect(artifact.sourceType).toBe("note");
    expect(artifact.quiz[0].question).toContain("photosynthesis");
    expect(artifact.cards[0].front).toContain("chlorophyll");
    expect(artifact.practiceSettings.questionCount).toBe(8);
    expect(artifact.reviewLoop.steps.map((step) => step.stage)).toContain("review");
    expect(artifact.visualBreakdown?.sourceAnchored).toBe(true);
    expect(artifact.visualBreakdown?.storyboard.altText).toContain("source");
    expect(artifact.authorshipReceiptDetail.finalWorkProtected).toBe(true);
  });

  it("falls back to active recall when AI output is not parseable", () => {
    const artifact = parseStudyArtifactResponse("not json", {
      type: "flashcard_set",
      sourceTitle: "Biology notes",
      sourceType: "note",
      mode: "flashcard_builder",
      sourceText,
    });

    expect(artifact.title).toContain("Recall");
    expect(artifact.cards.length).toBeGreaterThan(0);
    expect(artifact.authorshipReceipt).toContain("Student source material");
  });

  it("extracts repeated study terms without filler words", () => {
    expect(extractStudyTerms("Energy energy glucose water water because the class notes mention glucose.")).toEqual(
      expect.arrayContaining(["Energy", "Glucose", "Water"]),
    );
    expect(extractStudyTerms("because this that with your")).toEqual([]);
  });

  it("builds practice-test fallback with source anchored questions", () => {
    const artifact = buildFallbackStudyArtifact({
      type: "practice_test",
      sourceTitle: "Biology notes",
      sourceType: "note",
      mode: "retrieval_quiz",
      sourceText,
    });

    expect(artifact.quiz[0].hint).toContain("source");
    expect(artifact.nextSteps[0]).toContain("question");
    expect(artifact.trustNote).toContain("class material");
    expect(artifact.reviewLoop.nextSupportUse).toContain("recall ratings");
  });

  it("honors the requested practice quiz length", () => {
    const artifact = buildFallbackStudyArtifact({
      type: "practice_test",
      sourceTitle: "Biology notes",
      sourceType: "note",
      mode: "retrieval_quiz",
      sourceText,
      questionCount: 15,
    });

    expect(artifact.quiz).toHaveLength(15);
    expect(artifact.practiceSettings.questionCount).toBe(15);
  });

  it("prefers concrete assignment and rubric anchors when present", () => {
    const artifact = buildFallbackStudyArtifact({
      type: "flashcard_set",
      sourceTitle: "DBQ essay",
      sourceType: "assignment",
      mode: "flashcard_builder",
      sourceText: [
        "Assignment: DBQ essay",
        "Prompt:\nUse two documents to support a claim. Explain source reliability.",
        "Rubric:\nUse evidence from documents.\nExplain reasoning.",
      ].join("\n\n"),
    });

    const anchors = artifact.cards.map((card) => card.sourceAnchor).join(" ");
    expect(anchors).toContain("Assignment prompt sentence");
    expect(anchors).toContain("Rubric line");
  });

  it("tracks student edits before cards enter review", () => {
    const artifact = buildFallbackStudyArtifact({
      type: "flashcard_set",
      sourceTitle: "Biology notes",
      sourceType: "note",
      mode: "flashcard_builder",
      sourceText,
    });
    const edited = withEditedCards(artifact, [
      { ...artifact.cards[0], front: "Explain chlorophyll in your own words" },
    ], "2026-06-03T00:00:00.000Z");

    expect(edited.editState.cardsReviewed).toBe(1);
    expect(edited.editState.cardsEdited).toBe(1);
    expect(edited.reviewLoop.masterySignal).toBe("getting_there");
    expect(edited.authorshipReceiptDetail.studentActions.join(" ")).toContain("Edited card wording");
  });
});

describe("generated artifact validation", () => {
  it("rejects missing, duplicate, or incomplete questions without filling them with fallback text", () => {
    expect(isUsableGeneratedArtifact("not json", "practice_test", 3)).toBe(false);
    expect(isUsableGeneratedArtifact(JSON.stringify({quiz:[null]}), "practice_test")).toBe(false);
    expect(isUsableGeneratedArtifact(JSON.stringify({quiz:[{question:"A?",answer:"B"},{question:"A?",answer:"C"}]}), "practice_test",2)).toBe(false);
    expect(isUsableGeneratedArtifact(JSON.stringify({quiz:[{question:"A?",answer:"B"}]}), "practice_test",3)).toBe(false);
  });
  it("keeps all twenty distinct generated questions", () => {
    const raw = JSON.stringify({quiz:Array.from({length:20},(_,index)=>({question:`Question ${index+1}?`,answer:`Answer ${index+1}`}))});
    expect(isUsableGeneratedArtifact(raw,"practice_test",20)).toBe(true);
    const artifact = parseStudyArtifactResponse(raw,{type:"practice_test",sourceTitle:"Biology",sourceType:"note",mode:"retrieval_quiz",sourceText:"Cell structure material",questionCount:20});
    expect(artifact.quiz).toHaveLength(20);
  });
});
