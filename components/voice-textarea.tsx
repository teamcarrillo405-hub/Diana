"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, RefreshCw, SlidersHorizontal } from "lucide-react";
import { transcribeVoiceBlob } from "@/components/voice-textarea-actions";
import { canStartAssignmentVoice, monitorAssignmentVoice, VOICE_PERMISSION_NOTICE } from "@/lib/ai/assignment-voice-access";

type SpeechRecognitionInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: Event) => void) | null;
  onend: (() => void) | null;
};

/**
 * Textarea with a microphone button for dictation.
 *
 * provider='browser' (default): uses browser Web Speech API — Chromium/Safari only.
 * provider='openai': uses MediaRecorder + Whisper STT via transcribe-voice Edge Function.
 *   Supported check: navigator.mediaDevices.getUserMedia (available in all modern browsers).
 *
 * The mic button uses `danger` (amber) styling — calm invariant maintained, no red.
 */
export function VoiceTextarea(
  props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
    onTranscript?: (full: string) => void;
    provider?: "browser" | "openai";
    speechLang?: string;
    showDeviceStatus?: boolean;
    dictationLabel?: string;
    assignmentId?: string;
  },
) {
  const {
    onTranscript,
    provider = "browser",
    speechLang = "en-US",
    showDeviceStatus = false,
    dictationLabel = "Start recording",
    assignmentId,
    ...rest
  } = props;
  const [recording, setRecording] = useState(false);
  const [supported, setSupported] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [checkingMic, setCheckingMic] = useState(false);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [permissionState, setPermissionState] = useState<"checking" | "ready" | "needs_permission" | "waiting" | "blocked" | "unsupported">("checking");
  const [status, setStatus] = useState("Checking microphone access.");
  const [voiceError, setVoiceError] = useState("");
  const [inputLevel, setInputLevel] = useState(0);
  const [recordingMicLabel, setRecordingMicLabel] = useState("selected microphone");

  // Browser path
  const recogRef = useRef<SpeechRecognitionInstance | null>(null);

  // OpenAI path
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const captureRef = useRef<AbortController | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const meterCleanupRef = useRef<(() => void) | null>(null);
  const peakInputLevelRef = useRef(0);
  const recordingStartedAtRef = useRef<number | null>(null);
  const recordingMicLabelRef = useRef("selected microphone");

  const cleanupInputMeter = useCallback(() => {
    meterCleanupRef.current?.();
    meterCleanupRef.current = null;
  }, []);

  const stopInputMeter = useCallback(() => {
    cleanupInputMeter();
    activeStreamRef.current?.getTracks().forEach((track) => track.stop());
    activeStreamRef.current = null;
  }, [cleanupInputMeter]);

  useEffect(() => {
    if (provider === "openai") {
      // OpenAI mode: supported if getUserMedia is available
      const ok =
        typeof navigator !== "undefined" &&
        !!navigator.mediaDevices?.getUserMedia;
      setSupported(ok);
      setPermissionState(ok ? "needs_permission" : "unsupported");
      setStatus(ok ? "Choose a microphone, then start listening." : "Microphone capture is not available here.");
      return;
    }

    // Browser mode: supported if SpeechRecognition API is available
    const SR = getSpeechRecognitionClass();
    if (!SR) {
      setSupported(false);
      setPermissionState("unsupported");
      setStatus("Browser dictation is not available here. Use typed fallback or recorded transcription.");
      return;
    }
    setSupported(true);
    setPermissionState("needs_permission");
    setStatus("Click the mic button to allow dictation.");
    const rec = new SR();
    rec.lang = speechLang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (event) => {
      let chunk = "";
      for (let i = 0; i < event.results.length; i++) {
        if (event.results[i].isFinal) chunk += event.results[i][0].transcript + " ";
      }
      if (chunk && onTranscript) onTranscript(chunk.trim());
      if (chunk) setStatus("Captured speech into the note.");
    };
    rec.onend = () => {
      stopInputMeter();
      setRecording(false);
      setStatus("Dictation stopped.");
    };
    rec.onerror = () => {
      stopInputMeter();
      setRecording(false);
      setStatus("Dictation stopped before text came through. Check the selected system microphone.");
    };
    recogRef.current = rec;
    return () => {
      rec.stop();
      stopInputMeter();
    };
  }, [onTranscript, provider, speechLang, stopInputMeter]);

  const refreshDevices = useCallback(async (requestPermission: boolean) => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setPermissionState("unsupported");
      setStatus("This browser cannot list microphone options.");
      return;
    }

    let permissionStream: MediaStream | null = null;
    try {
      if (requestPermission) {
        const audio: MediaTrackConstraints | boolean = selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId } }
          : true;
        permissionStream = await requestAudioStream(audio);
        setPermissionState("ready");
      }

      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInputs = devices.filter((device) => device.kind === "audioinput");
      setMicDevices(audioInputs);
      if (audioInputs.length === 0) {
        setStatus("No microphone input was found.");
        setPermissionState("blocked");
      } else if (audioInputs.some((device) => device.label)) {
        setStatus("Microphone options are ready.");
        setPermissionState("ready");
      } else {
        setStatus("Microphone labels are hidden until access is allowed.");
        setPermissionState("needs_permission");
      }
    } catch (error) {
      console.error("Microphone permission check failed:", error);
      setPermissionState("blocked");
      setStatus("Microphone access was not allowed. Check Windows input privacy and app permission.");
    } finally {
      permissionStream?.getTracks().forEach((track) => track.stop());
    }
  }, [selectedDeviceId]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return;
    void refreshDevices(false);

    function handleDeviceChange() {
      void refreshDevices(false);
    }

    navigator.mediaDevices.addEventListener?.("devicechange", handleDeviceChange);
    return () => navigator.mediaDevices.removeEventListener?.("devicechange", handleDeviceChange);
  }, [refreshDevices]);

  const discardRecording = useCallback(() => {
    captureRef.current?.abort();
    captureRef.current = null;
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.ondataavailable = null;
      recorder.stop();
    }
    chunksRef.current = [];
    stopInputMeter();
  }, [stopInputMeter]);

  useEffect(() => discardRecording, [assignmentId, discardRecording]);
  const capturing = checkingMic || recording || transcribing;
  useEffect(() => {
    if (!assignmentId || !capturing || provider !== "openai") return;
    return monitorAssignmentVoice(assignmentId, () => {
      discardRecording();
      setCheckingMic(false);
      setTranscribing(false);
      setRecording(false);
      setVoiceError(VOICE_PERMISSION_NOTICE);
      setStatus(VOICE_PERMISSION_NOTICE);
    });
  }, [assignmentId, capturing, discardRecording, provider]);

  async function checkSelectedMic() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionState("unsupported");
      setStatus("This app cannot access microphone input here.");
      return;
    }

    setCheckingMic(true);
    stopInputMeter();
    peakInputLevelRef.current = 0;

    try {
      const audio: MediaTrackConstraints | boolean = selectedDeviceId
        ? { deviceId: { exact: selectedDeviceId } }
        : true;
      const stream = await requestAudioStream(audio);
      activeStreamRef.current = stream;
      const trackLabel = stream.getAudioTracks()[0]?.label || selectedMicLabel() || "system default microphone";
      setPermissionState("ready");
      setStatus(`Testing ${trackLabel}. Speak now and watch the level bar.`);
      startInputMeter(stream);
      await delay(4000);
      const peakLevel = peakInputLevelRef.current;
      if (peakLevel >= MIN_USABLE_INPUT_LEVEL) {
        setStatus(`Your tutor heard ${trackLabel}. Press Start recording, speak, then press Stop and transcribe.`);
      } else {
        setStatus(`Your tutor opened ${trackLabel}, but did not hear a usable signal. Check the Windows input level, camera mic mute, or choose another input.`);
      }
    } catch (error) {
      console.error("Selected microphone check failed:", error);
      setPermissionState("blocked");
      setStatus("That microphone did not start. Choose another input or check Windows input privacy.");
    } finally {
      stopInputMeter();
      setCheckingMic(false);
    }
  }

  async function toggleOpenAI() {
    if (recording) {
      stopOpenAIRecording();
    } else {
      await startOpenAIRecording();
    }
  }

  async function startOpenAIRecording() {
    if (recording || transcribing || checkingMic) return;

    setVoiceError("");

    if (!window.isSecureContext) {
      setPermissionState("blocked");
      setStatus("Voice recording needs a secure app connection. Refresh Tutoring Academy, then try again.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setPermissionState("unsupported");
      setStatus("This browser can use the microphone, but cannot record audio for transcription. Type your message instead.");
      return;
    }

    const capture = new AbortController();
    captureRef.current = capture;
    setCheckingMic(true);
    try {
      if (assignmentId && !await canStartAssignmentVoice(assignmentId, capture.signal)) {
        if (capture.signal.aborted) return;
        setVoiceError(VOICE_PERMISSION_NOTICE);
        setStatus(VOICE_PERMISSION_NOTICE);
        return;
      }
      const audio: MediaTrackConstraints | boolean = selectedDeviceId
        ? { deviceId: { exact: selectedDeviceId } }
        : true;
      const stream = await requestAudioStream(audio);
      if (capture.signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      activeStreamRef.current = stream;
      const mediaRecorder = new MediaRecorder(stream);
      peakInputLevelRef.current = 0;
      recordingStartedAtRef.current = Date.now();
      startInputMeter(stream);
      const trackLabel = stream.getAudioTracks()[0]?.label || selectedMicLabel() || "selected microphone";
      recordingMicLabelRef.current = trackLabel;
      setRecordingMicLabel(trackLabel);
      setStatus(`Recording through ${trackLabel}. Speak now, then press Stop and transcribe.`);
      setPermissionState("ready");
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (!capture.signal.aborted && e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onerror = () => {
        if (capture.signal.aborted) return;
        discardRecording();
        setRecording(false);
        setStatus("Recording stopped before your tutor could transcribe it. Check the microphone, then try again.");
      };

      mediaRecorder.onstop = async () => {
        if (capture.signal.aborted) return;
        stopInputMeter();
        mediaRecorderRef.current = null;
        stream.getTracks().forEach((t) => t.stop());
        activeStreamRef.current = null;

        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const durationMs = recordingStartedAtRef.current ? Date.now() - recordingStartedAtRef.current : 0;
        recordingStartedAtRef.current = null;
        const peakLevel = peakInputLevelRef.current;
        peakInputLevelRef.current = 0;

        if (blob.size < MIN_RECORDED_AUDIO_BYTES || peakLevel < MIN_USABLE_INPUT_LEVEL) {
          setStatus(
            `Recording stopped, but Tutoring Academy did not hear enough from ${recordingMicLabelRef.current}. Run Check mic, raise the Windows input level, or choose another mic.`,
          );
          chunksRef.current = [];
          return;
        }

        setTranscribing(true);
        setStatus(`Captured ${formatDuration(durationMs)} of audio from ${recordingMicLabelRef.current}. Transcribing now.`);
        try {
          const formData = new FormData();
          if (assignmentId) formData.set("assignmentId", assignmentId);
          formData.append("audio", new File([blob], "voice.webm", { type: "audio/webm" }));
          const result = await transcribeVoiceBlob(formData);
          if (capture.signal.aborted) return;

          if (!result.ok) {
            console.error("Voice transcription unavailable:", result.error);
            setVoiceError(result.error);
            setStatus(result.error);
          } else if (onTranscript) {
            onTranscript(result.text);
            setVoiceError("");
            setStatus("Transcription added to the note.");
          }
        } catch (err) {
          if (capture.signal.aborted) return;
          console.error("Voice transcription could not finish:", err);
          const message = "Tutoring Academy could not transcribe that recording right now. Try again or type your message.";
          setVoiceError(message);
          setStatus(message);
        } finally {
          if (!capture.signal.aborted) {
            chunksRef.current = [];
            setTranscribing(false);
          }
        }
      };

      mediaRecorder.start();
      mediaRecorderRef.current = mediaRecorder;
      setRecording(true);
    } catch (err) {
      if (capture.signal.aborted) return;
      stopInputMeter();
      console.error("getUserMedia unavailable:", err);
      const permissionDenied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      const deviceMissing = err instanceof DOMException && err.name === "NotFoundError";
      const recorderUnavailable = err instanceof TypeError && /mediarecorder/iu.test(err.message);
      const permissionPending = err instanceof Error && err.message === "microphone_permission_pending";
      setPermissionState(permissionDenied ? "blocked" : deviceMissing || recorderUnavailable ? "unsupported" : permissionPending ? "waiting" : "needs_permission");
      const message = permissionDenied
        ? "Microphone permission was not allowed. Check browser and Windows microphone permissions, then retry."
        : deviceMissing
          ? "No microphone input was found. Connect or select a microphone, then retry."
          : recorderUnavailable
            ? "This browser can use the microphone, but cannot record audio for transcription. Type your message instead."
            : permissionPending
              ? "Microphone permission is still waiting. Choose Allow in your browser, then try again."
              : "Microphone access did not start. Check Windows input privacy or choose another mic.";
      setVoiceError(message);
      setStatus(message);
    } finally {
      if (!capture.signal.aborted) setCheckingMic(false);
    }
  }

  function stopOpenAIRecording() {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") return;
    recorder.stop();
    setRecording(false);
    setStatus(`Stopping ${recordingMicLabelRef.current}. Tutoring Academy will transcribe next.`);
  }

  async function toggleBrowser() {
    if (!recogRef.current) return;
    if (recording) {
      recogRef.current.stop();
      stopInputMeter();
    } else {
      try {
        const stream = await requestAudioStream(true);
        activeStreamRef.current = stream;
        startInputMeter(stream);
        stream.getTracks().forEach((track) => track.stop());
        setPermissionState("ready");
        setStatus("Dictation is listening through the system default microphone.");
        recogRef.current.start();
      } catch (error) {
        console.error("Browser dictation permission failed:", error);
        setPermissionState("blocked");
        setStatus("Dictation could not access the microphone. Check Windows input privacy.");
        return;
      }
    }
    setRecording(!recording);
  }

  function toggle() {
    if (provider === "openai") {
      void toggleOpenAI();
    } else {
      void toggleBrowser();
    }
  }

  function startInputMeter(stream: MediaStream, onLevel?: (level: number) => void) {
    cleanupInputMeter();
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) {
      peakInputLevelRef.current = 1;
      return;
    }

    const audioContext = new AudioContextClass();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 256;
    const source = audioContext.createMediaStreamSource(stream);
    source.connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    let frame = 0;
    let stopped = false;

    function tick() {
      if (stopped) return;
      analyser.getByteTimeDomainData(data);
      let sumSquares = 0;
      for (const value of data) {
        const centered = (value - 128) / 128;
        sumSquares += centered * centered;
      }
      const rms = Math.sqrt(sumSquares / data.length);
      const level = Math.min(1, rms * 8);
      peakInputLevelRef.current = Math.max(peakInputLevelRef.current, level);
      setInputLevel(level);
      onLevel?.(level);
      frame = window.requestAnimationFrame(tick);
    }

    tick();
    meterCleanupRef.current = () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      source.disconnect();
      void audioContext.close();
      setInputLevel(0);
    };
  }

  function selectedMicLabel() {
    return micDevices.find((device) => device.deviceId === selectedDeviceId)?.label;
  }

  const buttonLabel = transcribing
    ? "Transcribing\u2026"
    : recording
    ? "Stop and transcribe"
    : dictationLabel;

  const voicePhaseLabel = transcribing
    ? "Transcribing"
    : recording
    ? "Recording"
    : checkingMic
    ? "Checking mic"
    : "Ready";

  return (
    <div className="space-y-3">
      {showDeviceStatus && (
        <div className="rounded-2xl border border-border bg-surface/70 p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <SlidersHorizontal size={15} className="text-brand" />
                <span>Microphone</span>
              </div>
              <p className="mt-1 text-xs text-muted">{status}</p>
            </div>
            <button
              type="button"
              onClick={() => void checkSelectedMic()}
              disabled={recording || transcribing || checkingMic}
              className="touch-target inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2 text-xs font-semibold text-fg hover:bg-surface-soft"
            >
              <RefreshCw size={14} className={checkingMic ? "animate-spin" : ""} />
              {checkingMic ? "Testing" : "Check mic"}
            </button>
          </div>

          <label className="mt-3 block text-xs font-semibold uppercase tracking-wider text-muted" htmlFor="voice-mic-device">
            Input
          </label>
          <select
            id="voice-mic-device"
            value={selectedDeviceId}
            onChange={(event) => setSelectedDeviceId(event.target.value)}
            disabled={recording || transcribing || checkingMic || micDevices.length === 0}
            className="mt-1 min-h-11 w-full rounded-xl border border-border bg-surface-raised px-3 py-2 text-sm"
          >
            <option value="">System default microphone</option>
            {micDevices.map((device, index) => (
              <option key={device.deviceId || `mic-${index}`} value={device.deviceId}>
                {device.label || `Microphone ${index + 1}`}
              </option>
            ))}
          </select>

          <div className="mt-3 h-2 overflow-hidden rounded-full bg-border/70" aria-label="Microphone input level">
            <div
              className="h-full rounded-full bg-brand transition-[width]"
              style={{ width: `${Math.round(inputLevel * 100)}%` }}
            />
          </div>
          <div
            className={`mt-3 rounded-2xl border p-3 ${
              recording
                ? "border-brand/40 bg-brand/10"
                : transcribing
                ? "border-subject-science/40 bg-subject-science/10"
                : "border-border bg-surface-raised"
            }`}
            aria-live="polite"
          >
            <div className="flex items-center gap-2">
              <span
                className={`flex size-3 rounded-full ${
                  recording ? "animate-pulse bg-brand" : transcribing ? "bg-subject-science" : "bg-muted"
                }`}
              />
              <span className="text-sm font-semibold">{voicePhaseLabel}</span>
            </div>
            <p className="mt-1 text-xs text-muted">
              {recording
                ? `Your tutor is recording ${recordingMicLabel}.`
                : transcribing
                ? "Your tutor is turning the recording into text."
                : `Use ${dictationLabel} for notes, or Check mic to test input.`}
            </p>
          </div>
          <div className="mt-3 grid gap-2">
            <button
              type="button"
              onClick={toggle}
              disabled={transcribing || checkingMic}
              className={`touch-target inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
                recording
                  ? "border border-brand bg-brand text-white"
                  : "border border-brand/30 bg-brand/10 text-brand-strong hover:bg-brand/15"
              }`}
            >
              {recording ? <MicOff size={15} /> : <Mic size={15} />}
              {recording ? "Stop and transcribe" : dictationLabel}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            {checkingMic
              ? "Speak while this test is running. The bar should move if your tutor can hear that input."
              : provider === "browser"
              ? "Browser dictation uses the system default microphone. Change the default input in Windows settings if needed."
              : "Recorded transcription uses the selected microphone when access is allowed."}
          </p>
          {permissionState === "blocked" && (
            <p className="mt-2 rounded-xl border border-danger/30 bg-danger/10 p-2 text-xs text-danger">
              Tutoring Academy needs microphone permission from Windows or Electron before it can hear you.
            </p>
          )}
        </div>
      )}

      <div className="relative">
        <textarea {...rest} className={`${rest.className ?? ""} ${supported ? "pr-12" : ""}`} />
      {supported && !showDeviceStatus && (
        <button
          type="button"
          onClick={toggle}
          disabled={transcribing || checkingMic}
          aria-label={buttonLabel}
          className={`touch-target absolute right-2 top-2 inline-flex size-9 items-center justify-center rounded-xl border ${
            recording || transcribing
              ? "border-danger bg-danger/10 text-danger"
              : "border-border bg-card text-muted hover:bg-border/30"
          }`}
        >
          {recording || transcribing ? <MicOff size={14} /> : <Mic size={14} />}
        </button>
      )}
      </div>
      {!showDeviceStatus && (permissionState === "waiting" || permissionState === "blocked" || permissionState === "unsupported" || transcribing || Boolean(voiceError)) ? (
        <p className="text-xs text-muted" role="status" aria-live="polite">{status}</p>
      ) : null}
    </div>
  );
}

function getSpeechRecognitionClass() {
  if (typeof window === "undefined") return null;
  return (
    (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition ||
    null
  );
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestAudioStream(audio: MediaTrackConstraints | boolean): Promise<MediaStream> {
  let expired = false;
  let timeoutId: number | null = null;
  const request = navigator.mediaDevices.getUserMedia({ audio });
  request.then((stream) => {
    if (expired) stream.getTracks().forEach((track) => track.stop());
  }).catch(() => undefined);
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = window.setTimeout(() => {
      expired = true;
      reject(new Error("microphone_permission_pending"));
    }, MICROPHONE_PERMISSION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([request, timeout]);
  } finally {
    if (timeoutId !== null) window.clearTimeout(timeoutId);
  }
}

const MIN_USABLE_INPUT_LEVEL = 0.03;
const MIN_RECORDED_AUDIO_BYTES = 1200;
const MICROPHONE_PERMISSION_TIMEOUT_MS = 12_000;
function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms <= 0) return "a short recording";
  const seconds = Math.max(1, Math.round(ms / 1000));
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}
