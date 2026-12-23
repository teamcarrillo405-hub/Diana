"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addSyllabus } from "./actions";
import { CourseMaterialUpload } from "./course-material-upload";

export function SyllabusForm({
  classId,
  document,
}: {
  classId: string;
  document?: { id: string; name: string; href: string | null } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError("Give the syllabus a name.");
    if (!text.trim()) return setError("Paste the syllabus text.");
    startTransition(async () => {
      const result = await addSyllabus({
        classId,
        title: title.trim(),
        rawText: text.trim(),
      });
      if (result?.error) return setError(result.error);
      setTitle("");
      setText("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="class-rubric-form">
      <input
        placeholder="Syllabus title (e.g. Biology 9: Fall syllabus)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="diana-input"
      />
      <textarea
        placeholder="Paste the syllabus text: Tutoring Academy pulls out key dates and policies..."
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        className="diana-input font-mono text-sm"
      />
      <p>
        Tutoring Academy scans for due dates, grading, late-work, and integrity policies so the important parts stay visible.
      </p>
      <CourseMaterialUpload classId={classId} kind="syllabus" document={document} />
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className="diana-button diana-button-primary disabled:opacity-50">
          {pending ? "Saving..." : "Save syllabus"}
        </button>
      </div>
    </form>
  );
}
