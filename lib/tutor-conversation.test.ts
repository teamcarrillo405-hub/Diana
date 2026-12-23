import { describe, expect, it } from "vitest";
import { eightLineComposerHeight, isNearConversationBottom, parseTutorTurnDetails, serializeTutorTurnDetails, tutorExplanationText, tutorReplyText } from "./tutor-conversation";

describe("shared tutor conversation",()=>{
  it("retains every teaching move and the explicit understanding question",()=>{
    expect(tutorReplyText({main:"Compare the values.",steps:["Label each axis.","Plot the points.","What do you notice?"],nextStudentPrompt:"What do you notice?"})).toBe("Compare the values.\n\nLabel each axis.\n\nPlot the points.\n\nWhat do you notice?");
  });
  it("stores explicit teaching focus without losing legacy conversation text",()=>{
    const turn={teachingTitle:"Compare two functions",nextStudentPrompt:"Which is greater at x=1?"};
    expect(parseTutorTurnDetails(serializeTutorTurnDetails(turn))).toEqual({...turn,inputMode:"typed"});
    expect(parseTutorTurnDetails({kind:"none",title:"Legacy",description:"",steps:[]})).toEqual({});
    expect(parseTutorTurnDetails({schemaVersion:1,kind:"tutor_turn",teachingTitle:{bad:true},nextStudentPrompt:12})).toEqual({});
  });
  it("moves only the explicit final student question into the response area",()=>{
    expect(tutorExplanationText("Compare the values.\n\nWhich is greater?","Which is greater?")).toBe("Compare the values.");
    expect(tutorExplanationText("Which is greater? Compare the values.","Which is greater?")).toBe("Which is greater? Compare the values.");
    expect(tutorExplanationText("A legacy question?" )).toBe("A legacy question?");
    expect(tutorExplanationText("Which is greater?","Which is greater?")).toBe("");
  });
  it("measures eight lines including padding and border at different reading sizes",()=>{
    expect(eightLineComposerHeight({scrollHeight:500,lineHeight:24,padding:22,border:2})).toBe(216);
    expect(eightLineComposerHeight({scrollHeight:800,lineHeight:37,padding:22,border:2})).toBe(320);
    expect(eightLineComposerHeight({scrollHeight:20,lineHeight:24,padding:22,border:2})).toBe(72);
  });
  it("preserves reading position when not near the newest message",()=>{
    expect(isNearConversationBottom({scrollHeight:1000,scrollTop:200,clientHeight:200})).toBe(false);
    expect(isNearConversationBottom({scrollHeight:1000,scrollTop:780,clientHeight:200})).toBe(true);
  });
  it("rejects malformed visual rows without crashing hydration",()=>{
    const parsed=parseTutorTurnDetails({kind:"equation_steps",title:"Steps",description:"Example",steps:[],equationRows:{bad:true}});
    expect(parsed.visualAid?.equationRows).toBeUndefined();
  });
  it("round trips voice ordering and teaching content with versioned storage",()=>{
    const turn={inputMode:"voice" as const,sentAt:1000,sequence:2,teachingBlocks:[{schemaVersion:1 as const,id:"example",kind:"table" as const,title:"Values",description:"Given data",columns:["x","y"],rows:[["1","2"]]}]};
    expect(parseTutorTurnDetails(serializeTutorTurnDetails(turn))).toEqual(turn);
  });
});
