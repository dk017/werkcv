import type { CheckoutExitEventContext, CheckoutExitReason } from "./checkout-exit";
import { sanitizeAiWritingProperties } from "./ai-writing-analytics";
/**
 * WerkCV Analytics — lightweight client-side event tracking.
 *
 * Sends events to /api/analytics (internal) and optionally to Google Analytics
 * (GA4) if a measurement ID is configured.
 *
 * Usage:
 *   import { track } from '@/lib/analytics';
 *   track('template_selected', { templateId: 'modern' });
 */
import {
    AttributionSnapshot,
    buildInitialAttribution,
    mergeAttributionTouch,
    sanitizeAttribution,
    sanitizeReferrer,
} from '@/lib/attribution';
import { isEditorPath } from '@/lib/analytics-paths';
import type { AgencyRoiCompletedProperties } from '@/lib/agency-analytics-contract';
import { clientAgencyAnalyticsAllowed, requiresAgencyAnalyticsConsent } from '@/lib/agency-analytics-consent';

const ATTRIBUTION_STORAGE_KEY = 'werkcv_attribution_v1';
const LANDING_TRACKED_SESSION_KEY = 'werkcv_landing_tracked_v1';
const COMPLETION_TRACKED_PREFIX = 'werkcv_complete_cv_tracked_';
const EDITOR_STARTED_TRACKED_PREFIX = 'werkcv_editor_started_tracked_';
const EDITOR_FIRST_EDIT_TRACKED_PREFIX = 'werkcv_editor_first_edit_tracked_';
const PREVIOUS_PATH_SESSION_KEY = 'werkcv_previous_path_v1';
const VISITOR_ID_STORAGE_KEY = 'werkcv_visitor_id_v1';
const SESSION_ID_SESSION_KEY = 'werkcv_session_id_v1';
const VISIT_COUNT_STORAGE_KEY = 'werkcv_visit_count_v1';

export type NamedLandingCtaEvent =
    | 'cta_no_subscription_hero'
    | 'cta_no_subscription_comparison'
    | 'cta_no_subscription_bottom'
    | 'cta_no_subscription_sticky'
    | 'cta_one_time_payment_hero'
    | 'cta_one_time_payment_mid'
    | 'cta_one_time_payment_bottom'
    | 'cta_one_time_payment_sticky'
    | 'cta_cvnl_cancel_hero'
    | 'cta_cvnl_cancel_after_steps'
    | 'cta_cvnl_cancel_bottom'
    | 'cta_cvnl_cancel_sticky'
    | 'cta_cvster_cancel_hero'
    | 'cta_cvster_cancel_after_steps'
    | 'cta_cvster_cancel_bottom'
    | 'cta_cvster_cancel_sticky'
    | 'cta_livecareer_cancel_header'
    | 'cta_livecareer_cancel_hero'
    | 'cta_livecareer_cancel_after_steps'
    | 'cta_livecareer_cancel_why'
    | 'cta_livecareer_cancel_footer'
    | 'cta_livecareer_cancel_sticky'
    | 'cta_cv_optimaliseren_hero'
    | 'cta_cv_verbeteren_hero'
    | 'cta_cv_checken_hero'
    | 'cta_cv_nakijken_hero'
    | 'cta_resume_optimizer_en_hero';

export type CareerTransitionCtaEvent =
    | 'cta_ontslagbrief_generator_click'
    | 'cta_ontslagbrief_cv_click'
    | 'cta_motivatiebrief_generator_click'
    | 'cta_motivatiebrief_cv_click'
    | 'cta_baan_wisselen_cv_click'
    | 'cta_opzegtermijn_tool_click'
    | 'cta_opzegtermijn_cv_click'
    | 'cta_transitievergoeding_tool_click'
    | 'cta_transitievergoeding_cv_click';

export type LinkedinToCvEvent =
    | 'linkedin_to_cv_tool_view'
    | 'linkedin_to_cv_submit'
    | 'linkedin_to_cv_text_pasted'
    | 'linkedin_to_cv_pdf_selected'
    | 'linkedin_to_cv_failed'
    | 'linkedin_to_cv_output_generated'
    | 'linkedin_to_cv_copy_section'
    | 'linkedin_to_cv_cta_editor_click'
    | 'linkedin_to_cv_cta_templates_click';

/** AI profile photo offered next to a CV (editor photo card, success page after paying). */
type ProfilePhotoOfferContext = { location: 'editor_photo_card' | 'success_page'; cvId: string; has_photo: boolean; uiLanguage: 'nl' | 'en' };

export type ProfilePhotoEvent =
    | 'profile_photo_tool_view'
    | 'profile_photo_checkout_click'
    | 'profile_photo_submit'
    | 'profile_photo_generated'
    | 'profile_photo_variant_selected'
    | 'profile_photo_refine_submit'
    | 'profile_photo_refined'
    | 'profile_photo_download'
    | 'profile_photo_cta_editor_click'
    | 'profile_photo_cv_photo_used'
    | 'profile_photo_applied_to_cv'
    | 'profile_photo_offer_viewed'
    | 'profile_photo_offer_clicked'
    | 'linkedin_photo_check_started'
    | 'linkedin_photo_check_completed'
    | 'linkedin_photo_check_failed'
    | 'linkedin_photo_check_cta_clicked'
    | 'clarity_consent_shown'
    | 'clarity_consent_chosen'
    | 'client_error_shown';

export type CvUploadSource = 'route_intent' | 'toolbar' | 'empty_state' | 'onboarding' | 'cv_check' | 'dashboard' | 'start_choice';
export type FullPreviewSource = 'desktop_preview_header' | 'desktop_document' | 'mobile_floating' | 'upload_success';

type EditorSourceContext = {
    /** How the person was working when the event happened: classic editor, stepped form, or document mode ("Op je CV"). */
    editorMode?: 'classic' | 'form' | 'document';
    templateId?: string;
    startSource?: string;
    requestedTemplate?: string;
    uiLanguage?: 'nl' | 'en';
    roleSlug?: string;
    entryMethod?: 'example' | 'upload';
    pagePath?: string;
};

