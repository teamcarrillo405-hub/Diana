// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AssignmentRealtimeTutor } from "./assignment-realtime-tutor";

const accessCheck = (input: RequestInfo | URL) => String(input).startsWith("/api/diana/assignment-realtime?assignmentId=");
const allowed = () => new Response(null, { status: 204 });

class MockDataChannel {
  readyState: RTCDataChannelState = "open";
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  send = vi.fn();
  close = vi.fn(() => { this.readyState = "closed"; });

  emit(payload: Record<string, unknown>) {
    this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(payload) }));
  }
}

class MockPeerConnection {
  static instances: MockPeerConnection[] = [];
  iceGatheringState = "complete";
  connectionState = "new";
  localDescription: RTCSessionDescriptionInit | null = { type: "offer", sdp: "offer-sdp" };
  ontrack: RTCPeerConnection["ontrack"] = null;
  onconnectionstatechange: RTCPeerConnection["onconnectionstatechange"] = null;
  close = vi.fn();
  addTrack = vi.fn();
  dataChannel = new MockDataChannel();
  createDataChannel = vi.fn(() => this.dataChannel as unknown as RTCDataChannel);
  createOffer = vi.fn(async () => ({ type: "offer" as RTCSdpType, sdp: "offer-sdp" }));
  setLocalDescription = vi.fn(async (description: RTCSessionDescriptionInit) => { this.localDescription = description; });
  setRemoteDescription = vi.fn(async () => undefined);
  addEventListener = vi.fn();
  removeEventListener = vi.fn();

  constructor() {
    MockPeerConnection.instances.push(this);
  }

  setConnectionState(value: RTCPeerConnectionState) {
    this.connectionState = value;
    this.onconnectionstatechange?.call(this as unknown as RTCPeerConnection, new Event("connectionstatechange"));
  }
}

const assignmentId = "11111111-1111-4111-8111-111111111111";

