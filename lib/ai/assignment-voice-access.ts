export const VOICE_PERMISSION_NOTICE = "Voice is off. Check your coaching permission in Profile and your class settings.";

// No provider call. Verify the current student, class, and permission before
// asking the browser for a microphone. The server also checks on submission.
export async function canStartAssignmentVoice(assignmentId: string, signal: AbortSignal) {
  if (signal.aborted) return false;
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, 5_000);
  try {
    const response = await fetch("/api/diana/assignment-realtime?assignmentId=" + encodeURIComponent(assignmentId), {
      cache: "no-store", redirect: "error", signal: request.signal,
    });
    return response.status === 204 && !request.signal.aborted;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

// The student can withdraw in another tab or on another device.
export function monitorAssignmentVoice(assignmentId: string, stop: () => void) {
  const lifetime = new AbortController();
  let checking = false;
  const check = async () => {
    if (checking || lifetime.signal.aborted) return;
    checking = true;
    const allowed = await canStartAssignmentVoice(assignmentId, lifetime.signal);
    checking = false;
    if (!lifetime.signal.aborted && !allowed) stop();
  };
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("tutoring-academy-coaching") : null;
  if (channel) channel.onmessage = ({ data }) => { if (data === "stop") stop(); };
  const interval = window.setInterval(check, 15_000);
  window.addEventListener("focus", check);
  return () => {
    lifetime.abort();
    channel?.close();
    window.clearInterval(interval);
    window.removeEventListener("focus", check);
  };
}