type CheckoutExperimentContext = EditorSourceContext & {
    variant?: 'modal' | 'direct';
    experimentVariant?: 'modal' | 'direct';
    /** price_copy_v2 arm shown to this visitor (see lib/pricing-copy-experiment.ts). */
    priceCopyVariant?: 'plain' | 'pizza' | 'competitor';
};

// ============================================================
// Event types — exhaustive list of all tracked interactions
// ============================================================
export type AnalyticsEvent =
    | { event: 'ai_writing_facts'; properties: { bullet?: boolean; locale: 'nl' | 'en'; target: 'profile' | 'experience' | 'all'; stage: 'started' | 'completed' } }
    | { event: 'ai_writing_opened'; properties: { bullet?: boolean; locale: 'nl' | 'en'; target: 'profile' | 'experience' | 'all'; action: 'draft_profile' | 'draft_experience' | 'improve' | 'shorten' | 'tailor' } }
    | { event: 'ai_writing_requested'; properties: { bullet?: boolean; locale: 'nl' | 'en'; target: 'profile' | 'experience' | 'all'; action: 'draft_profile' | 'draft_experience' | 'improve' | 'shorten' | 'tailor'; regeneration: boolean } }
    | { event: 'ai_writing_result'; properties: { bullet?: boolean; locale: 'nl' | 'en'; target: 'profile' | 'experience' | 'all'; changeCount: number; latency?: string } }
    | { event: 'ai_writing_failed'; properties: { bullet?: boolean; locale: 'nl' | 'en'; target: 'profile' | 'experience' | 'all'; reason: string } }
    | { event: 'ai_writing_decision'; properties: { bullet?: boolean; locale: 'nl' | 'en'; target: 'profile' | 'experience' | 'all'; field: 'summary' | 'description' | 'highlights'; decision: 'accepted' | 'rejected' | 'undone' } }
    // Navigation
    | { event: 'page_view'; properties: { path: string; referrer?: string } }
    | {
          event: 'landing';
          properties: {
              path: string;
              referrer: string;
              firstTouchCluster: string;
              locale: 'nl' | 'en';
          };
      }
    | {
          event: 'landing_cta_click';
          properties: {
              fromPath: string;
              toPath: string;
              label: string;
              roleSlug?: string;
              entryMethod?: 'example' | 'upload';
          };
      }
    | { event: 'landing_to_editor'; properties: { fromPath: string; toPath: string } }
    | { event: 'agency_checkout_started'; properties: { location: string; product: 'agency' } }
    | { event: 'agency_checkout_failed'; properties: { location: string; product: 'agency'; reason: string } }
    | { event: 'agency_demo_started'; properties: { location: string; mode: 'sample' } }
    | { event: 'agency_demo_field_changed'; properties: { field: 'name' | 'title' | 'summary' | 'experience' | 'skills'; mode: 'sample' } }
    | { event: 'agency_submission_demo_viewed'; properties: { location: string } }
    | { event: 'agency_submission_demo_tab_changed'; properties: { tab: 'intro' | 'evidence' | 'gaps' | 'email' | 'outputs' } }
    | { event: 'agency_sample_pack_downloaded'; properties: { variant: 'full' | 'anonymized' | 'contact_reduced' } }
    | { event: 'agency_sample_output_viewed'; properties: { variant: 'full' | 'anonymized' | 'contact_reduced'; location: string } }
    | { event: 'agency_workspace_started'; properties: { location: string } }
    | { event: 'agency_docx_cta_clicked'; properties: { path: string; location: string } }
    | { event: 'agency_redaction_cta_clicked'; properties: { path: string; location: string } }
    | { event: 'agency_evidence_matrix_downloaded'; properties: { format: 'docx' | 'csv'; route_id: 'nl_public_sector_submission'; source_category: 'search' | 'ai' | 'social' | 'email' | 'referral' | 'direct' | 'internal' | 'unknown' } }
    | { event: 'agency_hub_viewed'; properties: { path: string } }
    | { event: 'agency_guide_index_viewed'; properties: { path: string } }
    | { event: 'agency_guide_viewed'; properties: { path: string; slug: string } }
    | {
          event: 'agency_public_sector_guide_viewed';
          properties: {
              route_id: 'nl_public_sector_submission';
              locale: 'nl';
              device_category: 'mobile' | 'tablet' | 'desktop' | 'unknown';
              source_category: 'search' | 'ai' | 'social' | 'email' | 'referral' | 'direct' | 'internal' | 'unknown';
          };
      }
    | { event: 'agency_example_viewed'; properties: { path: string; slug: string } }
    | { event: 'agency_evidence_checker_viewed'; properties: { locale: 'nl' | 'en' } }
    | { event: 'agency_evidence_checker_sample_loaded'; properties: { locale: 'nl' | 'en' } }
    | { event: 'agency_evidence_checker_started'; properties: { locale: 'nl' | 'en'; inputType: 'file' | 'text'; sample: boolean } }
    | { event: 'agency_evidence_checker_completed'; properties: { locale: 'nl' | 'en'; requirementCount: number; missingCount: number; sample: boolean } }
    | { event: 'agency_evidence_checker_failed'; properties: { locale: 'nl' | 'en'; reason: string } }
    | { event: 'agency_evidence_checker_cta_clicked'; properties: { locale: 'nl' | 'en'; destination: 'agency' | 'guide' } }
    | { event: 'proposal_claim_verifier_viewed'; properties: { locale: 'nl' | 'en' } }
    | { event: 'proposal_claim_verifier_sample_loaded'; properties: { locale: 'nl' | 'en' } }
    | { event: 'proposal_claim_verifier_started'; properties: { locale: 'nl' | 'en'; inputType: 'file' | 'text' } }
    | { event: 'proposal_claim_verifier_completed'; properties: { locale: 'nl' | 'en'; claimCount: number; unsupportedCount: number; confirmationCount: number } }
    | { event: 'proposal_claim_verifier_failed'; properties: { locale: 'nl' | 'en'; reason: string } }
    | { event: 'proposal_claim_methodology_clicked'; properties: { locale: 'nl' | 'en' } }
    | { event: 'proposal_claim_verifier_result_copied'; properties: { locale: 'nl' | 'en'; claimCount: number } }
    | { event: 'proposal_claim_verifier_cta_clicked'; properties: { locale: 'nl' | 'en'; destination: 'agency' } }
    | { event: 'agency_pricing_viewed'; properties: { locale: 'nl' | 'en'; path: string } }
    | { event: 'agency_checkout_cta_clicked'; properties: { locale: 'nl' | 'en'; location: string } }
    | { event: 'agency_onboarding_step_clicked'; properties: { step: string } }
    | { event: 'agency_onboarding_dismissed'; properties: { completed: number; total: number } }
    | {
          event: 'agency_content_cta_clicked';
          properties: {
              path: string;
              location: string;
              destination: string;
              intent: 'learn' | 'product' | 'login' | 'sample' | 'knowledge';
          };
      }
    | { event: 'agency_roi_completed'; properties: AgencyRoiCompletedProperties }
    | { event: 'matchpack_analysis_started'; properties: { locale: 'nl' | 'en'; fileType: 'pdf' | 'docx' | 'unknown' } }
    | { event: 'matchpack_analysis_completed'; properties: { locale: 'nl' | 'en'; requirementCount: number } }
    | { event: 'matchpack_analysis_failed'; properties: { locale: 'nl' | 'en'; reason: string } }
    | { event: 'matchpack_review_opened'; properties: { locale: 'nl' | 'en'; status: 'analyzed' | 'approved' } }
    | { event: 'matchpack_draft_saved'; properties: { locale: 'nl' | 'en'; selectedVariant: 'full' | 'anonymized' } }
    | { event: 'matchpack_approved'; properties: { locale: 'nl' | 'en'; selectedVariant: 'full' | 'anonymized'; requirementCount: number } }
    | { event: 'matchpack_pdf_downloaded'; properties: { variant: 'full' | 'anonymized' } }
    | { event: 'matchpack_docx_downloaded'; properties: { variant: 'full' | 'anonymized' } }
    | { event: 'matchpack_email_copied'; properties: { locale: 'nl' | 'en' } }
    | { event: 'matchpack_client_outcome_saved'; properties: { status: 'unknown' | 'pending' | 'accepted' | 'rejected' | 'withdrawn' } }
    | { event: 'public_editor_viewed'; properties: { location: string; uiLanguage: 'nl' | 'en'; flow: 'consumer' | 'agency' } }
    | { event: 'public_editor_fullscreen_toggled'; properties: { location: string; uiLanguage: 'nl' | 'en'; flow: 'consumer' | 'agency'; expanded: boolean } }
    | { event: 'public_editor_download_intent'; properties: { location: string; uiLanguage: 'nl' | 'en'; flow: 'consumer' | 'agency'; completionScore: number; templateId: string } }
    | { event: 'public_editor_claim_started'; properties: { location: string; uiLanguage: 'nl' | 'en'; flow: 'consumer' | 'agency' } }
    | { event: 'public_editor_claim_completed'; properties: { location: string; uiLanguage: 'nl' | 'en'; flow: 'consumer' | 'agency'; cvId: string } }
    | { event: 'public_editor_claim_failed'; properties: { location: string; uiLanguage: 'nl' | 'en'; flow: 'consumer' | 'agency'; reason: string } }
    | { event: 'public_editor_post_login_routed'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; destination: 'checkout' | 'editor'; completionScore: number; reason: 'ready_download_intent' | 'download_intent' | 'incomplete' | 'empty_draft' | 'resume_without_download_intent' | 'checkout_failed' } }
    // Authentication
    | {
          event: 'login_view';
          properties: { locale: 'nl' | 'en'; nextPath: string; roleSlug?: string; entryMethod?: 'example' | 'upload' };
      }
    | {
          event: 'login_code_requested';
          properties: { locale: 'nl' | 'en'; nextPath: string; roleSlug?: string; entryMethod?: 'example' | 'upload' };
      }
    | {
          event: 'login_verified';
          properties: {
              locale: 'nl' | 'en';
              nextPath: string;
              isNewUser: boolean;
              roleSlug?: string;
              entryMethod?: 'example' | 'upload';
          };
      }
    | {
          event: 'login_failed';
          properties: {
              locale: 'nl' | 'en';
              nextPath: string;
              stage: 'request_code' | 'verify_code';
              reason: 'invalid_email' | 'invalid_code' | 'rate_limited' | 'server_error' | 'network_error';
          };
      }
    // CV lifecycle
    | {
          event: 'cv_created';
          properties: {
              templateId: string;
              cvId?: string;
              uiLanguage?: 'nl' | 'en';
              roleSlug?: string;
              entryMethod?: 'example' | 'upload';
              pagePath?: string;
          };
      }
    | {
          event: 'cv_uploaded';
          properties: {
              fileType: string;
              cvId?: string;
              templateId?: string;
              entryMethod?: 'upload';
              uiLanguage?: 'nl' | 'en';
              roleSlug?: string;
              pagePath?: string;
              startSource?: string;
          };
      }
    | {
          event: 'cv_upload_modal_opened';
          properties: {
              cvId: string;
              source: CvUploadSource;
              uiLanguage: 'nl' | 'en';
          } & EditorSourceContext;
      }
    | {
          event: 'cv_upload_started';
          properties: {
              cvId: string;
              source: CvUploadSource;
              uiLanguage: 'nl' | 'en';
              fileType: 'pdf' | 'doc' | 'docx' | 'unknown';
              sizeBucket: 'under_1mb' | '1_to_5mb' | '5_to_10mb' | 'over_10mb';
          };
      }
    | {
          event: 'cv_upload_completed';
          properties: {
              cvId: string;
              source: CvUploadSource;
              uiLanguage: 'nl' | 'en';
              fileType: 'pdf' | 'doc' | 'docx';
              durationMs: number;
          };
      }
    | {
          event: 'cv_upload_failed';
          properties: {
              cvId: string;
              source: CvUploadSource;
              uiLanguage: 'nl' | 'en';
              fileType: 'pdf' | 'doc' | 'docx' | 'unknown';
              reason: 'invalid_type' | 'too_large' | 'parse_error' | 'network_error';
          };
      }
    | {
          event: 'cv_upload_cancelled';
          properties: {
              cvId: string;
              source: CvUploadSource;
              uiLanguage: 'nl' | 'en';
              hadError: boolean;
          };
      }
    | { event: 'cv_saved'; properties: { cvId: string } }
    | {
          event: 'cv_meaningful_content_saved';
          properties: {
              cvId: string;
              schemaVersion: 2;
              completionScore: number;
               source: 'manual_save' | 'auto_save' | 'upload' | 'download' | 'public_claim' | 'import' | 'initial_create';
              locale: 'nl' | 'en';
              signalCount: number;
              contentSignals: {
                   profileSummary: boolean;
                  experience: boolean;
                  education: boolean;
                  skills: boolean;
                  languages: boolean;
                  otherSections: boolean;
              };
          };
      }
    | {
          event: 'start_cv';
          properties: {
              entryPoint: string;
              templateId?: string;
              cvId?: string;
              roleSlug?: string;
              pagePath?: string;
              uiLanguage?: 'nl' | 'en';
              entryMethod?: 'example' | 'upload';
          };
      }
    | { event: 'editor_started'; properties: { cvId: string; fromPath?: string } & EditorSourceContext }
    // First time the person types or chooses something in their CV (editor_started only means the editor loaded).
    | { event: 'editor_first_edit'; properties: { cvId: string; section: string; secondsToFirstEdit: number } & EditorSourceContext }
    | {
          event: 'example_cv_applied_after_login';
          properties: {
              cvId: string;
              templateId: string;
              startSource: string;
              hasSampleCV: boolean;
              roleSlug?: string;
              entryMethod?: 'example' | 'upload';
              pagePath?: string;
              uiLanguage?: 'nl' | 'en';
          };
      }
    | {
          // Build-first: an example (or LinkedIn) CV opened in the no-account editor instead of after login.
          event: 'example_cv_applied_public';
          properties: {
              location: string;
              startSource: string;
              templateId: string;
              uiLanguage: 'nl' | 'en';
          };
      }
    | {
          // "Hoe wil je beginnen?" test (lib/start-choice.ts). cvId is the draft id without an account.
          event: 'start_choice_exposed';
          properties: {
              experiment: string;
              variant: 'choice' | 'form';
              cvId: string;
              mode: 'account' | 'public';
              uiLanguage: 'nl' | 'en';
              newAssignment: boolean;
          };
      }
    | {
          event: 'start_choice_selected';
          properties: {
              experiment: string;
              option: 'upload' | 'example' | 'blank';
              cvId: string;
              mode: 'account' | 'public';
              uiLanguage: 'nl' | 'en';
              exampleKey?: string;
              queryLength?: number;
          };
      }
    | { event: 'complete_cv'; properties: { cvId: string; completionScore: number } }
    | { event: 'cv_progress_milestone'; properties: { cvId: string; milestone: 25 | 50 | 75 | 100; completionScore: number } }
    | { event: 'cv_section_completed'; properties: { cvId: string; section: string; completionScore: number } }
    | {
          event: 'ready_to_download_viewed';
          properties: { cvId: string; completionScore: number } & EditorSourceContext;
      }
    | {
          event: 'quick_build_viewed';
          properties: {
              cvId: string;
              uiLanguage: 'nl' | 'en';
              completionScore: number;
          } & EditorSourceContext;
      }
    | { event: 'quick_build_started'; properties: { cvId: string; completionScore: number } }
    | { event: 'quick_build_next_clicked'; properties: { cvId: string; step: string; completionScore: number } }
    | { event: 'quick_build_design_revealed'; properties: { cvId: string; completionScore: number } }
    | { event: 'quick_build_completed'; properties: { cvId: string; completionScore: number } }
    | { event: 'voice_mode_opened'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; entryPoint: 'empty_state' | 'toolbar'; completionScore: number } }
    | { event: 'voice_permission_result'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; result: 'granted' | 'denied' | 'unsupported' | 'error' } }
    | { event: 'voice_answer_started'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; section: string } }
    | { event: 'voice_answer_paused'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; section: string; durationSeconds: number } }
    | { event: 'voice_answer_completed'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; section: string; durationSeconds: number; inputMethod: 'voice' | 'typed' | 'skipped' } }
    | { event: 'voice_interview_reviewed'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; answerCount: number; totalDurationSeconds: number } }
    | { event: 'voice_proposal_started'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; answerCount: number } }
    | { event: 'voice_proposal_completed'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; changeCount: number } }
    | { event: 'voice_proposal_failed'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; errorCode: string } }
    | { event: 'voice_changes_applied'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; selectedChangeCount: number; completionScoreBefore: number; completionScoreAfter: number } }
    | { event: 'voice_mode_cancelled'; properties: { cvId: string; uiLanguage: 'nl' | 'en'; stage: string; answerCount: number } }
    // Template & theme
    | {
          event: 'template_selector_opened';
          properties: {
              cvId: string;
              source: 'toolbar' | 'ready_state';
              completionScore: number;
              isReady: boolean;
          } & EditorSourceContext;
      }
    | {
          event: 'template_selector_closed';
          properties: {
              cvId: string;
              source: 'toolbar' | 'ready_state';
              reason: 'dismissed' | 'selected';
              completionScore: number;
              isReady: boolean;
              templateId: string;
          };
      }
    | { event: 'template_selected'; properties: { templateId: string; previousId?: string; cvId?: string; source?: 'toolbar' | 'ready_state'; completionScore?: number; isReady?: boolean } }
    | { event: 'color_theme_changed'; properties: { themeId: string; templateId: string } }
    | {
          event: 'full_preview_opened';
          properties: {
              cvId: string;
              source: FullPreviewSource;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              completionScore: number;
              isReady: boolean;
              pageCount: number;
          } & EditorSourceContext;
      }
    | {
          event: 'full_preview_closed';
          properties: {
              cvId: string;
              source: FullPreviewSource;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              completionScore: number;
              isReady: boolean;
              pageCount: number;
              closeMethod: 'x' | 'back_to_editor' | 'escape' | 'browser_back';
              durationMs: number;
              maxPageViewed: number;
              finalZoomMode: 'fit' | 'custom';
              designOpened: boolean;
              templateChanged: boolean;
              downloadClicked: boolean;
          } & EditorSourceContext;
      }
    | {
          event: 'full_preview_design_opened';
          properties: {
              cvId: string;
              source: FullPreviewSource;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              completionScore: number;
              isReady: boolean;
              pageCount: number;
              activePage: number;
              zoomMode: 'fit' | 'custom';
          } & EditorSourceContext;
      }
    | {
          event: 'full_preview_template_selected';
          properties: {
              cvId: string;
              source: FullPreviewSource;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              previousTemplateId: string;
              completionScore: number;
              isReady: boolean;
              pageCount: number;
          } & EditorSourceContext;
      }
    | {
          event: 'full_preview_color_changed';
          properties: {
              cvId: string;
              source: FullPreviewSource;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              previousThemeId: string;
              themeId: string;
              completionScore: number;
              isReady: boolean;
              pageCount: number;
          } & EditorSourceContext;
      }
    | {
          event: 'full_preview_download_clicked';
          properties: {
              cvId: string;
              source: FullPreviewSource;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              completionScore: number;
              isReady: boolean;
              pageCount: number;
              durationMs: number;
              maxPageViewed: number;
              designOpened: boolean;
              templateChanged: boolean;
          } & EditorSourceContext;
      }
    // Photo
    | { event: 'photo_uploaded'; properties: { method: 'click' | 'drag' } }
    | { event: 'photo_removed'; properties: Record<string, never> }
    | { event: 'photo_edit_opened'; properties: { source: string } }
    | { event: 'photo_repositioned'; properties: { moved: boolean } }
    // Download & payment
    | { event: 'pdf_download_started'; properties: { cvId: string; source?: string; completionScore?: number; templateId?: string; pageCount?: number } & EditorSourceContext }
    | { event: 'pdf_download_completed'; properties: { cvId: string; source?: string } & EditorSourceContext }
    | { event: 'pdf_download_failed'; properties: { cvId: string; source?: string } & EditorSourceContext }
    | { event: 'addon_selected'; properties: { cvId: string; addons: string[] } }
    | {
          event: 'checkout_experiment_assigned';
          properties: { cvId: string; variant: 'modal' | 'direct'; uiLanguage: 'nl' | 'en' } & EditorSourceContext;
      }
    | {
          event: 'checkout_paywall_reached';
          properties: {
              cvId: string;
              variant: 'modal' | 'direct';
               source: string;
               completionScore: number;
               pageCount?: number;
          } & CheckoutExperimentContext;
      }
    | {
          event: 'checkout_modal_viewed';
          properties: { cvId: string; source: 'pdf_download' } & CheckoutExperimentContext;
      }
    | {
          event: 'checkout_option_viewed';
          properties: {
              cvId: string;
              product: string;
              amountCents: number;
              uiLanguage: 'nl' | 'en';
              recommended: boolean;
          } & CheckoutExperimentContext;
      }
    | {
          event: 'checkout_option_clicked';
          properties: {
              cvId: string;
              product: string;
              amountCents: number;
              uiLanguage: 'nl' | 'en';
              recommended: boolean;
              ctaText: string;
          } & CheckoutExperimentContext;
      }
    | {
          event: 'checkout_modal_closed';
          properties: {
              cvId: string;
              reason: 'later_button' | 'close_button' | 'overlay';
              uiLanguage?: 'nl' | 'en';
              priceCopyVariant?: 'plain' | 'pizza' | 'competitor';
          };
      }
    | {
          event: 'checkout_exit_prompt_shown';
          properties: CheckoutExitEventContext;
      }
    | {
          event: 'checkout_exit_reason';
          properties: CheckoutExitEventContext & { reason: CheckoutExitReason; detail?: string };
      }
    | {
          event: 'price_copy_exposed';
          properties: { experiment: string; variant: 'plain' | 'pizza' | 'competitor'; surface: 'editor' | 'full_preview' | 'pricing_page'; locale: 'nl' | 'en'; newAssignment: boolean };
      }
    | { event: 'checkout_start'; properties: { cvId: string; product?: string; amountCents?: number; source?: string } & CheckoutExperimentContext }
    | { event: 'checkout_started'; properties: { cvId: string; product?: string; amountCents?: number; source?: string } & CheckoutExperimentContext }
    | { event: 'checkout_failed'; properties: { cvId: string; reason?: string; product?: string; amountCents?: number; source?: string } & CheckoutExperimentContext }
    | { event: 'checkout_completed'; properties: { cvId: string; orderId?: string; amountCents?: number; product?: string } & EditorSourceContext }
    // Sollicitatiepas choice shown before checkout (only when the pass is for sale).
    | { event: 'checkout_plan_viewed'; properties: { cvId: string; source?: string; uiLanguage?: string } }
    | { event: 'checkout_plan_selected'; properties: { cvId: string; plan: 'cv-download' | 'job-pass'; source?: string; uiLanguage?: string } }
    | { event: 'checkout_plan_closed'; properties: { cvId: string; plan: 'cv-download' | 'job-pass'; source?: string; uiLanguage?: string } }
    | { event: 'paid'; properties: { cvId: string; orderId?: string; amountCents?: number; product?: string } & EditorSourceContext }
    | { event: 'payment_completed'; properties: { cvId: string } }
    // B2B lead capture
    | { event: 'b2b_form_started'; properties: { pageType: 'agency' | 'coach' | 'partner'; path: string } }
    | { event: 'b2b_form_submitted'; properties: { pageType: 'agency' | 'coach' | 'partner'; path: string } }
    | {
          event: 'b2b_form_failed';
          properties: { pageType: 'agency' | 'coach' | 'partner'; path: string; reason: string };
      }
    | { event: 'contact_form_started'; properties: { path: string } }
    | { event: 'contact_form_submitted'; properties: { path: string; subject: string } }
    | { event: 'contact_form_failed'; properties: { path: string; reason: string } }
    | {
          event: 'editor_feedback_opened';
          properties: {
              cvId: string;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              completionScore: number;
              pageCount: number;
              nextStep: string | null;
          };
      }
    | {
          event: 'editor_feedback_submitted';
          properties: {
              cvId: string;
              uiLanguage: 'nl' | 'en';
              templateId: string;
              completionScore: number;
              pageCount: number;
              nextStep: string | null;
          };
      }
    | {
          event: 'editor_feedback_failed';
          properties: {
              cvId: string;
              uiLanguage: 'nl' | 'en';
              reason: string;
          };
      }
    // Engagement
    | { event: 'onboarding_shown'; properties: Record<string, never> }
    | { event: 'onboarding_dismissed'; properties: { action: 'start_typing' | 'upload_cv' } }
    | { event: 'section_expanded'; properties: { section: string } }
    | { event: 'cta_viewed'; properties: { location: string; variant: string; slug?: string; locale?: 'nl' | 'en' } }
    | { event: 'cta_clicked'; properties: { location: string; label: string } }
    | {
          event: 'cta_experiment_assigned';
          properties: { experiment: 'guide_cta_copy_v1'; variant: 'trust' | 'speed'; slug: string; locale: 'nl' | 'en' };
      }
    | {
          event: 'cta_experiment_clicked';
          properties: { experiment: 'guide_cta_copy_v1'; variant: 'trust' | 'speed'; slug: string; locale: 'nl' | 'en' };
      }
    | { event: NamedLandingCtaEvent; properties: Record<string, never> }
    | {
          event: CareerTransitionCtaEvent;
          properties: { page_path: string; cta_location: string; cta_text: string };
      }
    | {
          // Sponsor checker search. Counts only: no employer name or KvK number is sent.
          event: 'sponsor_check_searched';
          properties: { locale: 'nl' | 'en'; status: 'listed' | 'possible' | 'not_found'; match_count: number; query_kind: 'name' | 'kvk' };
      }
    | {
          event: 'tool_to_cv_cta_click';
          properties: {
              tool_name: string;
              page_path: string;
              cta_variant: 'primary' | 'secondary';
              cta_text: string;
              cta_location?: string;
              cta_intent?: 'salary' | 'legal' | 'cv_content' | 'cancellation' | 'cover_letter' | 'general';
              cta_destination?: string;
              result_state?: string;
          };
      }
    | {
          event: 'cover_letter_generator_started';
          properties: {
              preset: string;
              locale: 'nl' | 'en';
              tone: 'professioneel' | 'enthousiast' | 'beknopt';
          };
      }
    | {
          event: 'cover_letter_generator_completed';
          properties: { preset: string; locale: 'nl' | 'en' };
      }
    // CV-to-vacancy screener
    | { event: 'resume_screener_viewed'; properties: { locale: 'nl' | 'en' } }
    | {
          event: 'resume_screener_started';
          properties: { locale: 'nl' | 'en'; input_type: 'file' | 'text' };
      }
    | {
          event: 'resume_screener_completed';
          properties: {
              locale: 'nl' | 'en';
              input_type: 'file' | 'text';
              score_band: 'weak' | 'fair' | 'good' | 'strong';
              duration_ms: number;
              top_issue_category: string;
          };
      }
    | {
          event: 'resume_screener_failed';
          properties: {
              locale: 'nl' | 'en';
              input_type: 'file' | 'text';
              reason: 'analysis_failed' | 'import_failed';
              code?: string;
          };
      }
    | {
          event: 'resume_screener_result_cta_clicked';
          properties: {
              locale: 'nl' | 'en';
              score_band: 'weak' | 'fair' | 'good' | 'strong';
              destination: '/editor' | '/en/editor';
          };
      }
    | {
          event: 'resume_screener_editor_imported';
          properties: {
              cvId: string;
              locale: 'nl' | 'en';
              input_type: 'file' | 'text';
              score_band: 'weak' | 'fair' | 'good' | 'strong';
              top_issue_category: string;
          };
      }
    | { event: 'linkedin_to_cv_tool_view'; properties: { page_path: string } }
    | { event: 'linkedin_to_cv_text_pasted'; properties: { page_path: string; chars_bucket: 'under_500' | '500_2000' | 'over_2000' } }
    | { event: 'linkedin_to_cv_pdf_selected'; properties: { page_path: string; size_bucket: 'under_200kb' | '200kb_1mb' | 'over_1mb'; is_pdf: boolean } }
    | { event: 'linkedin_to_cv_failed'; properties: { page_path: string; input: 'text' | 'pdf'; status: number } }
    | {
          event: 'linkedin_to_cv_submit';
          properties: { page_path: string; target_role?: string; language: 'nl' | 'en'; input?: 'text' | 'pdf' };
      }
    | {
          event: 'linkedin_to_cv_output_generated';
          properties: { page_path: string; language: 'nl' | 'en'; sections_generated: number; input?: 'text' | 'pdf' };
      }
    | { event: 'linkedin_to_cv_copy_section'; properties: { page_path: string; section: string } }
    | {
          event: 'linkedin_to_cv_cta_editor_click';
          properties: { page_path: string; cta_location: string; cta_text: string };
      }
    | {
          event: 'linkedin_to_cv_cta_templates_click';
          properties: { page_path: string; cta_location: string; cta_text: string };
      }
    | { event: 'profile_photo_tool_view'; properties: { page_path: string; source?: string; has_return_cv?: boolean } }
    | { event: 'linkedin_photo_check_started'; properties: { page_path: string; locale: 'nl' | 'en' } }
    | { event: 'linkedin_photo_check_completed'; properties: { page_path: string; locale: 'nl' | 'en'; score: number; band: string } }
    | { event: 'linkedin_photo_check_failed'; properties: { page_path: string; locale: 'nl' | 'en'; error: string } }
    | { event: 'linkedin_photo_check_cta_clicked'; properties: { page_path: string; locale: 'nl' | 'en'; score: number } }
    | { event: 'clarity_consent_shown'; properties: { page_path: string; locale: 'nl' | 'en'; reopened: boolean } }
    | { event: 'clarity_consent_chosen'; properties: { page_path: string; locale: 'nl' | 'en'; choice: 'granted' | 'denied'; reopened: boolean } }
    | { event: 'client_error_shown'; properties: { page_path: string; boundary: 'route' | 'global'; message: string; digest: string | null } }
    | { event: 'profile_photo_cv_photo_used'; properties: { page_path: string } }
    | { event: 'profile_photo_applied_to_cv'; properties: { page_path: string; target: 'return_cv' | 'new_cv' } }
    | { event: 'profile_photo_offer_viewed'; properties: ProfilePhotoOfferContext }
    | { event: 'profile_photo_offer_clicked'; properties: ProfilePhotoOfferContext }
    | {
          event: 'profile_photo_checkout_click';
          properties: { page_path: string; amount_cents: number; currency: string };
      }
    | {
          event: 'profile_photo_submit';
          properties: {
              page_path: string;
              style: string;
              file_count?: number;
              clothing_preference?: 'keep' | 'adapt';
              expression_preference?: 'keep' | 'approachable';
              quality_warning_count?: number;
          };
      }
    | {
          event: 'profile_photo_generated';
          properties: { page_path: string; style: string; images_generated: number };
      }
    | {
          event: 'profile_photo_variant_selected';
          properties: { page_path: string; image_id: string; variant_position: number; style: string };
      }
    | {
          event: 'profile_photo_refine_submit';
          properties: { page_path: string; style: string; refinement_length: number };
      }
    | {
          event: 'profile_photo_refined';
          properties: { page_path: string; style: string; images_generated: number };
      }
    | { event: 'profile_photo_download'; properties: { page_path: string; image_id: string; style: string } }
    | {
          event: 'profile_photo_cta_editor_click';
          properties: { page_path: string; cta_location: string; cta_text: string };
      }
    // CV score tool
    | { event: 'cv_score_tool_viewed'; properties: Record<string, never> }
    | { event: 'cv_score_input_provided'; properties: { input_type: 'file' | 'text' } }
    | {
          event: 'cv_score_result_shown';
          properties: {
              total_score: number;
              score_band: 'critical' | 'fair' | 'good' | 'excellent';
              top_issue_dimension: string;
          };
      }
    | { event: 'cv_score_cta_clicked'; properties: { button: 'editor' | 'templates' } }
    | { event: 'cv_score_failed'; properties: { input_type: 'file' | 'text'; status: number } }
    | { event: 'ats_checker_started'; properties: { locale: 'nl' | 'en'; input_type: 'file' | 'text' } }
    | { event: 'ats_checker_completed'; properties: { locale: 'nl' | 'en'; input_type: 'file' | 'text'; score_band: string; duration_ms: number } }
    | { event: 'ats_checker_failed'; properties: { locale: 'nl' | 'en'; input_type: 'file' | 'text'; status: number } }
    | { event: 'job_search_submitted'; properties: { locale: 'nl' | 'en'; remote: boolean; with_cv: boolean; outcome: 'ok' | 'error'; results: number; cached: boolean; error?: string } }
    | { event: 'job_saved'; properties: { locale: 'nl' | 'en'; source: 'search' | 'manual' } }
    | { event: 'job_status_changed'; properties: { locale: 'nl' | 'en'; status: string } }
    | { event: 'job_tailored_cv_created'; properties: { locale: 'nl' | 'en'; reused: boolean } }
    | { event: 'cv_check_viewed'; properties: { locale: 'nl' | 'en'; entry: 'direct' | 'vacancy_page' | 'vacancy_mode' | 'chatgpt_guide' | 'app' | 'app_vacancy' } }
    | { event: 'cv_check_started'; properties: { locale: 'nl' | 'en'; mode: 'general' | 'vacancy'; input_type: 'file' | 'text' } }
    | {
          event: 'cv_check_completed';
          properties: {
              locale: 'nl' | 'en';
              mode: 'general' | 'vacancy';
              input_type: 'file' | 'text';
              grade_bucket: string;
              critical_count: number;
              failed_checks: string;
              ai_status: 'ok' | 'unavailable';
              text_source?: 'text' | 'file' | 'ocr';
              duration_ms: number;
              score_version: string;
          };
      }
    | { event: 'cv_check_failed'; properties: { locale: 'nl' | 'en'; mode: 'general' | 'vacancy'; input_type: 'file' | 'text'; code: string } }
    | { event: 'cv_check_fix_clicked'; properties: { locale: 'nl' | 'en'; check_id: string; category: string; handoff?: boolean; source?: 'main' | 'mobile' | 'strong_design'; preview?: 'ready' | 'loading' | 'failed' | 'none' } }
    | { event: 'cv_check_direct_download_clicked'; properties: { locale: 'nl' | 'en'; source: 'improve_panel' | 'strong_design'; resolved_count: number; grade_gain: number } }
    | { event: 'cv_check_preview_ready'; properties: { locale: 'nl' | 'en'; outcome: 'ok' | 'parse_failed' | 'rate_limited' | 'grade_failed'; grade_bucket?: string; grade_gain?: number; resolved_count?: number } }
    | { event: 'cv_check_vacancy_path_clicked'; properties: { locale: 'nl' | 'en' } }
    | { event: 'editor_check_viewed'; properties: { mode: 'check' | 'live'; surface: 'steps' | 'finish' | 'document'; grade_bucket: string; failed_count: number } }
    | { event: 'editor_check_fixed'; properties: { mode: 'check' | 'live'; surface: 'steps' | 'finish' | 'document'; check_id: string; grade: number } }
    | { event: 'editor_grade_chip_clicked'; properties: { grade_bucket: string; document_mode: boolean } }
    | { event: 'cv_check_rescan_clicked'; properties: { locale: 'nl' | 'en' } }
    | {
          event: 'letter_check_completed';
          properties: { placeholder: boolean; markdown: boolean; chat: boolean; standard_opening: boolean; trait_count: number; words: number };
      };