describe("AssignmentRealtimeTutor", () => {
  const stopTrack = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    MockPeerConnection.instances = [];
    vi.stubGlobal("RTCPeerConnection", MockPeerConnection);
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })) },
    });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (accessCheck(input)) return Promise.resolve(allowed());
      if (String(input) === "/api/diana/assignment-realtime") {
        return new Response(JSON.stringify({ ok: true, clientSecret: "client-secret", model: "gpt-realtime", realtimeUrl: "https://api.openai.test/realtime" }), { headers: { "Content-Type": "application/json" } });
      }
      if (String(input) === "/api/diana/assignment-realtime/reason") {
        return new Response(JSON.stringify({ ok: true, answer: "Subtract 5 from both sides, then tell me what remains." }), { headers: { "Content-Type": "application/json" } });
      }
      return new Response("answer-sdp", { status: 200, headers: { "Content-Type": "application/sdp" } });
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("connects, announces listening, and stops cleanly", async () => {
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} sessionKey="problem-1" fields={[{ label: "Problem", value: "2x = 10" }]} />);

    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    expect(await screen.findByRole("button", { name: "Stop live voice" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Live voice is listening.");
    expect(fetch).toHaveBeenCalledWith("/api/diana/assignment-realtime", expect.objectContaining({ method: "POST" }));

    fireEvent.click(screen.getByRole("button", { name: "Stop live voice" }));
    expect(screen.getByRole("button", { name: "Live voice" })).toBeTruthy();
    expect(stopTrack).toHaveBeenCalled();
    expect(MockPeerConnection.instances[0]?.close).toHaveBeenCalled();
  });

  it("closes the microphone and the active connection when another device withdraws consent", async () => {
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    fireEvent.focus(window);
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/coaching permission/));
    expect(stopTrack).toHaveBeenCalled();
    expect(MockPeerConnection.instances[0]?.close).toHaveBeenCalled();
  });

  it("prepares WebRTC while the protected voice session is being created", async () => {
    let resolveSession: ((response: Response) => void) | undefined;
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
      if (accessCheck(input)) return Promise.resolve(allowed());
      if (String(input) === "/api/diana/assignment-realtime") {
        return new Promise<Response>((resolve) => {
          resolveSession = resolve;
        });
      }
      return Promise.resolve(new Response("answer-sdp", { status: 200, headers: { "Content-Type": "application/sdp" } }));
    }));
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[{ label: "Problem", value: "2x = 10" }]} />);

    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));

    await waitFor(() => expect(MockPeerConnection.instances[0]?.createOffer).toHaveBeenCalled());
    expect(resolveSession).toBeDefined();

    resolveSession?.(new Response(JSON.stringify({
      ok: true,
      clientSecret: "client-secret",
      model: "gpt-realtime",
      realtimeUrl: "https://api.openai.test/realtime",
    }), { headers: { "Content-Type": "application/json" } }));

    expect(await screen.findByRole("button", { name: "Stop live voice" })).toBeTruthy();
  });

  it("keeps voice inline so the prompt and demonstration remain visible", async () => {
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[{ label: "Problem", value: "2x = 10" }]} />);

    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));

    expect(await screen.findByRole("button", { name: "Stop live voice" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /Live tutoring/iu })).toBeNull();
    expect(document.querySelector(".sd-assignment-live-voice-overlay")).toBeNull();
    expect(screen.getByText("Listening")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop live voice" }));
  });

  it("releases the microphone when the active problem changes", async () => {
    const { rerender } = render(<AssignmentRealtimeTutor assignmentId={assignmentId} sessionKey="problem-1" fields={[{ label: "Problem", value: "2x = 10" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });

    rerender(<AssignmentRealtimeTutor assignmentId={assignmentId} sessionKey="problem-2" fields={[{ label: "Problem", value: "4x = 20" }]} />);

    await waitFor(() => expect(screen.getByRole("button", { name: "Live voice" })).toBeTruthy());
    expect(stopTrack).toHaveBeenCalled();
    expect(MockPeerConnection.instances[0]?.close).toHaveBeenCalled();
  });

  it("reconnects once when the live session is interrupted", async () => {
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} sessionKey="problem-1" fields={[{ label: "Problem", value: "2x = 10" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });

    MockPeerConnection.instances[0]?.setConnectionState("disconnected");

    await waitFor(() => expect(MockPeerConnection.instances).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop live voice" })).toBeTruthy());
    expect(screen.getByRole("status").textContent).toBe("Live voice is listening.");
    expect(MockPeerConnection.instances[0]?.close).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("offers retry when microphone permission is denied", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => { throw new DOMException("Denied", "NotAllowedError"); }) },
    });
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[{ label: "Problem", value: "2x = 10" }]} />);

    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));

    expect(await screen.findByRole("button", { name: "Retry live voice" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/Microphone permission/iu);
  });

  it("checks assignment access before requesting the microphone or creating a session", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 403 }));
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/coaching permission/));
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(accessCheck(vi.mocked(fetch).mock.calls[0][0])).toBe(true);
  });

  it("checks microphone permission before creating a Realtime session", async () => {
    const getUserMedia = vi.fn(async () => { throw new DOMException("Denied", "NotAllowedError"); });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[{ label: "Problem", value: "2x = 10" }]} />);

    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));

    await screen.findByRole("button", { name: "Retry live voice" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(accessCheck(vi.mocked(fetch).mock.calls[0][0])).toBe(true);
  });

  it("shows the provider reason when a Realtime session cannot start", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => accessCheck(input) ? allowed() : new Response(JSON.stringify({
      ok: false,
      code: "realtime_model_unavailable",
      error: "Voice tutor is not enabled for this OpenAI project yet.",
    }), { status: 503, headers: { "Content-Type": "application/json" } })));
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[{ label: "Problem", value: "2x = 10" }]} />);

    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));

    await screen.findByRole("button", { name: "Retry live voice" });
    expect(screen.getByRole("status").textContent).toMatch(/not enabled/iu);
  });

  it("routes advanced questions through the grounded reasoning bridge once", async () => {
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[{ label: "Problem", value: "3x + 5 = 20" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });

    const channel = MockPeerConnection.instances[0]?.dataChannel;
    channel?.emit({
      type: "response.function_call_arguments.done",
      call_id: "call-1",
      name: "answer_complex_homework",
      arguments: JSON.stringify({ question: "Why does subtracting five preserve equality?", reason: "conceptual explanation" }),
    });
    channel?.emit({
      type: "response.function_call_arguments.done",
      call_id: "call-1",
      name: "answer_complex_homework",
      arguments: JSON.stringify({ question: "Why does subtracting five preserve equality?" }),
    });

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      "/api/diana/assignment-realtime/reason",
      expect.objectContaining({ method: "POST" }),
    ));
    await waitFor(() => expect(channel?.send).toHaveBeenCalledTimes(2));
    expect(channel?.send).toHaveBeenNthCalledWith(1, expect.stringContaining("function_call_output"));
    expect(channel?.send).toHaveBeenNthCalledWith(2, JSON.stringify({ type: "response.create" }));
    expect((fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => url === "/api/diana/assignment-realtime/reason")).toHaveLength(1);
  });

  it("reflects thinking and speaking phases without disabling Stop", async () => {
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[{ label: "Problem", value: "3x + 5 = 20" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });
    const channel = MockPeerConnection.instances[0]?.dataChannel;

    channel?.emit({ type: "response.created" });
    await waitFor(() => expect(screen.getByText("Thinking")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Stop live voice" })).toBeTruthy();

    channel?.emit({ type: "response.output_audio.delta" });
    await waitFor(() => expect(screen.getByText("Speaking")).toBeTruthy());

    channel?.emit({ type: "response.done" });
    await waitFor(() => expect(screen.getByText("Listening")).toBeTruthy());
  });

  it("cancels while microphone permission is pending without creating a paid session", async () => {
    let resolveMicrophone: ((stream: MediaStream) => void) | undefined;
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn(() => new Promise<MediaStream>((resolve) => { resolveMicrophone = resolve; })) } });
    const active = vi.fn();
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} onActiveChange={active} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await waitFor(() => expect(resolveMicrophone).toBeDefined());
    fireEvent.click(await screen.findByRole("button", { name: "Cancel live voice" }));
    expect(screen.getByRole("button", { name: "Live voice" })).toBeTruthy();
    await act(async () => { resolveMicrophone?.({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream); });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(accessCheck(vi.mocked(fetch).mock.calls[0][0])).toBe(true);
    expect(stopTrack).toHaveBeenCalled();
    expect(active).toHaveBeenLastCalledWith(false);
  });

  it("cancels a pending session and ignores its late reply", async () => {
    let resolveSession: ((response: Response) => void) | undefined;
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => accessCheck(input) ? Promise.resolve(allowed()) : String(input) === "/api/diana/assignment-realtime" ? new Promise<Response>((resolve) => { resolveSession = resolve; }) : Promise.resolve(new Response("answer-sdp"))));
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await waitFor(() => expect(MockPeerConnection.instances).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Cancel live voice" }));
    await act(async () => { resolveSession?.(new Response(JSON.stringify({ ok: true, clientSecret: "client-secret", model: "gpt-realtime" }))); });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(MockPeerConnection.instances[0]?.setRemoteDescription).not.toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Live voice" })).toBeTruthy();
  });

  it("shares typed history and the selected problem when starting voice", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} problemId={problemId} fields={[]} conversation={[{ role: "student", text: "I understand subtracting now." }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });
    const call = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => url === "/api/diana/assignment-realtime");
    expect(JSON.parse(call?.[1].body)).toMatchObject({ problemId, conversation: [{ role: "student", text: "I understand subtracting now." }] });
  });

  it("saves stable voice turns once and orders delayed input transcription by sequence", async () => {
    const onTranscript = vi.fn();
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} onTranscript={onTranscript} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });
    const channel = MockPeerConnection.instances[0]!.dataChannel;
    act(() => {
      channel.emit({ type: "input_audio_buffer.committed", item_id: "student-1" });
      channel.emit({ type: "response.output_audio_transcript.delta", item_id: "diana-1", delta: "Subtract " });
      channel.emit({ type: "response.output_audio_transcript.delta", item_id: "diana-1", delta: "five." });
      channel.emit({ type: "response.output_audio_transcript.done", item_id: "diana-1", transcript: "Subtract five." });
      channel.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "student-1", transcript: "What do I do first?" });
      channel.emit({ type: "response.output_audio_transcript.done", item_id: "diana-1", transcript: "Subtract five." });
      channel.emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "student-1", transcript: "What do I do first?" });
    });
    expect(onTranscript).toHaveBeenCalledTimes(2);
    const turns = onTranscript.mock.calls.map(([turn]) => turn).sort((a,b) => a.sequence - b.sequence);
    expect(turns).toEqual([
      expect.objectContaining({ role: "student", text: "What do I do first?", sequence: 0, completionState: "complete", inputMode: "voice" }),
      expect.objectContaining({ role: "assistant", text: "Subtract five.", sequence: 1, completionState: "complete", inputMode: "voice" }),
    ]);
    expect(turns[0].sessionId).toBe(turns[1].sessionId);
    expect(typeof turns[0].sessionStartedAt).toBe("number");
  });

  it("retains an interrupted caption when the student stops or speaks over Tutoring Academy", async () => {
    const onTranscript = vi.fn();
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} onTranscript={onTranscript} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });
    const channel = MockPeerConnection.instances[0]!.dataChannel;
    act(() => channel.emit({ type: "response.output_audio_transcript.delta", item_id: "diana-partial", delta: "Start by subtracting" }));
    expect(screen.getByLabelText("Current voice caption").textContent).toBe("Start by subtracting");
    act(() => channel.emit({ type: "input_audio_buffer.speech_started" }));
    expect(onTranscript).toHaveBeenCalledWith(expect.objectContaining({ text: "Start by subtracting", completionState: "interrupted" }));
    act(() => channel.emit({ type: "response.output_audio_transcript.done", item_id: "diana-partial", transcript: "Start by subtracting five, and x is five." }));
    expect(onTranscript).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Stop live voice" }));
    expect(onTranscript).toHaveBeenCalledTimes(1);
  });

  it("routes show-me through the typed tutor and delivers the validated teaching envelope", async () => {
    const onTeachingResponse = vi.fn();
    const evidence = { verificationLevel: "ai_guidance", confidence: 0.5, validatedAnchors: [], verifierResult: null, limitations: [], escalationReason: null };
    const providerState = { availability: "available", visible: false, title: null, message: null, reasonCode: null, retryable: false, retryAfterSeconds: null, verificationLevelCap: "tool_checked", confidenceCap: 1, escalationReason: null };
    const standardFetch = fetch;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => String(input) === "/api/diana/study-buddy" ? new Response(JSON.stringify({ ok: true, response: { title: "Two curves", main: "The curves meet here.", reason: "Same x and y", steps: ["Inspect the crossing."], anchor: "Current problem", teachingBlocks: [] }, evidence, providerState })) : standardFetch(input, init)));
    const problemId = "22222222-2222-4222-8222-222222222222";
    render(<AssignmentRealtimeTutor assignmentId={assignmentId} problemId={problemId} fields={[]} onTeachingResponse={onTeachingResponse} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });
    const channel = MockPeerConnection.instances[0]!.dataChannel;
    act(() => {
      channel.emit({ type: "response.function_call_arguments.done", name: "show_homework_demo", call_id: "demo-1", arguments: JSON.stringify({ question: "Show y=x and y=2-x", reason: "See the intersection" }) });
      channel.emit({ type: "response.function_call_arguments.done", name: "show_homework_demo", call_id: "demo-1", arguments: JSON.stringify({ question: "Show y=x and y=2-x" }) });
    });
    await waitFor(() => expect(onTeachingResponse).toHaveBeenCalledOnce());
    expect(onTeachingResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: true, response: expect.objectContaining({ title: "Two curves" }), evidence, providerState, turnId: expect.stringContaining("demo:demo-1") }));
    const call = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(([url]) => url === "/api/diana/study-buddy");
    expect(JSON.parse(call?.[1].body)).toMatchObject({ problemId, assignmentId, question: "Show y=x and y=2-x" });
    expect(call?.[1].headers["x-idempotency-key"]).toContain("demo-1");
    expect(channel.send).toHaveBeenCalledWith(expect.stringContaining("displayedInConversation"));
  });


  it("blocks starting voice during a typed reply while keeping End available", async () => {
    const { rerender } = render(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} disabled />);
    expect(screen.getByRole("button", { name: "Live voice" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    expect(fetch).not.toHaveBeenCalled();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    rerender(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Live voice" }));
    await screen.findByRole("button", { name: "Stop live voice" });
    rerender(<AssignmentRealtimeTutor assignmentId={assignmentId} fields={[]} disabled />);
    expect(screen.getByRole("button", { name: "Stop live voice" })).not.toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Stop live voice" }));
    expect(stopTrack).toHaveBeenCalled();
  });

});
