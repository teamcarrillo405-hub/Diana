import { parseVisualAid, type AssignmentVisualAid } from "@/lib/assignment-review";
import { parseTutorResponseEvidence, type TutorResponseEvidence } from "@/lib/ai/tutor-response-evidence";
import { parseVisibleTutorProviderState, type VisibleTutorProviderState } from "@/lib/assignment-help/provider-state";
import { parseTutorTeachingBlocks, type TutorTeachingBlock } from "@/lib/tutor-teaching-blocks";

type TeachingReply = { main: string; steps?: string[]; nextStudentPrompt?: string; visualAid?: AssignmentVisualAid };
export type TutorTurnDetails = {
  teachingBlocks?: TutorTeachingBlock[];
  visualAid?: AssignmentVisualAid;
  evidence?: TutorResponseEvidence;
  providerState?: VisibleTutorProviderState;
  inputMode?: "typed" | "voice";
  sentAt?: number;
  sequence?: number;
};

export function tutorReplyText(reply: TeachingReply): string {
  const parts = [reply.main.trim()];
  if (reply.visualAid?.kind !== "equation_steps") {
    for (const step of reply.steps ?? []) if (step.trim() && !parts.includes(step.trim()) && step.trim() !== reply.nextStudentPrompt?.trim()) parts.push(step.trim());
  }
  if (reply.nextStudentPrompt?.trim() && !parts.includes(reply.nextStudentPrompt.trim())) parts.push(reply.nextStudentPrompt.trim());
  return parts.filter(Boolean).join("\n\n");
}

export function parseTutorTurnDetails(value: unknown): TutorTurnDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw=value as Record<string,unknown>;
  const versioned=raw.schemaVersion===1 && raw.kind==="tutor_turn";
  const legacy=versioned ? raw.visualAid : raw;
  const visual=parseVisualAid(legacy,{kind:"none",title:"",description:"",steps:[]});
  const evidence=versioned ? parseTutorResponseEvidence(raw.evidence) : null;
  const providerState=versioned ? parseVisibleTutorProviderState(raw.providerState) : null;
  const teachingBlocks=versioned ? parseTutorTeachingBlocks(raw.teachingBlocks) : [];
  return {
    ...(visual.kind!=="none" ? {visualAid:visual} : {}),
    ...(teachingBlocks.length ? {teachingBlocks} : {}),
    ...(evidence ? {evidence} : {}), ...(providerState ? {providerState} : {}),
    ...(versioned && (raw.inputMode==="voice" || raw.inputMode==="typed") ? {inputMode:raw.inputMode} : {}),
    ...(versioned && typeof raw.sentAt==="number" && Number.isFinite(raw.sentAt) && raw.sentAt>0 ? {sentAt:raw.sentAt} : {}),
    ...(versioned && typeof raw.sequence==="number" && Number.isSafeInteger(raw.sequence) && raw.sequence>=0 ? {sequence:raw.sequence} : {}),
  };
}

export function serializeTutorTurnDetails(details: TutorTurnDetails): Record<string,unknown> | null {
  const blocks=parseTutorTeachingBlocks(details.teachingBlocks);
  if (!details.visualAid && !blocks.length && !details.evidence && !details.providerState && !details.inputMode && !details.sentAt) return null;
  return {schemaVersion:1,kind:"tutor_turn",visualAid:details.visualAid ?? null,teachingBlocks:blocks,
    evidence:details.evidence ?? null,providerState:details.providerState ?? null,inputMode:details.inputMode ?? "typed",
    sentAt:details.sentAt ?? null,sequence:details.sequence ?? null};
}

export function eightLineComposerHeight(input:{scrollHeight:number;lineHeight:number;padding:number;border:number;minimumLines?:number}) {
  const {lineHeight,padding,border}=input;
  const safeLine=Number.isFinite(lineHeight)&&lineHeight>0 ? lineHeight : 24;
  return Math.min(Math.max(input.scrollHeight+border,safeLine*(input.minimumLines??2)+padding+border),safeLine*8+padding+border);
}

export function isNearConversationBottom(feed:{scrollHeight:number;scrollTop:number;clientHeight:number},threshold=36) {
  return feed.scrollHeight-feed.scrollTop-feed.clientHeight<=threshold;
}