// ============================================================
// Core track function
// ============================================================
export function track<E extends AnalyticsEvent['event']>(
    event: E,
    properties: Extract<AnalyticsEvent, { event: E }>['properties']
): void {
    // Never track during SSR
    if (typeof window === 'undefined') return;
    if (!clientAgencyAnalyticsAllowed(event)) return;
    const attribution = getStoredAttribution();
    const identity = getAnalyticsIdentity();

    const payload = {
        event,
        properties: event.startsWith('ai_writing_') ? sanitizeAiWritingProperties(event, properties as Record<string, unknown>) : properties,
        timestamp: new Date().toISOString(),
        url: window.location.pathname,
        userAgent: navigator.userAgent,
        visitorId: identity.visitorId,
        sessionId: identity.sessionId,
        visitNumber: identity.visitNumber,
        screen: `${window.screen.width}x${window.screen.height}`,
        language: navigator.language,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        attribution,
    };

    // 1) Send to our internal endpoint (non-blocking)
    sendToInternal(payload);

    // 2) Forward to GA4 if configured
    if (!requiresAgencyAnalyticsConsent(event, window.location.pathname)) sendToGA4(event, properties);

}
// ============================================================
// Internal endpoint — fire-and-forget via sendBeacon + fetch fallback
// ============================================================
function sendToInternal(payload: Record<string, unknown>): void {
    const body = JSON.stringify(payload);

    // Prefer sendBeacon — works even when page is unloading
    if (typeof navigator.sendBeacon === 'function') {
        try {
            navigator.sendBeacon('/api/analytics', body);
            return;
        } catch {
            // Fall through to fetch
        }
    }

    // Fetch fallback
    fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
    }).catch(() => {
        // Silently fail — analytics should never break the app
    });
}

