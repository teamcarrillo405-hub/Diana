-- New Supabase installations can start without implicit Data API privileges.
-- Only grant operations used by student flows on explicitly protected tables.
-- The existing owner policies and restrictive relationship checks still apply.
do $$
declare
  relation regclass;
begin
  foreach relation in array array[
  'public.assignments'::regclass, 'public.assignment_problems'::regclass,
  'public.assignment_problem_messages'::regclass, 'public.assignment_workspace_preferences'::regclass,
  'public.assignment_time_log'::regclass, 'public.assignment_intentions'::regclass,
  'public.classes'::regclass, 'public.class_syllabi'::regclass,
  'public.rubrics'::regclass, 'public.personal_calendar_events'::regclass,
  'public.wellness_goals'::regclass, 'public.wellness_weekly_targets'::regclass,
  'public.student_reflections'::regclass, 'public.assignment_steps'::regclass,
  'public.assignment_sources'::regclass, 'public.submission_checklist'::regclass,
  'public.notes'::regclass, 'public.study_artifacts'::regclass,
  'public.flashcards'::regclass, 'public.calendar_week_plans'::regclass,
  'public.student_daily_support_needs'::regclass, 'public.mastery_concepts'::regclass,
  'public.assignment_submission_files'::regclass, 'public.task_signals'::regclass,
  'public.student_state_snapshots'::regclass, 'public.mastery_events'::regclass,
  'public.flashcard_reviews'::regclass, 'public.inbox_items'::regclass,
  'public.ai_help_feedback'::regclass, 'public.authorship_log'::regclass,
  'public.assignment_checklists'::regclass, 'public.profiles'::regclass,
  'public.artifact_blocks'::regclass, 'public.artifact_documents'::regclass,
  'public.artifact_revisions'::regclass, 'public.assignment_source_chunks'::regclass,
  'public.assignment_submission_receipts'::regclass, 'public.assignment_templates'::regclass,
  'public.calendar_events'::regclass, 'public.sleep_logs'::regclass,
  'public.wellness_activity_logs'::regclass, 'public.wellness_yearly_archives'::regclass,
  'public.learning_documents'::regclass, 'public.learning_chunks'::regclass,
  'public.learning_blocks'::regclass, 'public.learning_problem_records'::regclass,
  'public.learning_problem_revisions'::regclass, 'public.learning_attempts'::regclass,
  'public.learning_assignment_assistance'::regclass, 'public.learning_assistance_events'::regclass,
  'public.data_deletion_requests'::regclass
  ] loop
    if not exists (
      select 1 from pg_class c where c.oid = relation and c.relrowsecurity
      and exists (
        select 1 from pg_policy p where p.polrelid = c.oid and p.polpermissive
          and (0 = any(p.polroles) or 'authenticated'::regrole = any(p.polroles))
          and p.polcmd in ('*', 'r')
      )
    ) then
      raise exception 'Missing row-level access policy for %', relation;
    end if;
  end loop;
end;
$$;

grant select, insert, update on
  public.assignments, public.assignment_problems,
  public.assignment_problem_messages, public.assignment_workspace_preferences,
  public.assignment_time_log, public.assignment_intentions,
  public.classes, public.class_syllabi,
  public.rubrics, public.personal_calendar_events,
  public.wellness_goals, public.wellness_weekly_targets,
  public.student_reflections
to authenticated;

grant select, insert, update, delete on
  public.assignment_steps, public.assignment_sources,
  public.submission_checklist, public.notes,
  public.study_artifacts, public.flashcards,
  public.calendar_week_plans, public.student_daily_support_needs,
  public.mastery_concepts
to authenticated;

grant select, insert on
  public.assignment_submission_files, public.task_signals,
  public.student_state_snapshots, public.mastery_events,
  public.flashcard_reviews, public.inbox_items,
  public.ai_help_feedback, public.authorship_log,
  public.assignment_checklists
to authenticated;

grant select on
  public.profiles, public.artifact_blocks,
  public.artifact_documents, public.artifact_revisions,
  public.assignment_source_chunks, public.assignment_submission_receipts,
  public.assignment_templates, public.calendar_events,
  public.sleep_logs, public.wellness_activity_logs,
  public.wellness_yearly_archives, public.learning_documents,
  public.learning_chunks, public.learning_blocks,
  public.learning_problem_records, public.learning_problem_revisions,
  public.learning_attempts, public.learning_assignment_assistance,
  public.learning_assistance_events, public.data_deletion_requests
to authenticated;

-- Profile creation is handled by Auth. Leave the registered birth date,
-- user ID, age group and accounting columns out of student update grants.
grant update (
  display_name, consent_ai, timezone,
  updated_at, onboarded_at, diagnoses,
  accommodations, school_year, extra_time_pct,
  font_size, line_spacing, dyslexia_font,
  reduced_motion, high_contrast, tts_enabled,
  class_count_hint, reading_font, tts_provider,
  interests, session_mood, bionic_reading,
  visual_pacing, line_focus, reading_letter_spacing,
  reading_word_spacing, tts_speed, tts_pitch,
  tts_voice, mood_checkin_disabled, last_mood_checkin_at,
  rough_mode_until, last_weekly_reflection_at, ai_verbosity_by_subject,
  notification_preferences, privacy_preferences, learning_loop_paused,
  learning_loop_reset_at, photo_offset_x, photo_offset_y,
  photo_url, tutor_persona, tutor_style,
  tutor_complexity, learning_hurdle, study_schedule_preference,
  teen_guardian_permission_attested_at, teen_guardian_permission_policy_version, teen_guardian_permission_source,
  teen_guardian_permission_withdrawn_at, tutor_personalization_enabled, school_primary_color,
  school_secondary_color, school_logo_url, school_name
) on public.profiles to authenticated;
