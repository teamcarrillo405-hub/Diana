"use server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { parseTutorTurnDetails } from "@/lib/tutor-conversation";
import { tutorTeachingBlockToArtifact } from "@/lib/tutor-teaching-blocks";
import { loadAssignmentHomeworkKernel } from "@/lib/assignment-help/server-understanding";
import { saveAssignmentArtifactBlock } from "./hm-actions";

const Input=z.object({assignmentId:z.string().uuid(),problemId:z.string().uuid(),clientTurnId:z.string().min(1).max(160),blockId:z.string().min(1).max(128),studentConfirmed:z.literal(true)});
export async function saveTutorExampleToWork(input:z.infer<typeof Input>):Promise<{ok:true}|{ok:false;error:string}> {
  const parsed=Input.safeParse(input);if(!parsed.success)return {ok:false,error:"Choose the example you want to save."};
  const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();
  if(!user)return {ok:false,error:"Sign in again to save this example."};
  const {data:problem,error:problemError}=await supabase.from("assignment_problems").select("id")
    .eq("id",parsed.data.problemId).eq("assignment_id",parsed.data.assignmentId).eq("owner_id",user.id).maybeSingle();
  if(problemError||!problem)return {ok:false,error:"This problem is not available in this account."};
  const {data:turn,error}=await supabase.from("assignment_problem_messages").select("visual_aid,completion_state")
    .eq("owner_id",user.id).eq("assignment_id",parsed.data.assignmentId).eq("problem_id",parsed.data.problemId)
    .eq("role","assistant").eq("client_turn_id",parsed.data.clientTurnId).maybeSingle();
  if(error||!turn||turn.completion_state!=="complete")return {ok:false,error:"Wait until this example has synced, then save it again."};
  const block=parseTutorTurnDetails(turn.visual_aid).teachingBlocks?.find(item=>item.id===parsed.data.blockId);
  const artifact=block ? tutorTeachingBlockToArtifact(block) : null;
  if(!artifact)return {ok:false,error:"This example is not available in the saved conversation."};
  const kernel=await loadAssignmentHomeworkKernel({supabase,ownerId:user.id,assignmentId:parsed.data.assignmentId,eventSource:"assignment_workspace"});
  if(!kernel)return {ok:false,error:"This assignment is not available in this account."};
  const key="diana-example-"+createHash("sha256").update(parsed.data.problemId+":"+parsed.data.clientTurnId+":"+parsed.data.blockId).digest("hex").slice(0,32);
  return saveAssignmentArtifactBlock({assignmentId:parsed.data.assignmentId,artifactType:kernel.profile.artifactType,block:{...artifact,key,type:artifact.type,capability:artifact.capability,position:artifact.position??180,label:artifact.label,plainText:"Tutor example, selected by the student.\n"+(artifact.plainText??""),sourceAnchors:artifact.sourceAnchors??[],content:{...artifact.content,studentConfirmed:true,originProblemId:parsed.data.problemId,originTurnId:parsed.data.clientTurnId}}});
}