// ============================================================
// Google Analytics 4 — forward events via gtag
// ============================================================
declare global {
    interface Window {
        gtag?: (...args: unknown[]) => void;
    }
}

function sendToGA4(event: string, properties: Record<string, unknown>): void {
    if (typeof window.gtag === 'function') {
        window.gtag('event', event, properties);
    }
}

// ============================================================
// Page view tracker — call from AnalyticsProvider
// ============================================================
export function trackPageView(path: string): void {
    if (!clientAgencyAnalyticsAllowed('page_view', path)) return;
    ensureAttribution(path, window.location.search);
    maybeTrackLandingToEditor(path);
    track('page_view', {
        path,
        referrer: typeof document !== 'undefined' ? sanitizeReferrer(document.referrer) : undefined,
    });
}

export function trackLanding(path: string, search: string): void {
    if (typeof window === 'undefined') return;

    const attribution = ensureAttribution(path, search);
    if (!attribution) return;

    const alreadyTracked = window.sessionStorage.getItem(LANDING_TRACKED_SESSION_KEY);
    if (alreadyTracked) return;

    track('landing', {
        path,
        referrer: attribution.firstTouchReferrer,
        firstTouchCluster: attribution.firstTouchCluster,
        locale: attribution.locale,
    });
    window.sessionStorage.setItem(LANDING_TRACKED_SESSION_KEY, '1');
}

