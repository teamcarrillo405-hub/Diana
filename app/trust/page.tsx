import type { Metadata } from "next";
import { PublicPageFrame } from "@/components/marketing/public-page-frame";

export const metadata: Metadata = {
  title: "Trust",
  description: "Student control, early access, and privacy in Tutoring Academy.",
  alternates: { canonical: "/trust" },
};

export default function TrustPage() {
  return (
    <PublicPageFrame
      title="Built Around Student Control"
      intro="Tutoring Academy is being built so homework guidance is useful without taking over a student’s work."
    >
      <section className="dpl-sub-content dpl-sub-trust">
        <article id="privacy">
          <h2>Early access</h2>
          <p>Joining the waitlist collects an email address for an early-access invitation. It does not create a Tutoring Academy account.</p>
        </article>
        <article id="student-control">
          <h2>Student work</h2>
          <p>Tutoring Academy is designed to keep guidance distinct from student writing and to leave the turn-in decision with the student.</p>
        </article>
        <article id="legal">
          <h2>Privacy and terms</h2>
          <p>Read how Tutoring Academy handles account data, sharing, and access in the <a href="/privacy.html">privacy notice</a> and <a href="/privacy.html#terms">terms</a>.</p>
        </article>
        <article id="contact">
          <h2>Questions</h2>
          <p>For early-access questions, contact the Tutoring Academy team through the invitation email once early access opens.</p>
        </article>
      </section>
    </PublicPageFrame>
  );
}
