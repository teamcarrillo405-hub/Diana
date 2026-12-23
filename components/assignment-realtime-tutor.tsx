"use client";

import { AudioLines, Loader2, RotateCcw, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { REALTIME_INPUT_TRANSCRIPTION_UNAVAILABLE } from "@/lib/ai/tutor-realtime-events";
import type { AssignmentReviewField } from "@/lib/assignment-review";
import type { AssignmentRealtimePhase, StudyBuddyRouteSuccess } from "@/lib/assignment-workspace-contracts";
import { parseTutorResponseEvidence } from "@/lib/ai/tutor-response-evidence";
import { parseVisibleTutorProviderState } from "@/lib/assignment-help/provider-state";
import styles from "@/components/student-shell/assignment-voice.module.css";

export type VoiceTutorTranscript = {
  id: string;
  role: "student" | "assistant";
  text: string;
  completionState: "complete" | "interrupted";
  inputMode: "voice";
  sessionId: string;
  sequence: number;
  sessionStartedAt: number;
};

export type VoiceTutorTeachingResponse = StudyBuddyRouteSuccess & {
  turnId: string;
  sessionId: string;
  sequence: number;
  sessionStartedAt: number;
};

type ConversationTurn = { role: "student" | "assistant"; text: string };
type Props = {
  assignmentId: string;
  fields: AssignmentReviewField[];
  problemId?: string;
  sessionKey?: string;
  compact?: boolean;
  disabled?: boolean;
  conversation?: ConversationTurn[];
  onTranscript?: (turn: VoiceTutorTranscript) => void;
  onTeachingResponse?: (payload: VoiceTutorTeachingResponse) => void;
  onActiveChange?: (active: boolean) => void;
};

type RealtimeStartResponse = {
  ok?: boolean;
  clientSecret?: string;
  model?: string;
  realtimeUrl?: string;
  error?: string;
  code?: string;
};

type RealtimeServerEvent = {
  type?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
  item_id?: string;
  delta?: string;
  transcript?: string;
  text?: string;
  item?: { id?: string; role?: string };
  response?: { status?: string };
  error?: { message?: string };
};

type RealtimeReasonResponse = { ok?: boolean; answer?: string; error?: string };
type PendingTranscript = { id: string; role: "student" | "assistant"; text: string; sequence: number };
type VoiceSession = {
  id: string;
  startedAt: number;
  nextSequence: number;
  itemSequences: Map<string, number>;
  pending: Map<string, PendingTranscript>;
  delivered: Map<string, string>;
  interrupted: Set<string>;
  onTranscript?: Props["onTranscript"];
  onTeachingResponse?: Props["onTeachingResponse"];
};

function realtimeFailureMessage(error: unknown): string {
  if (error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "SecurityError")) {
    return "Microphone permission was not allowed. Check browser and Windows microphone permissions, then retry.";
  }
  const message = error instanceof Error ? error.message : "";
  if (message === "realtime_model_unavailable") return "Voice tutor is not enabled for this OpenAI project yet. Your typed chat is still ready.";
  if (message === "realtime_rate_limited") return "Voice tutor is busy right now. Wait a moment, then retry.";
  if (message === "realtime_provider_unavailable") return "Voice tutor is temporarily unavailable. Your typed chat is still ready.";
  if (message === "realtime_offer_rejected") return "Voice tutor could not finish the live connection. Retry once, or use dictation instead.";
  if (message === "microphone_permission_pending") return "Microphone permission is still waiting. Choose Allow in your browser, then retry.";
  if (message.startsWith("Voice tutor") || message.startsWith("Sign in") || message.startsWith("Assignment not found")) return message;
  return "Live voice could not reach Tutoring Academy right now. Retry once, or keep working in typed chat.";
}

function iceGatheringComplete(connection: RTCPeerConnection): Promise<void> {
  if (connection.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      connection.removeEventListener("icegatheringstatechange", onStateChange);
      window.clearTimeout(timeout);
      resolve();
    };
    const onStateChange = () => { if (connection.iceGatheringState === "complete") finish(); };
    const timeout = window.setTimeout(finish, 1800);
    connection.addEventListener("icegatheringstatechange", onStateChange);
  });
}

function phaseLabel(phase: AssignmentRealtimePhase): string {
  if (phase === "connecting") return "Connecting";
  if (phase === "listening") return "Listening";
  if (phase === "thinking") return "Thinking";
  if (phase === "speaking") return "Speaking";
  if (phase === "reconnecting") return "Reconnecting";
  if (phase === "retry") return "Retry live voice";
  return "Live voice";
}