export function ensureAttribution(path: string, search: string): AttributionSnapshot | null {
    if (typeof window === 'undefined') return null;
    if (!clientAgencyAnalyticsAllowed('page_view', path)) return null;

    const nowIso = new Date().toISOString();
    const params = new URLSearchParams(search || '');
    const existing = getStoredAttribution();
    const updated = existing
        ? mergeAttributionTouch(existing, path, params, nowIso)
        : buildInitialAttribution(path, sanitizeReferrer(document.referrer || ''), params, nowIso);

    window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(updated));
    return updated;
}

export function getStoredAttribution(): AttributionSnapshot | null {
    if (typeof window === 'undefined') return null;
    if (!clientAgencyAnalyticsAllowed()) return null;

    try {
        const raw = window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return sanitizeAttribution(parsed);
    } catch {
        return null;
    }
}

function createAnalyticsId(prefix: string): string {
    const random =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

    return `${prefix}_${random}`;
}

function getAnalyticsIdentity(): { visitorId: string; sessionId: string; visitNumber: number } {
    let visitorId = window.localStorage.getItem(VISITOR_ID_STORAGE_KEY);
    if (!visitorId) {
        visitorId = createAnalyticsId('v');
        window.localStorage.setItem(VISITOR_ID_STORAGE_KEY, visitorId);
    }

    let sessionId = window.sessionStorage.getItem(SESSION_ID_SESSION_KEY);
    let visitNumber = Number(window.localStorage.getItem(VISIT_COUNT_STORAGE_KEY) || '0');

    if (!sessionId) {
        sessionId = createAnalyticsId('s');
        window.sessionStorage.setItem(SESSION_ID_SESSION_KEY, sessionId);
        visitNumber += 1;
        window.localStorage.setItem(VISIT_COUNT_STORAGE_KEY, String(visitNumber));
    }

    return {
        visitorId,
        sessionId,
        visitNumber: Number.isFinite(visitNumber) && visitNumber > 0 ? visitNumber : 1,
    };
}