function itemSequence(session: VoiceSession, id: string): number {
  const previous = session.itemSequences.get(id);
  if (previous !== undefined) return previous;
  const sequence = session.nextSequence++;
  session.itemSequences.set(id, sequence);
  return sequence;
}

export function AssignmentRealtimeTutor({ assignmentId, fields, problemId, sessionKey = assignmentId, compact = false, disabled = false, conversation = [], onTranscript, onTeachingResponse, onActiveChange }: Props) {
  const [phase, setPhase] = useState<AssignmentRealtimePhase>("stopped");
  const [status, setStatus] = useState("");
  const [caption, setCaption] = useState("");
  const connectionRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const intentionalStopRef = useRef(false);
  const reconnectCountRef = useRef(0);
  const generationRef = useRef(0);
  const requestControllerRef = useRef<AbortController | null>(null);
  const handledToolCallsRef = useRef(new Set<string>());
  const toolControllersRef = useRef(new Set<AbortController>());
  const voiceSessionRef = useRef<VoiceSession | null>(null);
  const propsRef = useRef({ fields, problemId, conversation, onTranscript, onTeachingResponse, onActiveChange });
  propsRef.current = { fields, problemId, conversation, onTranscript, onTeachingResponse, onActiveChange };

  const flushTranscript = useCallback((session: VoiceSession, itemId: string, completionState: "complete" | "interrupted") => {
    const pending = session.pending.get(itemId);
    if (!pending?.text.trim()) return;
    if (session.interrupted.has(itemId)) completionState = "interrupted";
    const text = pending.text.trim().slice(0, 12_000);
    const fingerprint = `${completionState}:${text}`;
    if (session.delivered.get(itemId) === fingerprint) return;
    session.delivered.set(itemId, fingerprint);
    if (completionState === "interrupted") session.interrupted.add(itemId);
    session.onTranscript?.({
      id: `voice:${session.id}:${itemId}`,
      role: pending.role,
      text,
      completionState,
      inputMode: "voice",
      sessionId: session.id,
      sequence: pending.sequence,
      sessionStartedAt: session.startedAt,
    });
  }, []);

  const flushInterrupted = useCallback(() => {
    const session = voiceSessionRef.current;
    if (!session) return;
    for (const [id, pending] of session.pending) {
      if (pending.role === "assistant" && !session.delivered.has(id)) flushTranscript(session, id, "interrupted");
    }
  }, [flushTranscript]);

  const releaseMedia = useCallback(() => {
    requestControllerRef.current?.abort();
    requestControllerRef.current = null;
    for (const controller of toolControllersRef.current) controller.abort();
    toolControllersRef.current.clear();
    dataChannelRef.current?.close();
    dataChannelRef.current = null;
    const connection = connectionRef.current;
    connectionRef.current = null;
    connection?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
  }, []);

  const completeTool = useCallback(async (event: RealtimeServerEvent) => {
    const callId = event.call_id?.trim();
    if (!callId || !["answer_complex_homework", "show_homework_demo"].includes(event.name ?? "") || handledToolCallsRef.current.has(callId)) return;
    handledToolCallsRef.current.add(callId);
    const channel = dataChannelRef.current;
    const session = voiceSessionRef.current;
    if (!channel || !session) return;
    const controller = new AbortController();
    toolControllersRef.current.add(controller);
    setPhase("thinking");
    setStatus(event.name === "show_homework_demo" ? "Tutoring Academy is preparing a demonstration in your conversation." : "Your tutor is working through that question.");

    let output: string;
    try {
      const parsed = JSON.parse(event.arguments || "{}") as Record<string, unknown>;
      const question = typeof parsed.question === "string" ? parsed.question.trim().slice(0, 1000) : "";
      const reason = typeof parsed.reason === "string" ? parsed.reason.trim().slice(0, 240) : "";
      if (!question) throw new Error("Tutoring Academy did not receive the full question.");
      const current = propsRef.current;
      const isDemonstration = event.name === "show_homework_demo";
      if (isDemonstration && !session.onTeachingResponse) throw new Error("Open the assignment conversation to view a demonstration.");
      const response = await fetch(isDemonstration ? "/api/diana/study-buddy" : "/api/diana/assignment-realtime/reason", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-idempotency-key": `voice:${session.id}:${callId}` },
        signal: controller.signal,
        body: JSON.stringify(isDemonstration ? {
          assignmentId,
          problemId: current.problemId,
          question,
          mode: "guide",
          source: current.fields.map((field) => `${field.label}: ${field.value}`).join("\n\n"),
          conversation: current.conversation,
        } : { assignmentId, problemId: current.problemId, question, reason, fields: current.fields, conversation: current.conversation }),
      });
      if (isDemonstration) {
        const payload = await response.json().catch(() => null) as StudyBuddyRouteSuccess | { ok?: false; error?: string } | null;
        if (!response.ok || !payload?.ok || !payload.response || !parseTutorResponseEvidence(payload.evidence) || !parseVisibleTutorProviderState(payload.providerState)) {
          throw new Error(payload && "error" in payload && payload.error || "Tutoring Academy could not prepare the demonstration.");
        }
        if (controller.signal.aborted || channel !== dataChannelRef.current) return;
        session.onTeachingResponse?.({ ...payload, turnId: `voice:${session.id}:demo:${callId}`, sessionId: session.id, sequence: itemSequence(session, `demo:${callId}`), sessionStartedAt: session.startedAt });
        output = JSON.stringify({ ok: true, displayedInConversation: true, explanation: payload.response.main, steps: payload.response.steps, nextStudentPrompt: payload.response.nextStudentPrompt, teachingBlocks: payload.response.teachingBlocks });
      } else {
        const payload = await response.json().catch(() => ({} as RealtimeReasonResponse)) as RealtimeReasonResponse;
        if (!response.ok || !payload.ok || !payload.answer) throw new Error(payload.error || "Tutoring Academy could not complete the deeper explanation.");
        output = JSON.stringify({ ok: true, answer: payload.answer });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      output = JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Tutoring Academy could not complete the explanation." });
    } finally {
      toolControllersRef.current.delete(controller);
    }
    if (channel !== dataChannelRef.current || channel.readyState !== "open") return;
    channel.send(JSON.stringify({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output } }));
    channel.send(JSON.stringify({ type: "response.create" }));
  }, [assignmentId]);

  const handleRealtimeEvent = useCallback((message: MessageEvent<string>) => {
    let event: RealtimeServerEvent;
    try { event = JSON.parse(message.data) as RealtimeServerEvent; } catch { return; }
    const session = voiceSessionRef.current;
    if (!session) return;
    const itemId = event.item_id || event.item?.id;
    if (itemId && (event.type === "input_audio_buffer.committed" || event.type === "conversation.item.added" || event.type === "conversation.item.created")) itemSequence(session, itemId);
    if (event.type === "conversation.item.input_audio_transcription.completed" && itemId && typeof event.transcript === "string") {
      session.pending.set(itemId, { id: itemId, role: "student", text: event.transcript, sequence: itemSequence(session, itemId) });
      flushTranscript(session, itemId, "complete");
      return;
    }
    if (["response.output_audio_transcript.delta", "response.audio_transcript.delta", "response.output_text.delta", "response.text.delta"].includes(event.type ?? "") && itemId && typeof event.delta === "string" && !session.interrupted.has(itemId)) {
      const previous = session.pending.get(itemId);
      const text = `${previous?.text ?? ""}${event.delta}`.slice(0, 12_000);
      session.pending.set(itemId, { id: itemId, role: "assistant", text, sequence: itemSequence(session, itemId) });
      setCaption(text);
      return;
    }
    if (["response.output_audio_transcript.done", "response.audio_transcript.done", "response.output_text.done", "response.text.done"].includes(event.type ?? "") && itemId) {
      if (!session.interrupted.has(itemId)) {
        const text = event.transcript ?? event.text ?? session.pending.get(itemId)?.text ?? "";
        session.pending.set(itemId, { id: itemId, role: "assistant", text, sequence: itemSequence(session, itemId) });
        setCaption(text);
        flushTranscript(session, itemId, "complete");
      }
      return;
    }
    if (event.type === "response.function_call_arguments.done") { void completeTool(event); return; }
    if (event.type === "input_audio_buffer.speech_started") {
      flushInterrupted();
      setCaption("");
      setPhase("listening");
      setStatus("Listening.");
      return;
    }
    if (event.type === "response.created") { setPhase("thinking"); setStatus("Your tutor is thinking."); return; }
    if (event.type === "response.output_audio.delta" || event.type === "response.audio.delta") { setPhase("speaking"); setStatus("Your tutor is speaking."); return; }
    if (event.type === "response.done") {
      if (event.response?.status === "cancelled" || event.response?.status === "incomplete") flushInterrupted();
      setPhase("listening");
      setStatus("Live voice is listening. Spoken messages are saved in your conversation.");
      setCaption("");
      return;
    }
    if (event.type === REALTIME_INPUT_TRANSCRIPTION_UNAVAILABLE) {
      setStatus("That spoken message could not be transcribed. You can type it or try speaking again.");
      return;
    }
    if (event.type === "error") { flushInterrupted(); setPhase("retry"); setStatus(event.error?.message || "Live voice was interrupted. Retry when you are ready."); releaseMedia(); }
  }, [completeTool, flushInterrupted, flushTranscript, releaseMedia]);

  const stopVoice = useCallback((nextStatus = "Live voice stopped. Your conversation is still here.") => {
    intentionalStopRef.current = true;
    generationRef.current += 1;
    reconnectCountRef.current = 0;
    flushInterrupted();
    releaseMedia();
    setPhase("stopped");
    setStatus(nextStatus);
    setCaption("");
    buttonRef.current?.focus();
  }, [flushInterrupted, releaseMedia]);

  const startVoice = useCallback(async (reconnecting = false) => {
    if (disabled && !reconnecting) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === "undefined") { setPhase("retry"); setStatus("Live voice is not available in this browser."); return; }
    if (!window.isSecureContext) { setPhase("retry"); setStatus("Live voice needs a secure app connection. Refresh Tutoring Academy, then try again."); return; }
    const generation = ++generationRef.current;
    intentionalStopRef.current = false;
    flushInterrupted();
    releaseMedia();
    handledToolCallsRef.current.clear();
    if (!reconnecting || !voiceSessionRef.current) voiceSessionRef.current = { id: crypto.randomUUID(), startedAt: Date.now(), nextSequence: 0, itemSequences: new Map(), pending: new Map(), delivered: new Map(), interrupted: new Set(), onTranscript: propsRef.current.onTranscript, onTeachingResponse: propsRef.current.onTeachingResponse };
    const controller = new AbortController();
    requestControllerRef.current = controller;
    const isCurrent = () => generationRef.current === generation && !intentionalStopRef.current && !controller.signal.aborted;
    setPhase(reconnecting ? "reconnecting" : "connecting");
    setStatus(reconnecting ? "Reconnecting live voice." : "Connecting live voice.");
    setCaption("");
    try {
      const stream = await requestRealtimeMicrophone();
      if (!isCurrent()) { stream.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current = stream;
      const current = propsRef.current;
      // Handle the result immediately so offer failure/cancellation never leaves an unhandled promise.
      const sessionPromise = fetch("/api/diana/assignment-realtime", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-idempotency-key": crypto.randomUUID() },
        signal: controller.signal,
        body: JSON.stringify({ assignmentId, problemId: current.problemId, fields: current.fields, conversation: current.conversation }),
      }).then(async (response) => {
        const payload = await response.json().catch(() => ({} as RealtimeStartResponse)) as RealtimeStartResponse;
        if (!response.ok || !payload.ok || !payload.clientSecret || !payload.model) throw new Error(payload.code || payload.error || "realtime_provider_unavailable");
        return { ok: true as const, value: payload };
      }).catch((error: unknown) => ({ ok: false as const, error }));
      const connection = new RTCPeerConnection();
      connectionRef.current = connection;
      stream.getTracks().forEach((track) => connection.addTrack(track, stream));
      const channel = connection.createDataChannel("oai-events");
      dataChannelRef.current = channel;
      channel.onmessage = (event) => { if (isCurrent()) handleRealtimeEvent(event); };
      connection.ontrack = (event) => { if (isCurrent() && audioRef.current && event.streams[0]) audioRef.current.srcObject = event.streams[0]; };
      connection.onconnectionstatechange = () => {
        if (!isCurrent() || connectionRef.current !== connection) return;
        if (connection.connectionState === "connected") { reconnectCountRef.current = 0; setPhase("listening"); setStatus("Live voice is listening."); return; }
        const interrupted = connection.connectionState === "disconnected" || !["new", "connecting", "connected", "closed"].includes(connection.connectionState);
        if (!interrupted) return;
        if (reconnectCountRef.current < 1) { reconnectCountRef.current += 1; void startVoice(true); }
        else { flushInterrupted(); releaseMedia(); setPhase("retry"); setStatus("Live voice was interrupted. Retry when you are ready."); }
      };
      const offer = await connection.createOffer();
      if (!isCurrent()) return;
      await connection.setLocalDescription(offer);
      await iceGatheringComplete(connection);
      const result = await sessionPromise;
      if (!isCurrent()) return;
      if (!result.ok) throw result.error;
      const start = result.value;
      const answer = await fetch(`${start.realtimeUrl || "https://api.openai.com/v1/realtime/calls"}?model=${encodeURIComponent(start.model!)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${start.clientSecret}`, "Content-Type": "application/sdp" },
        body: connection.localDescription?.sdp || offer.sdp || "",
        signal: controller.signal,
      });
      if (!isCurrent()) return;
      if (!answer.ok) throw new Error("realtime_offer_rejected");
      await connection.setRemoteDescription({ type: "answer", sdp: await answer.text() });
      if (!isCurrent()) return;
      setPhase("listening");
      setStatus("Live voice is listening.");
    } catch (error) {
      if (!isCurrent()) return;
      flushInterrupted();
      releaseMedia();
      setPhase("retry");
      setStatus(realtimeFailureMessage(error));
    }
  }, [assignmentId, disabled, flushInterrupted, handleRealtimeEvent, releaseMedia]);

  useEffect(() => {
    intentionalStopRef.current = true;
    generationRef.current += 1;
    flushInterrupted();
    reconnectCountRef.current = 0;
    releaseMedia();
    voiceSessionRef.current = null;
    setPhase("stopped");
    setStatus("");
    setCaption("");
    return () => { intentionalStopRef.current = true; generationRef.current += 1; flushInterrupted(); releaseMedia(); };
  }, [sessionKey, flushInterrupted, releaseMedia]);

  const running = phase !== "stopped" && phase !== "retry";
  useEffect(() => {
    if (!running) return;
    // A WebRTC call can outlive the tab where the student turns off coaching.
    // Stop locally on withdrawal and recheck the server for other devices.
    let disposed = false;
    let pending: AbortController | undefined;
    const stop = () => stopVoice("Voice stopped. Check coaching permissions in Profile before restarting.");
    const checkAccess = async () => {
      if (pending || disposed) return;
      pending = new AbortController();
      const timeout = window.setTimeout(() => pending?.abort(), 5_000);
      try {
        const response = await fetch("/api/diana/assignment-realtime?assignmentId=" + encodeURIComponent(assignmentId), {
          cache: "no-store", redirect: "error", signal: pending.signal,
        });
        if (!disposed && response.status !== 204) stop();
      } catch {
        if (!disposed) stop();
      } finally {
        window.clearTimeout(timeout);
        pending = undefined;
      }
    };
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("tutoring-academy-coaching") : null;
    if (channel) channel.onmessage = ({ data }) => { if (data === "stop") stop(); };
    const interval = window.setInterval(checkAccess, 15_000);
    window.addEventListener("focus", checkAccess);
    return () => {
      disposed = true;
      pending?.abort();
      channel?.close();
      window.clearInterval(interval);
      window.removeEventListener("focus", checkAccess);
    };
  }, [assignmentId, running, stopVoice]);
  const busy = phase === "connecting" || phase === "reconnecting";
  useEffect(() => { propsRef.current.onActiveChange?.(running); return () => propsRef.current.onActiveChange?.(false); }, [running]);
  const label = phaseLabel(phase);

  return (
    <div className={`sd-assignment-realtime-tutor ${styles.root}`} data-phase={phase} data-active={running || undefined} data-compact={compact || undefined} onKeyDown={(event) => { if (event.key === "Escape" && running) { event.preventDefault(); stopVoice(); } }}>
      <audio ref={audioRef} autoPlay />
      <button ref={buttonRef} type="button" disabled={disabled && !running} onClick={() => running ? stopVoice() : void startVoice(phase === "retry")} aria-pressed={running} aria-label={busy ? "Cancel live voice" : running ? "Stop live voice" : label} title={busy ? "Cancel live voice" : running ? "Stop live voice" : label}>
        {busy ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : running ? <Square size={18} aria-hidden="true" /> : phase === "retry" ? <RotateCcw size={20} aria-hidden="true" /> : <AudioLines size={21} aria-hidden="true" />}
        <span>{busy ? "Cancel" : running ? "End voice" : "Live voice"}</span>
      </button>
      {running ? <span className={styles.phase} aria-hidden="true"><span className={styles.indicator} />{label}</span> : null}
      {status ? <small className={styles.status} role="status" aria-live="polite">{status}</small> : null}
      {caption && running ? <p className={styles.caption} aria-label="Current voice caption">{caption}</p> : null}
    </div>
  );
}

async function requestRealtimeMicrophone(): Promise<MediaStream> {
  let expired = false;
  let timeoutId: number | null = null;
  const request = navigator.mediaDevices.getUserMedia({ audio: true });
  request.then((stream) => { if (expired) stream.getTracks().forEach((track) => track.stop()); }).catch(() => undefined);
  const timeout = new Promise<never>((_, reject) => { timeoutId = window.setTimeout(() => { expired = true; reject(new Error("microphone_permission_pending")); }, 12_000); });
  try { return await Promise.race([request, timeout]); } finally { if (timeoutId !== null) window.clearTimeout(timeoutId); }
}