export function markCompletionTracked(cvId: string): void {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(`${COMPLETION_TRACKED_PREFIX}${cvId}`, '1');
}

export function hasCompletionTracked(cvId: string): boolean {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(`${COMPLETION_TRACKED_PREFIX}${cvId}`) === '1';
}

export function markEditorStartedTracked(cvId: string): void {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(`${EDITOR_STARTED_TRACKED_PREFIX}${cvId}`, '1');
}

export function hasEditorStartedTracked(cvId: string): boolean {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(`${EDITOR_STARTED_TRACKED_PREFIX}${cvId}`) === '1';
}

export function markEditorFirstEditTracked(cvId: string): void {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(`${EDITOR_FIRST_EDIT_TRACKED_PREFIX}${cvId}`, '1');
}

export function hasEditorFirstEditTracked(cvId: string): boolean {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(`${EDITOR_FIRST_EDIT_TRACKED_PREFIX}${cvId}`) === '1';
}

function maybeTrackLandingToEditor(currentPath: string): void {
    if (typeof window === 'undefined') return;

    const previousPath = window.sessionStorage.getItem(PREVIOUS_PATH_SESSION_KEY) || '';

    if (isEditorPath(currentPath) && previousPath && !isEditorPath(previousPath)) {
        track('landing_to_editor', {
            fromPath: previousPath,
            toPath: currentPath,
        });
    }

    window.sessionStorage.setItem(PREVIOUS_PATH_SESSION_KEY, currentPath);
}
