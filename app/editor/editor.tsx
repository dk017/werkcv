"use client";
import {
    useState,
    useEffect,
    useCallback,
    useRef,
    useMemo,
    type KeyboardEvent as ReactKeyboardEvent,
    type MouseEvent as ReactMouseEvent,
    type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { useForm } from "react-hook-form";
import Link from "next/link";
import { CVData } from "@/lib/cv";
import { downloadDocxResponse, downloadPdfResponse } from "@/lib/pdf-download";
import AiWritingAssistant from "./AiWritingAssistant";
import type { WritingSelection, WritingChange } from "@/lib/ai-writing-changes";
import { createCvSaveQueue } from "@/lib/cv-save-queue";
import { entryForPreviewTarget, type PreviewEntryTarget, getStepStates, stepForPreviewTarget, stepForSection, stepParamName, previewSelectorsForStep, type EditorStepId } from "@/lib/editor-steps";
import { appPaths, type AppLocale } from "@/lib/app-v2-paths";
import { AppSidebar } from "@/components/app/AppFrame";
import { Icon } from "@/components/app/icons";
import { InlineEditProvider, type InlineEditApi, type InlineField } from "./templates/inline-edit";
import DocumentDesignPanel from "./DocumentDesignPanel";
import LayoutControls, { LAYOUT_LIMITS, type CvLayout } from "./LayoutControls";
import SectionDragHandles from "./SectionDragHandles";
import { NewCvDialogProvider } from "@/components/app/NewCvDialog";
import StepsTopBar from "./StepsTopBar";
import { StepHeader, StepNav } from "./StepParts";
import StartChoicePanel from "./StartChoicePanel";
import {
    START_CHOICE_EXPERIMENT,
    getOrAssignStartChoiceVariant,
    isStartChoiceDone,
    markStartChoiceDone,
    withoutExamplePerson,
    type StartChoiceOption,
    type StartChoiceVariant,
    type StartExampleSummary,
} from "@/lib/start-choice";
import StepsFinishPanel from "./StepsFinishPanel";
import { CLASSIC_SECTION_STYLES, SectionStylesProvider, stepsSectionStyles } from "./section-styles";
import { updateCV, updateCVTemplate, updateCVColorTheme, getCheckoutURL } from "../actions";
import { savePublicDraft, type PublicEditorFlow } from "@/lib/public-cv-draft";
import {
    ExperienceSection,
    EducationSection,
    SkillsSection,
    LanguagesSection,
    InternshipsSection,
    InterestsSection,
    PropertiesSection,
    CoursesSection,
    AwardsSection,
    ReferencesSection,
    SideActivitiesSection,
    CustomSectionsSection
} from "./sections";
import TemplateSelector, { getTemplatePreviewData, TemplateGallery } from "./TemplateSelector";
import ColorThemePicker from "./ColorThemePicker";
import CVUploader from "./CVUploader";
import CvScoreWidget from "./CvScoreWidget";
import KeywordScannerWidget from "./KeywordScannerWidget";
import PhotoUpload from "./PhotoUpload";
import { cvDownloadPrice, jobPassPrice, profilePhotoBumpPrice, profilePhotoPrice } from "@/lib/site-content";
import { getProfilePhotoToolPath } from "@/lib/profile-photo-cv";
import { PhotoTransformation } from "@/components/profile-photo/PhotoBeforeAfter";
import { profilePhotoExamples } from "@/lib/profile-photo-examples";
import { usePriceCopy } from "@/components/pricing/usePriceCopy";
import {
    hasCompletionTracked,
    hasEditorFirstEditTracked,
    hasEditorStartedTracked,
    markCompletionTracked,
    markEditorFirstEditTracked,
    markEditorStartedTracked,
    track,
    type CvUploadSource,
} from "@/lib/analytics";
import { UiLanguage } from "@/lib/ui-language";
import {
    getCompletionState,
    type CompletionState,
    type CompletionStep,
    type CompletionStepId,
} from "@/lib/cv-completion";
import { getTargetVacancySessionKey } from "@/lib/cover-letter-session";
import { PENDING_EXAMPLE_CV_STORAGE_KEY, parsePendingExampleCV, type PendingExampleCV } from "@/lib/pending-example-cv";
import { parseEnglishRoleExampleStartSource } from "@/lib/english-role-examples";
import {
    isPendingCvMatch,
    PENDING_CV_MATCH_STORAGE_KEY,
    PENDING_CV_MATCH_TTL_MS,
} from "@/lib/pending-cv-match";
import type { CvVacatureMatchResult } from "@/lib/tools/cv-vacature-match";
import { cvVacatureMatchResultSchema } from "@/lib/tools/cv-vacature-match-schema";
import { suggestTargetRoleFromExperience } from "@/lib/cv-normalize";
import {
    cvSectionHasSubstantiveContent,
    getCvSectionLabel,
    getOrderedSectionIds,
    moveSectionWithinLane,
    normalizeCvSectionOrder,
    reorderSectionsInLane,
    resolveCvSectionLayout,
    type CvBodySectionId,
} from "@/lib/cv-sections";
import { isCvEmpty } from "@/lib/cv-empty";
import ScaledCvPreview, { A4_WIDTH_PX } from "./ScaledCvPreview";
import FullCvPreviewDialog from "./FullCvPreviewDialog";
import SectionOrderPanel from "./SectionOrderPanel";
import EditorFeedbackWidget from "./EditorFeedbackWidget";
import CheckoutExitQuestion from "@/components/checkout/CheckoutExitQuestion";
import type { CheckoutPlan } from "./CheckoutPlanSheet";
import DownloadUnlockModal from "./DownloadUnlockModal";
import CustomerQuote from "@/components/CustomerQuote";
import { markCheckoutPending } from "@/lib/checkout-exit";
import { hasEditorFileHandoff, isCvCheckStartSource, takeCheckedCvDataForEditor, takeCheckedCvForEditor, type HandedOverCheck } from "@/lib/cv-check/handoff";
import CheckTodoPanel, { formatCheckGrade } from "./CheckTodoPanel";
import { useCvGrade } from "./useCvGrade";
import { cvSchema } from "@/lib/cv";
import WorkspaceSwitcher from "@/components/workspace/WorkspaceSwitcher";
import type { WorkspaceEntitlements } from "@/lib/workspace/types";
import {
    editorFocusAnchor,
    normalizeEditorFocus,
    type EditorFocusTarget,
} from "@/lib/editor-focus";

interface EditorProps {
    initialData: CVData;
    id: string;
    initialTemplateId: string;
    initialColorThemeId: string;
    accountEmail: string;
    uiLanguage?: UiLanguage;
    agencyRouteLocked?: boolean;
    workspaceContext?: {
        kind: "personal" | "matchpack";
        label: string;
        backHref: string;
        canEdit: boolean;
        canEditDesign: boolean;
        canExport: boolean;
        downloadMode: "personal_checkout" | "matchpack_export";
    };
    workspaceEntitlements?: WorkspaceEntitlements;
    workspaceSwitcherEnabled?: boolean;
    /** This CV is already paid for (or free): the download button then shows no price. */
    downloadIncluded?: boolean;
    /** The Sollicitatiepas / Compleet Sollicitatiepakket is for sale and this CV still needs paying. */
    jobPassOffered?: boolean;
    /** Offer the +€6.95 AI Profile Photo order bump inside the checkout unlock modal. */
    profilePhotoBumpOffered?: boolean;
    aiReviewEnabled?: boolean;
    initialContentVersion?: string;
    mode?: "account" | "public";
    publicDraftId?: string;
    publicFlow?: PublicEditorFlow;
    publicSource?: string;
    /** Public mode: import the CV handed over by the CV-check (lib/cv-check/handoff.ts) on open. */
    publicImportCheckedCv?: boolean;
    /** Public mode: single-use token from an AI-assistant (MCP) link, exchanged for the CV it carries. */
    publicHandoffToken?: string | null;
    /** Public mode: where the visitor started, kept on the draft so the claimed CV keeps it. */
    publicStartSource?: string;
    /** Public mode: open the uploader once ("Upload je cv" starts without an account). */
    publicOpenUploader?: boolean;
    onPublicDownloadRequest?: (input: {
        /** CV-check flow: the grade before and after the to-do list, for the download dialog. */
        checkSummary?: { first: number; current: number; doneCount: number; total: number } | null;
        data: CVData;
        templateId: string;
        colorThemeId: string;
        draftId: string;
        flow: PublicEditorFlow;
        source: string;
    }) => void | Promise<void>;
    /** "steps" shows one part of the CV at a time (app v2, lib/app-v2.ts). */
    layoutVariant?: "classic" | "steps";
    /** Public mode only: allow the stepped layout (full screen, no account rail). */
    publicStepsLayout?: boolean;
    initialStep?: EditorStepId;
    initialTargetVacancy?: string;
    /** Opened from a content page while this CV was in progress (lib/editor-resume.ts): link to a new CV. */
    resumedNewCvHref?: string;
}

// Reusable input styles for cleaner, calmer form UI
const inputClass = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100";
const inputStyle = undefined;
// Steps layout: parts of the live preview that open a step get a dashed outline on hover.
const EDITOR_MODE_STORAGE_KEY = "werkcv_editor_mode_v1";

const STEPS_CARD_HEADING = "text-[17px] font-extrabold text-[var(--wk-ink)]";

const PREVIEW_CLICK_TO_EDIT_CLASS = [
    "[&_[data-cv-section]]:cursor-pointer [&_[data-cv-edit]]:cursor-pointer",
    "[&_[data-cv-section]]:rounded-sm [&_[data-cv-edit]]:rounded-sm",
    "[&_[data-cv-section]:hover]:outline-dashed [&_[data-cv-edit]:hover]:outline-dashed",
    "[&_[data-cv-section]:hover]:outline-[3px] [&_[data-cv-edit]:hover]:outline-[3px]",
    "[&_[data-cv-section]:hover]:outline-offset-[6px] [&_[data-cv-edit]:hover]:outline-offset-[6px]",
    "[&_[data-cv-section]:hover]:outline-[#4ecdc4] [&_[data-cv-edit]:hover]:outline-[#4ecdc4]",
].join(" ");
const DESKTOP_PREVIEW_SCALE = 0.58;
const DESKTOP_PREVIEW_MIN_SCALE = 0.42;
const DESKTOP_PREVIEW_MAX_SCALE = 1.4;
const DESKTOP_PREVIEW_GUTTER_PX = 0;
const EDITOR_PANE_WIDTH_STORAGE_KEY = "werkcv_editor_pane_width";
const DEFAULT_EDITOR_PANE_WIDTH = 50;
const MIN_EDITOR_PANE_WIDTH = 40;
const MAX_EDITOR_PANE_WIDTH = 60;
const COMPACT_EDITOR_TOOLBAR_WIDTH_PX = 980;
const READY_TO_DOWNLOAD_TRACKED_PREFIX = 'werkcv_ready_to_download_tracked_';
const CHECKOUT_FLOW_VARIANT = 'direct' as const;

type DownloadSource = 'toolbar' | 'post_completion_tools' | 'checkout_exit_question';
type TemplateSelectorSource = 'toolbar' | 'ready_state';
type MatchImportFeedback =
    | { status: 'idle' }
    | { status: 'importing' }
    | { status: 'success'; result: CvVacatureMatchResult }
    | { status: 'error'; message: string };
type OptionalSectionId =
    | 'internships'
    | 'courses'
    | 'awards'
    | 'interests'
    | 'properties'
    | 'references'
    | 'sideActivities'
    | 'customSections';

// How the person is working right now (classic editor, stepped form or "Op je CV"); added to every
// editor event so downloads, checkouts and payments can be compared by mode.
let currentEditorMode: "classic" | "form" | "document" = "classic";

function getEditorSearchContext() {
    if (typeof window === 'undefined') {
        return {
            editorMode: currentEditorMode,
            startSource: undefined,
            requestedTemplate: undefined,
            pagePath: undefined,
        };
    }

    const params = new URLSearchParams(window.location.search);
    const startSource = params.get('startSource') || undefined;
    const roleExampleSource = parseEnglishRoleExampleStartSource(startSource);
    return {
        editorMode: currentEditorMode,
        startSource,
        requestedTemplate: params.get('template') || undefined,
        pagePath: window.location.pathname,
        ...(roleExampleSource
            ? {
                roleSlug: roleExampleSource.roleSlug,
                entryMethod: roleExampleSource.entryMethod,
            }
            : {}),
    };
}

function getOptionalSectionOptions(uiLanguage: UiLanguage): Array<{ id: OptionalSectionId; label: string }> {
    if (uiLanguage === "en") {
        return [
            { id: "interests", label: "Interests" },
            { id: "properties", label: "Strengths" },
            { id: "courses", label: "Courses/Certificates" },
            { id: "internships", label: "Internships" },
            { id: "awards", label: "Achievements" },
            { id: "references", label: "References" },
            { id: "sideActivities", label: "Side Activities" },
            { id: "customSections", label: "Custom Section" },
        ];
    }

    return [
        { id: "interests", label: "Interesses" },
        { id: "properties", label: "Eigenschappen" },
        { id: "courses", label: "Cursussen/Certificaten" },
        { id: "internships", label: "Stages" },
        { id: "awards", label: "Prestaties" },
        { id: "references", label: "Referenties" },
        { id: "sideActivities", label: "Nevenactiviteiten" },
        { id: "customSections", label: "Eigen onderdeel" },
    ];
}

function ensureEditorData(data: CVData, fallbackLanguage: UiLanguage = "nl"): CVData {
    return {
        ...data,
        experience: data.experience.map((entry, index) => ({ ...entry, entryId: entry.entryId || `legacy-${index}` })),
        personal: {
            ...data.personal,
            resumeLanguage: data.personal.resumeLanguage ?? fallbackLanguage,
        },
        references: data.references ?? [],
        sideActivities: data.sideActivities ?? [],
        customSections: data.customSections ?? [],
        properties: data.properties ?? [],
        sectionOrder: normalizeCvSectionOrder(data.sectionOrder),
    };
}

function deriveVisibleOptionalSections(data: CVData): Record<OptionalSectionId, boolean> {
    return {
        internships: cvSectionHasSubstantiveContent(data, "internships"),
        courses: cvSectionHasSubstantiveContent(data, "courses"),
        awards: cvSectionHasSubstantiveContent(data, "awards"),
        interests: cvSectionHasSubstantiveContent(data, "interests"),
        properties: cvSectionHasSubstantiveContent(data, "properties"),
        references: cvSectionHasSubstantiveContent(data, "references"),
        sideActivities: cvSectionHasSubstantiveContent(data, "sideActivities"),
        customSections: cvSectionHasSubstantiveContent(data, "customSections"),
    };
}

function hasAdditionalPersonalDetails(data: CVData): boolean {
    const personal = data.personal;
    return [
        personal.photo,
        personal.address,
        personal.postalCode,
        personal.birthDate,
        personal.birthPlace,
        personal.nationality,
        personal.driversLicense,
        personal.gender,
        personal.maritalStatus,
        personal.linkedIn,
        personal.github,
        personal.website,
    ].some((value) => typeof value === "string" && value.trim().length > 0);
}

function CompletionPanel({
    state,
    onGoToStep,
    uiLanguage,
}: {
    state: CompletionState;
    onGoToStep: (step: CompletionStep) => void;
    uiLanguage: UiLanguage;
}) {
    const isEnglish = uiLanguage === "en";
    const tr = (dutch: string, english: string) => (isEnglish ? english : dutch);
    const progressColor = state.isComplete ? "bg-emerald-600" : state.isReady ? "bg-teal-500" : "bg-slate-900";

    return (
        <section className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                        {state.isComplete
                            ? tr("CV compleet", "CV complete")
                            : state.isReady
                                ? tr("Klaar om te downloaden", "Ready to download")
                                : tr("CV voortgang", "CV progress")}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                        {state.isComplete
                            ? tr("Klaar om te downloaden", "Ready to download")
                            : state.isReady && state.nextStep
                                ? tr(`Aanbevolen voor 100%: ${state.nextStep.label}`, `Recommended for 100%: ${state.nextStep.label}`)
                            : state.nextStep
                                ? tr(`Volgende: ${state.nextStep.label}`, `Next: ${state.nextStep.label}`)
                                : tr("Bijna klaar", "Almost done")}
                    </p>
                </div>
                <span className={`shrink-0 text-sm font-bold ${state.isComplete || state.isReady ? "text-emerald-700" : "text-slate-700"}`}>
                    {state.isComplete ? "✓ 100%" : state.isReady ? `✓ ${state.score}%` : `${state.score}%`}
                </span>
            </div>

            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                    className={`h-full rounded-full ${progressColor} transition-all duration-300`}
                    style={{ width: `${state.score}%` }}
                />
            </div>

            <div className="mt-3 grid grid-cols-5 gap-1">
                {state.steps.map((step) => (
                    <button
                        key={step.id}
                        type="button"
                        onClick={() => onGoToStep(step)}
                        className="group min-w-0 text-left"
                        title={step.hint}
                    >
                        <span className="flex items-center gap-1.5">
                            <span className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${step.complete ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 bg-white text-slate-400 group-hover:border-slate-500"}`}>
                                {step.complete ? "✓" : ""}
                            </span>
                            <span className={`hidden truncate text-[11px] font-medium sm:block ${step.complete ? "text-emerald-800" : "text-slate-500"}`}>
                                {step.label}
                            </span>
                        </span>
                    </button>
                ))}
            </div>
        </section>
    );
}

function getCheckoutFailureReason(error: unknown): string {
    if (error instanceof Error && error.message) {
        return error.message.slice(0, 160);
    }
    return "unknown";
}

export default function Editor({
    initialData,
    id,
    initialTemplateId,
    initialColorThemeId,
    accountEmail,
    uiLanguage = "nl",
    agencyRouteLocked = false,
    workspaceContext,
    workspaceEntitlements,
    workspaceSwitcherEnabled = false,
    downloadIncluded = false,
    jobPassOffered = false,
    profilePhotoBumpOffered = false,
    aiReviewEnabled = false,
    initialContentVersion,
    mode = "account",
    publicDraftId,
    publicFlow = "consumer",
    publicSource = "public_editor",
    publicImportCheckedCv = false,
    publicHandoffToken = null,
    publicStartSource,
    publicOpenUploader = false,
    onPublicDownloadRequest,
    layoutVariant = "classic",
    publicStepsLayout = false,
    initialStep = "persoonlijk",
    resumedNewCvHref,
    initialTargetVacancy = "",
}: EditorProps) {
    const isEnglish = uiLanguage === "en";
    const isPublicMode = mode === "public";
    const isMatchPackWorkspace = workspaceContext?.kind === "matchpack" || agencyRouteLocked;
    // Visitors without an account get the stepped app layout only where a page asks for it (the
    // CV-check improve page); the homepage editor stays classic.
    const isSteps = layoutVariant === "steps" && (!isPublicMode || publicStepsLayout) && !isMatchPackWorkspace;
    const isPublicSteps = isPublicMode && isSteps;
    const appLocale: AppLocale = isEnglish ? "en" : "nl";
    const isReadOnlyWorkspace = Boolean(isMatchPackWorkspace && workspaceContext && !workspaceContext.canEdit);
    const canChangeWorkspaceDesign = !isMatchPackWorkspace || !workspaceContext || workspaceContext.canEditDesign;
    const canDownloadWorkspace = !isMatchPackWorkspace || Boolean(workspaceContext?.canExport);
    const tr = (dutch: string, english: string) => (isEnglish ? english : dutch);
    const normalizedInitialData = ensureEditorData(initialData, uiLanguage);
    const optionalSectionOptions = getOptionalSectionOptions(uiLanguage);
    const genderOptions = [
        { value: "", label: tr("Selecteer...", "Select...") },
        { value: "Man", label: tr("Man", "Male") },
        { value: "Vrouw", label: tr("Vrouw", "Female") },
        { value: "Anders", label: tr("Anders", "Other") },
    ];
    const maritalStatusOptions = [
        { value: "", label: tr("Selecteer...", "Select...") },
        { value: "Ongehuwd", label: tr("Ongehuwd", "Single") },
        { value: "Gehuwd", label: tr("Gehuwd", "Married") },
        { value: "Samenwonend", label: tr("Samenwonend", "Cohabiting") },
        { value: "Gescheiden", label: tr("Gescheiden", "Divorced") },
    ];
    const supportNotifiedMessage = tr(
        "We hebben een technisch probleem aan onze kant gedetecteerd. Ons team is op de hoogte en bekijkt dit zo snel mogelijk. Als het nodig is, nemen we contact op via je e-mailadres.",
        "We hit a technical issue on our side. Our team has been notified and will review it shortly. If needed, we will contact you at your email address."
    );
    const {
        register,
        control,
        handleSubmit,
        watch,
        reset,
        setValue,
        getValues,
        formState: { isSubmitting },
    } = useForm<CVData>({
        defaultValues: normalizedInitialData,
    });

    const data = watch();
    const isCurrentCvEmpty = isCvEmpty(data);
    const completionState = getCompletionState(data, uiLanguage);
    const completionScore = completionState.score;
    const isReadyToDownload = completionState.isReady;
    const remainingCoreSteps = completionState.steps.filter((step) => !step.complete).length;
    const [previewEntry, setPreviewEntry] = useState<PreviewEntryTarget | null>(null);
    const [activeStep, setActiveStep] = useState<EditorStepId>(initialStep);
    const stepStates = getStepStates(data);
    const formScrollRef = useRef<HTMLDivElement>(null);
    const sectionStyles = isSteps
        ? stepsSectionStyles({ showHeading: activeStep === "vaardigheden" || activeStep === "extra" })
        : CLASSIC_SECTION_STYLES;
    const fieldInputClass = isSteps ? sectionStyles.input : inputClass;
    const labelClass = isSteps ? sectionStyles.label : "block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1.5";
    const goToStep = (step: EditorStepId, source: string) => {
        setActiveStep(step);
        setPreviewEntry(null);
        const url = new URL(window.location.href);
        url.searchParams.set(stepParamName(appLocale), step);
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        formScrollRef.current?.scrollTo({ top: 0 });
        track("cta_clicked", { location: "editor_steps", label: `${source}_${step}` });
    };
    const [isSaved, setIsSaved] = useState(true);
    const [saveProblem, setSaveProblem] = useState(false);
    const [saveQueue] = useState(() => createCvSaveQueue(
        initialContentVersion,
        (snapshot: { data: CVData; source: "upload" | "manual_save" | "auto_save" | "download" }, version) =>
            updateCV(id, snapshot.data, { source: snapshot.source, uiLanguage, expectedContentVersion: version }),
    ));
    const saveEditorData = useCallback(async (snapshot: CVData, source: "upload" | "manual_save" | "auto_save" | "download") => {
        const result = await saveQueue.save({ data: snapshot, source });
        if (!result.success) {
            setSaveProblem(true);
            setIsSaved(false);
        } else {
            setSaveProblem(false);
            setIsSaved(JSON.stringify(watch()) === JSON.stringify(snapshot));
        }
        return result;
    }, [saveQueue, watch]);
    const [isDownloading, setIsDownloading] = useState(false);
    const [isDownloadingDocx, setIsDownloadingDocx] = useState(false);
    const [unlockModalSource, setUnlockModalSource] = useState<DownloadSource | null>(null);
    const [isStartingCheckout, setIsStartingCheckout] = useState(false);
    const [isPublicEditorFullscreen, setIsPublicEditorFullscreen] = useState(false);
    const [templateId, setTemplateId] = useState(initialTemplateId);
    const [colorThemeId, setColorThemeId] = useState(initialColorThemeId);
    const [isDesignSaving, setIsDesignSaving] = useState(false);
    const [designSaveError, setDesignSaveError] = useState<string | null>(null);
    const designSaveRequestRef = useRef(0);
    const [showUploader, setShowUploader] = useState(false);
    const [uploaderSource, setUploaderSource] = useState<CvUploadSource>("toolbar");
    // The CV someone just checked on /cv-check, imported without uploading it again.
    const [uploaderInitialFile, setUploaderInitialFile] = useState<File | null>(null);
    const [pageCount, setPageCount] = useState(1);
    const [desktopPreviewScale, setDesktopPreviewScale] = useState(DESKTOP_PREVIEW_SCALE);
    const [mobilePreviewScale, setMobilePreviewScale] = useState(0.42);
    const [isMobilePreviewOpen, setIsMobilePreviewOpen] = useState(false);
    const [isFinalPdfPreviewOpen, setIsFinalPdfPreviewOpen] = useState(false);
    // Pages of the real PDF while the final PDF view is open. Kept apart from the live preview's count,
    // which uses a different renderer and kept overwriting it (e.g. "3 pages" for a 2-page PDF).
    const [finalPdfPageCount, setFinalPdfPageCount] = useState<number | null>(null);
    const [editorPaneWidth, setEditorPaneWidth] = useState(DEFAULT_EDITOR_PANE_WIDTH);
    const [panePreferenceLoaded, setPanePreferenceLoaded] = useState(false);
    const [isDesktopSplit, setIsDesktopSplit] = useState(false);
    const [isResizingPanes, setIsResizingPanes] = useState(false);
    const [isCompactToolbar, setIsCompactToolbar] = useState(false);
    const [isTemplateSelectorOpen, setIsTemplateSelectorOpen] = useState(false);
    const [templateSelectorSource, setTemplateSelectorSource] = useState<TemplateSelectorSource>("toolbar");
    const [showPostUploadReview, setShowPostUploadReview] = useState(false);
    const [showDesignWorkspace, setShowDesignWorkspace] = useState(() => isPublicMode || !isCvEmpty(normalizedInitialData));
    const [showMobilePhoto, setShowMobilePhoto] = useState(() => Boolean(normalizedInitialData.personal.photo));
    const [suggestedTargetRole, setSuggestedTargetRole] = useState<string | null>(null);
    const [visibleOptionalSections, setVisibleOptionalSections] = useState<Record<OptionalSectionId, boolean>>(
        () => deriveVisibleOptionalSections(normalizedInitialData)
    );
    const [showAdditionalPersonalDetails, setShowAdditionalPersonalDetails] = useState(
        () => hasAdditionalPersonalDetails(normalizedInitialData)
    );
    const [editorFocusContext, setEditorFocusContext] = useState<EditorFocusTarget | null>(null);
    const editorFocusAppliedRef = useRef(false);
    const pendingExampleApplyStartedRef = useRef(false);

    useEffect(() => {
        const url = new URL(window.location.href);
        if (url.searchParams.get('downloadIntent') !== '1') return;
        setIsFinalPdfPreviewOpen(true);
        url.searchParams.delete('downloadIntent');
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }, []);

    useEffect(() => {
        if (editorFocusAppliedRef.current) return;
        const url = new URL(window.location.href);
        const focus = normalizeEditorFocus(url.searchParams.get("focus"));
        if (!focus) return;

        let userInteracted = false;
        const markInteraction = () => {
            userInteracted = true;
        };
        window.addEventListener("pointerdown", markInteraction, { once: true, capture: true });
        window.addEventListener("keydown", markInteraction, { once: true, capture: true });

        const timeout = window.setTimeout(() => {
            if (userInteracted || editorFocusAppliedRef.current) return;
            const anchor = document.getElementById(editorFocusAnchor(focus));
            if (!anchor) return;

            const focusTarget = focus === "profile"
                ? anchor.querySelector<HTMLElement>('[name="personal.summary"]')
                : anchor.querySelector<HTMLElement>('[name^="skills."][name$=".name"]')
                    ?? anchor.querySelector<HTMLElement>('[data-editor-focus-heading="skills"]');
            const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            anchor.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
            focusTarget?.focus({ preventScroll: true });
            setEditorFocusContext(focus);
            editorFocusAppliedRef.current = true;
            url.searchParams.delete("focus");
            window.history.replaceState(
                window.history.state,
                "",
                `${url.pathname}${url.search}${url.hash}`,
            );
        }, 0);

        return () => {
            window.clearTimeout(timeout);
            window.removeEventListener("pointerdown", markInteraction, { capture: true });
            window.removeEventListener("keydown", markInteraction, { capture: true });
        };
    }, []);
    const [atsTargetRole, setAtsTargetRole] = useState(initialData.personal.title || '');
    const [targetVacancy, setTargetVacancy] = useState(initialTargetVacancy);
    const [writingSelection, setWritingSelection] = useState<WritingSelection | null>(null);
    const [writingHistory, setWritingHistory] = useState<Array<WritingChange & { historyId: string }>>([]);
    const [matchImportFeedback, setMatchImportFeedback] = useState<MatchImportFeedback>({ status: 'idle' });
    const publicStorageWarningRef = useRef(false);
    const editorSplitRef = useRef<HTMLDivElement>(null);
    const editorPaneRef = useRef<HTMLDivElement>(null);
    const desktopPreviewViewportRef = useRef<HTMLDivElement>(null);
    const mobilePreviewDialogRef = useRef<HTMLDialogElement>(null);
    const mobilePreviewTriggerRef = useRef<HTMLButtonElement>(null);
    const mobilePreviewPreviousFocusRef = useRef<HTMLElement | null>(null);
    const publicEditorScrollPositionRef = useRef<{ x: number; y: number } | null>(null);
    const paneResizeRef = useRef<{
        startX: number;
        startWidth: number;
        trackWidth: number;
    } | null>(null);
    const progressMilestonesTrackedRef = useRef<Set<number>>(new Set());
    const completedSectionsTrackedRef = useRef<Set<CompletionStepId>>(new Set());
    const progressTrackingInitializedRef = useRef(false);
    const readyToDownloadTrackedRef = useRef(false);
    const uploadIntentHandledRef = useRef(false);
    // Set after handleCVParsed is defined; lets the handoff effect below apply a CV without re-parsing.
    const handleCVParsedRef = useRef<(data: CVData) => void>(() => undefined);
    // The CV-check findings shown as a to-do list (CV-check flow only). Kept per CV for this browser
    // session so a reload keeps the list.
    const checkTodoKey = `werkcv_cv_check_todo_v1:${id}`;
    const checkSummaryRef = useRef<{ first: number; current: number; doneCount: number; total: number } | null>(null);
    const [checkTodo, setCheckTodo] = useState<HandedOverCheck[] | null>(() => {
        if (typeof window === "undefined") return null;
        try {
            const stored = JSON.parse(window.sessionStorage.getItem(checkTodoKey) || "null");
            return Array.isArray(stored) && stored.length ? (stored as HandedOverCheck[]) : null;
        } catch {
            return null;
        }
    });
    // Link from an AI assistant (MCP): "loading" while the one-time token is exchanged, "failed" when it is no longer valid.
    const [handoffState, setHandoffState] = useState<"idle" | "loading" | "failed" | "busy">(publicHandoffToken ? "loading" : "idle");
    const handoffExchangedRef = useRef(false);
    const matchImportHandledRef = useRef(false);
    const quickBuildViewedRef = useRef(false);
    const quickBuildStartedRef = useRef(false);
    const isGuidedBuild = !showDesignWorkspace && !isReadyToDownload;
    // Keep the guided checklist while showing the visual result immediately.
    // Editable workspaces should never make users earn access to the preview.
    const showLivePreview = isPublicMode || !isReadOnlyWorkspace || showDesignWorkspace || isReadyToDownload;
    const shouldRenderDesktopPreview = showLivePreview && (isDesktopSplit || (isPublicMode && layoutVariant !== "steps"));
    const previewData = isCurrentCvEmpty ? getTemplatePreviewData(uiLanguage) : data;

    // Two ways to work (stepped editor, desktop): "Formulier" (the steps) or "Op je CV" (document
    // mode: the form pane hides, the CV is edited in place, design controls sit on the right).
    // In-place edits write to the same form values, so autosave, the steps and the PDF stay in sync.
    const [editorMode, setEditorMode] = useState<"form" | "document">("form");
    useEffect(() => {
        try {
            if (window.localStorage.getItem(EDITOR_MODE_STORAGE_KEY) === "document") setEditorMode("document");
        } catch { /* storage blocked: keep the form */ }
    }, []);
    const documentModeAvailable = isSteps && !isCurrentCvEmpty && !isReadOnlyWorkspace;
    const documentMode = documentModeAvailable && editorMode === "document" && isDesktopSplit;
    const inlineEditActive = documentMode;
    const inlineFirstEditTracked = useRef(false);
    const inlineFocusRequest = useRef<string | null>(null);
    const [isFittingPage, setIsFittingPage] = useState(false);
    const [fitPageFailed, setFitPageFailed] = useState(false);
    const setCvLayout = (next: CvLayout) => {
        const previous: CvLayout = getValues("layout") ?? {};
        const label = Object.keys(next).length === 0 ? "reset"
            : next.font !== previous.font ? `font_${next.font ?? "template"}`
            : next.fontScale !== previous.fontScale ? "font_size"
            : next.lineSpacing !== previous.lineSpacing ? "line_spacing"
            : next.sectionSpacing !== previous.sectionSpacing ? "section_spacing" : null;
        setFitPageFailed(false);
        setValue("layout", next, { shouldDirty: true });
        if (label) track("cta_clicked", { location: "editor_document_layout", label });
    };
    // Tighten spacing, then line height, then font size, until the CV fits on one page. Never
    // loosens what the user already set; restores the original settings when it cannot fit.
    const fitOnOnePage = async () => {
        const original: CvLayout = { ...(getValues("layout") ?? {}) };
        const tighter = (key: keyof typeof LAYOUT_LIMITS, target: number) => Math.max(LAYOUT_LIMITS[key].min, Math.min(original[key] ?? 1, target));
        const steps: Array<[number, number, number]> = [
            [0.8, 1, 1], [0.6, 1, 1], [0.6, 0.95, 1], [0.5, 0.9, 1], [0.5, 0.9, 0.95], [0.4, 0.88, 0.92], [0.4, 0.85, 0.9], [0.4, 0.85, 0.85],
        ];
        setIsFittingPage(true);
        setFitPageFailed(false);
        for (const [gap, line, size] of steps) {
            setValue("layout", { ...original, sectionSpacing: tighter("sectionSpacing", gap), lineSpacing: tighter("lineSpacing", line), fontScale: tighter("fontScale", size) }, { shouldDirty: true });
            await new Promise((resolve) => setTimeout(resolve, 350));
            if (pageCountRef.current <= 1) {
                setIsFittingPage(false);
                track("cta_clicked", { location: "editor_document_layout", label: "fit_one_page_success" });
                return;
            }
        }
        setValue("layout", original, { shouldDirty: true });
        setIsFittingPage(false);
        setFitPageFailed(true);
        track("cta_clicked", { location: "editor_document_layout", label: "fit_one_page_failed" });
    };
    const reorderSectionInDocument = (sectionId: CvBodySectionId, visibleLane: CvBodySectionId[], targetIndex: number) => {
        const next = reorderSectionsInLane(normalizeCvSectionOrder(getValues("sectionOrder")), visibleLane, sectionId, targetIndex);
        setValue("sectionOrder", next, { shouldDirty: true });
        track("cta_clicked", { location: "editor_document_reorder", label: sectionId });
    };
    useEffect(() => {
        currentEditorMode = !isSteps ? "classic" : documentMode ? "document" : "form";
    }, [isSteps, documentMode]);
    const changeEditorMode = (mode: "form" | "document") => {
        if (mode === editorMode) return;
        setEditorMode(mode);
        try { window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, mode); } catch { /* ignore */ }
        track("cta_clicked", { location: "editor_mode", label: mode });
    };

    // The CV-check grade of this CV (stepped editor): one request per change, shared by the top-bar
    // chip and the checklist (CV-check flow on every step, otherwise on Afronden and in "Op je CV").
    const cvGrade = useCvGrade({ data, templateId, locale: appLocale, enabled: isSteps });
    const checkPanel = (surface: "steps" | "finish" | "document") => (
        <CheckTodoPanel
            grade={cvGrade}
            checks={checkTodo}
            surface={surface}
            data={data}
            locale={appLocale}
            onApplyData={(next) => {
                // Only the parts that changed, so react-hook-form marks just those dirty.
                for (const key of Object.keys(next) as Array<keyof CVData>) {
                    if (JSON.stringify(next[key]) !== JSON.stringify(data[key])) setValue(key, next[key], { shouldDirty: true });
                }
                setIsSaved(false);
            }}
            onSetField={(field, value) => {
                setValue(`personal.${field}`, value, { shouldDirty: true });
                setIsSaved(false);
            }}
            onGoToStep={(step) => {
                // "Op je CV" has no steps: switch to the form first.
                if (documentMode) changeEditorMode("form");
                goToStep(step, "cv_check_todo");
            }}
            onSummaryChange={(summary) => { checkSummaryRef.current = summary; }}
        />
    );
    const openCheckPanel = () => {
        track("editor_grade_chip_clicked", { grade_bucket: cvGrade.status === "ok" ? String(Math.floor(cvGrade.grade)) : "none", document_mode: documentMode });
        if (documentMode) {
            document.getElementById("cv-check-todo-document")?.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        if (!checkTodo && activeStep !== "afronden") goToStep("afronden", "grade_chip");
        window.setTimeout(() => document.getElementById(checkTodo ? "cv-check-todo-steps" : "cv-check-todo-finish")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    };

    useEffect(() => {
        let storedWidth: number | null = null;
        try {
            const storedValue = window.sessionStorage.getItem(EDITOR_PANE_WIDTH_STORAGE_KEY);
            if (storedValue) storedWidth = Number(storedValue);
        } catch {
            storedWidth = null;
        }

        if (storedWidth !== null && Number.isFinite(storedWidth)) {
            setEditorPaneWidth(Math.min(MAX_EDITOR_PANE_WIDTH, Math.max(MIN_EDITOR_PANE_WIDTH, storedWidth)));
        }
        setPanePreferenceLoaded(true);
    }, []);

    useEffect(() => {
        if (!panePreferenceLoaded) return;

        try {
            window.sessionStorage.setItem(
                EDITOR_PANE_WIDTH_STORAGE_KEY,
                String(Math.round(editorPaneWidth))
            );
        } catch {
            // A blocked session storage should not affect editing.
        }
    }, [editorPaneWidth, panePreferenceLoaded]);

    useEffect(() => {
        const mediaQuery = window.matchMedia("(min-width: 1024px)");
        const updateDesktopSplitState = () => setIsDesktopSplit(mediaQuery.matches);

        updateDesktopSplitState();
        mediaQuery.addEventListener("change", updateDesktopSplitState);
        return () => mediaQuery.removeEventListener("change", updateDesktopSplitState);
    }, []);

    useEffect(() => {
        const pane = editorPaneRef.current;
        if (!pane) return;

        const updateToolbarDensity = () => {
            setIsCompactToolbar(pane.getBoundingClientRect().width < COMPACT_EDITOR_TOOLBAR_WIDTH_PX);
        };

        updateToolbarDensity();

        if (typeof ResizeObserver === "undefined") {
            window.addEventListener("resize", updateToolbarDensity);
            return () => window.removeEventListener("resize", updateToolbarDensity);
        }

        const observer = new ResizeObserver(updateToolbarDensity);
        observer.observe(pane);
        return () => observer.disconnect();
    }, [isDesktopSplit, isGuidedBuild]);

    useEffect(() => {
        if (!isResizingPanes) return;

        const handlePointerMove = (event: PointerEvent) => {
            const resizeState = paneResizeRef.current;
            if (!resizeState) return;

            const deltaPercentage = ((event.clientX - resizeState.startX) / resizeState.trackWidth) * 100;
            const nextWidth = Math.min(
                MAX_EDITOR_PANE_WIDTH,
                Math.max(MIN_EDITOR_PANE_WIDTH, resizeState.startWidth + deltaPercentage)
            );
            setEditorPaneWidth(nextWidth);
        };
        const stopResizing = () => {
            paneResizeRef.current = null;
            setIsResizingPanes(false);
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", stopResizing);
        window.addEventListener("pointercancel", stopResizing);

        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", stopResizing);
            window.removeEventListener("pointercancel", stopResizing);
        };
    }, [isResizingPanes]);

    useEffect(() => {
        if (!isResizingPanes) return;

        const previousCursor = document.body.style.cursor;
        const previousUserSelect = document.body.style.userSelect;
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";

        return () => {
            document.body.style.cursor = previousCursor;
            document.body.style.userSelect = previousUserSelect;
        };
    }, [isResizingPanes]);

    const handlePaneResizePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
        if (!isDesktopSplit || isGuidedBuild || !editorSplitRef.current) return;

        event.preventDefault();
        paneResizeRef.current = {
            startX: event.clientX,
            startWidth: editorPaneWidth,
            trackWidth: editorSplitRef.current.getBoundingClientRect().width,
        };
        setIsResizingPanes(true);
    }, [editorPaneWidth, isDesktopSplit, isGuidedBuild]);

    const handlePaneResizeKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
        let nextWidth: number | null = null;
        if (event.key === "ArrowLeft") nextWidth = editorPaneWidth - 5;
        if (event.key === "ArrowRight") nextWidth = editorPaneWidth + 5;
        if (event.key === "Home") nextWidth = MIN_EDITOR_PANE_WIDTH;
        if (event.key === "End") nextWidth = MAX_EDITOR_PANE_WIDTH;

        if (nextWidth === null) return;

        event.preventDefault();
        setEditorPaneWidth(Math.min(MAX_EDITOR_PANE_WIDTH, Math.max(MIN_EDITOR_PANE_WIDTH, nextWidth)));
    }, [editorPaneWidth]);

    const resetPaneWidth = useCallback(() => {
        setEditorPaneWidth(DEFAULT_EDITOR_PANE_WIDTH);
    }, []);

    useEffect(() => {
        if (!isPublicEditorFullscreen) return;

        const previousBodyOverflow = document.body.style.overflow;
        const previousDocumentOverflow = document.documentElement.style.overflow;
        const previousBodyOverflowAnchor = document.body.style.overflowAnchor;
        const previousDocumentOverflowAnchor = document.documentElement.style.overflowAnchor;
        document.body.style.overflow = "hidden";
        document.documentElement.style.overflow = "hidden";
        document.body.style.overflowAnchor = "none";
        document.documentElement.style.overflowAnchor = "none";

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                setIsPublicEditorFullscreen(false);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.style.overflow = previousBodyOverflow;
            document.documentElement.style.overflow = previousDocumentOverflow;
            document.body.style.overflowAnchor = previousBodyOverflowAnchor;
            document.documentElement.style.overflowAnchor = previousDocumentOverflowAnchor;
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [isPublicEditorFullscreen]);

    const handlePublicEditorFullscreenToggle = () => {
        if (!isPublicMode) return;

        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const expanded = !isPublicEditorFullscreen;
        if (expanded) {
            publicEditorScrollPositionRef.current = { x: window.scrollX, y: window.scrollY };
        } else {
            const scrollPosition = publicEditorScrollPositionRef.current;
            if (scrollPosition) {
                window.setTimeout(() => {
                    if (publicEditorScrollPositionRef.current !== scrollPosition) return;
                    window.scrollTo({ left: scrollPosition.x, top: scrollPosition.y, behavior: "auto" });
                    publicEditorScrollPositionRef.current = null;
                }, 50);
            }
        }
        setIsPublicEditorFullscreen(expanded);
        track("public_editor_fullscreen_toggled", {
            location: publicSource,
            uiLanguage,
            flow: publicFlow,
            expanded,
        });
    };

    const persistPublicDraft = useCallback((currentData: CVData, nextTemplateId = templateId, nextColorThemeId = colorThemeId): boolean => {
        if (!isPublicMode || !publicDraftId) return true;

        const result = savePublicDraft({
            version: 1,
            draftId: publicDraftId,
            data: currentData,
            templateId: nextTemplateId,
            colorThemeId: nextColorThemeId,
            uiLanguage,
            flow: publicFlow,
            source: publicSource,
            ...(publicStartSource ? { startSource: publicStartSource } : {}),
            updatedAt: new Date().toISOString(),
        });

        if (!result.ok && !publicStorageWarningRef.current) {
            publicStorageWarningRef.current = true;
            alert(isEnglish
                ? "Your browser could not temporarily save this CV. Remove the photo or sign in before continuing."
                : "Je browser kan dit CV niet tijdelijk opslaan. Verwijder eventueel je foto of meld je eerst aan om verder te gaan.");
        }

        return result.ok;
    }, [colorThemeId, isEnglish, isPublicMode, publicDraftId, publicFlow, publicSource, publicStartSource, templateId, uiLanguage]);
    // Price copy (price_copy_v2): consumer CVs that still need paying, including the anonymous draft
    // editor. Paid CVs and agency workspaces keep the plain label and are not enrolled.
    const showsDownloadPrice = !isMatchPackWorkspace && !downloadIncluded;
    const priceCopyExperiment = usePriceCopy(isEnglish ? "en" : "nl", "editor", showsDownloadPrice);
    const paidDownloadCtaLabel = showsDownloadPrice
        ? priceCopyExperiment.copy.downloadLabel
        : tr("PDF downloaden", "Download PDF");
    // Completion is guidance, not an export gate. A user may intentionally
    // download a partly completed CV and finish it later. Keep the empty-CV
    // guard so we never send someone to payment for a blank document.
    const hasExportableContent = !isCurrentCvEmpty;
    const downloadActionLabel = isMatchPackWorkspace
        ? tr("PDF exporteren", "Export PDF")
        : paidDownloadCtaLabel;
    const toolbarCtaLabel = hasExportableContent
        ? downloadActionLabel
        : tr("Voeg inhoud toe om te downloaden", "Add content to download");

    // AI profile photo offer next to the photo upload. Saves first: leaving within the 3-second
    // autosave window would otherwise drop the photo that was just uploaded.
    const [isOpeningPhotoTool, setIsOpeningPhotoTool] = useState(false);
    const openProfilePhotoTool = async () => {
        setIsOpeningPhotoTool(true);
        const hasPhoto = Boolean(watch("personal.photo"));
        track("profile_photo_offer_clicked", { location: "editor_photo_card", cvId: id, has_photo: hasPhoto, uiLanguage });
        if (!isReadOnlyWorkspace) {
            if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
            const saved = await saveEditorData(watch() as CVData, "manual_save").catch(() => ({ success: false }));
            if (!saved.success) {
                setIsOpeningPhotoTool(false);
                alert(tr("Je cv kon niet worden opgeslagen. Probeer het opnieuw.", "Your CV could not be saved. Please try again."));
                return;
            }
        }
        window.location.href = getProfilePhotoToolPath(isEnglish ? "en" : "nl", id, "editor_photo_card", isSteps ? "app" : "public");
    };

    const openUploader = useCallback((source: CvUploadSource) => {
        track("cv_upload_modal_opened", {
            cvId: id,
            source,
            uiLanguage,
            templateId,
            ...getEditorSearchContext(),
        });
        setUploaderSource(source);
        setShowUploader(true);
    }, [id, templateId, uiLanguage]);

    // The CV-check already read this CV for its result-screen preview: use that instead of parsing
    // the same file again (the anonymous import is rate limited and costs an AI call).
    const applyCheckedCvData = useCallback(async (): Promise<boolean> => {
        const handed = await takeCheckedCvDataForEditor();
        const parsed = handed ? cvSchema.safeParse(handed.data) : null;
        if (!handed || !parsed?.success) return false;
        await takeCheckedCvForEditor(); // the file is no longer needed: remove it from this browser
        const extension = handed.fileName.toLowerCase().split(".").pop();
        track("cv_upload_completed", { cvId: id, source: "cv_check", uiLanguage, fileType: extension === "doc" || extension === "docx" ? extension : "pdf", durationMs: 0 });
        handleCVParsedRef.current(parsed.data);
        if (handed.failedChecks.length) {
            setCheckTodo(handed.failedChecks);
            // The to-do list replaces the generic "check your CV" card that follows an upload.
            setShowPostUploadReview(false);
            try {
                window.sessionStorage.setItem(checkTodoKey, JSON.stringify(handed.failedChecks));
            } catch {
                // Storage full or blocked: the list still shows until the page is reloaded.
            }
        }
        return true;
    }, [checkTodoKey, id, uiLanguage]);

    useEffect(() => {
        if (isPublicMode && publicOpenUploader && !publicImportCheckedCv) {
            if (uploadIntentHandledRef.current) return;
            uploadIntentHandledRef.current = true;
            openUploader("route_intent");
            return;
        }
        if (isPublicMode) {
            // CV-check visitors without an account: load the checked file once. Without a handed-over
            // file (pasted text, expired, blocked storage) the editor simply opens as usual.
            if (!publicImportCheckedCv || uploadIntentHandledRef.current) return;
            uploadIntentHandledRef.current = true;
            void applyCheckedCvData().then(async (applied) => {
                if (applied) return;
                const checkedFile = await takeCheckedCvForEditor();
                if (!checkedFile) return;
                setUploaderInitialFile(checkedFile);
                openUploader("cv_check");
            });
            return;
        }
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        if (params.get('upload') === '1' && !uploadIntentHandledRef.current) {
            uploadIntentHandledRef.current = true;
            // Consume the one-shot route intent so a refresh does not open a
            // second uploader for the same draft. The draft itself remains in
            // the URL and is therefore safe across login handoff and reload.
            params.delete('upload');
            const nextQuery = params.toString();
            window.history.replaceState(
                window.history.state,
                '',
                `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`,
            );
            const startSourceParam = params.get('startSource');
            if (hasEditorFileHandoff(startSourceParam)) {
                // The file was already chosen (CV-check or the New CV dialog): import it straight away.
                const fromCheck = isCvCheckStartSource(startSourceParam);
                void (fromCheck ? applyCheckedCvData() : Promise.resolve(false)).then(async (applied) => {
                    if (applied) return;
                    const checkedFile = await takeCheckedCvForEditor();
                    setUploaderInitialFile(checkedFile);
                    openUploader(checkedFile ? (fromCheck ? "cv_check" : "dashboard") : "route_intent");
                });
            } else {
                openUploader("route_intent");
            }
        }
    }, [applyCheckedCvData, isPublicMode, openUploader, publicImportCheckedCv, publicOpenUploader]);

    useEffect(() => {
        if (isPublicMode) return;
        if (typeof window === 'undefined') return;
        if (pendingExampleApplyStartedRef.current) return;
        const rawPendingExample = window.sessionStorage.getItem(PENDING_EXAMPLE_CV_STORAGE_KEY);
        if (!rawPendingExample) return;

        let pendingExample: PendingExampleCV | null = null;
        try {
            pendingExample = parsePendingExampleCV(JSON.parse(rawPendingExample));
        } catch {
            window.sessionStorage.removeItem(PENDING_EXAMPLE_CV_STORAGE_KEY);
            return;
        }

        if (!pendingExample || pendingExample.templateId !== initialTemplateId) {
            window.sessionStorage.removeItem(PENDING_EXAMPLE_CV_STORAGE_KEY);
            return;
        }

        pendingExampleApplyStartedRef.current = true;

        const applyPendingExample = async () => {
            try {
                if (pendingExample.sampleCV) {
                    const normalizedData = ensureEditorData(pendingExample.sampleCV, uiLanguage);
                    reset(normalizedData);
                    setShowDesignWorkspace(true);
                    setVisibleOptionalSections(deriveVisibleOptionalSections(normalizedData));
                    setShowAdditionalPersonalDetails(hasAdditionalPersonalDetails(normalizedData));
                    setIsSaved(false);
                    const saved = await saveEditorData(normalizedData, "upload");
                    if (!saved.success) return;
                }

                if (pendingExample.colorThemeId && pendingExample.colorThemeId !== initialColorThemeId) {
                    setColorThemeId(pendingExample.colorThemeId);
                    await updateCVColorTheme(id, pendingExample.colorThemeId);
                }

                window.sessionStorage.removeItem(PENDING_EXAMPLE_CV_STORAGE_KEY);
                const roleExampleSource = parseEnglishRoleExampleStartSource(pendingExample.startSource);
                track('example_cv_applied_after_login', {
                    cvId: id,
                    templateId: pendingExample.templateId,
                    startSource: pendingExample.startSource,
                    hasSampleCV: Boolean(pendingExample.sampleCV),
                    ...(roleExampleSource
                        ? {
                            roleSlug: roleExampleSource.roleSlug,
                            entryMethod: roleExampleSource.entryMethod,
                        }
                        : {}),
                    pagePath: pendingExample.pagePath || window.location.pathname,
                    uiLanguage: pendingExample.uiLanguage || uiLanguage,
                });
            } catch {
                setIsSaved(false);
                pendingExampleApplyStartedRef.current = false;
            }
        };

        void applyPendingExample();
    }, [id, initialColorThemeId, initialTemplateId, isPublicMode, reset, uiLanguage, saveEditorData]);

    useEffect(() => {
        if (isPublicMode) return;
        if (typeof window === 'undefined' || matchImportHandledRef.current) return;
        // A pending checker result must never be applied to an unrelated CV.
        if (new URLSearchParams(window.location.search).get("startSource") !== "resume_screener_result") return;
        if (isMatchPackWorkspace || !isCvEmpty(watch())) return;
        const rawPendingMatch = window.sessionStorage.getItem(PENDING_CV_MATCH_STORAGE_KEY);
        if (!rawPendingMatch) return;

        let parsedPendingMatch: unknown;
        try {
            parsedPendingMatch = JSON.parse(rawPendingMatch);
        } catch {
            window.sessionStorage.removeItem(PENDING_CV_MATCH_STORAGE_KEY);
            return;
        }

        if (
            !isPendingCvMatch(parsedPendingMatch) ||
            !Number.isFinite(parsedPendingMatch.createdAt) ||
            parsedPendingMatch.createdAt > Date.now() ||
            parsedPendingMatch.cvText.length > 18_000 ||
            parsedPendingMatch.vacancyText.length > 18_000 ||
            !cvVacatureMatchResultSchema.safeParse(parsedPendingMatch.result).success ||
            Date.now() - parsedPendingMatch.createdAt > PENDING_CV_MATCH_TTL_MS
        ) {
            window.sessionStorage.removeItem(PENDING_CV_MATCH_STORAGE_KEY);
            return;
        }

        matchImportHandledRef.current = true;
        const importStartingData = JSON.stringify(watch());
        setMatchImportFeedback({ status: 'importing' });

        const applyPendingMatch = async () => {
            try {
                const response = await fetch('/api/tools/cv-vacature-match/import', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        cvText: parsedPendingMatch.cvText,
                        locale: parsedPendingMatch.locale,
                    }),
                });
                const body = await response.json().catch(() => ({}));
                if (!response.ok || !body.data) {
                    throw new Error(body.error || 'CV import failed');
                }

                if (JSON.stringify(watch()) !== importStartingData) {
                    throw new Error('CV changed during import');
                }

                const normalizedData = ensureEditorData(body.data as CVData, uiLanguage);
                const targetRoleSuggestion = normalizedData.personal.title
                    ? null
                    : suggestTargetRoleFromExperience(normalizedData);
                if (targetRoleSuggestion) {
                    normalizedData.personal.title = targetRoleSuggestion;
                }

                reset(normalizedData);
                setShowDesignWorkspace(true);
                setSuggestedTargetRole(targetRoleSuggestion);
                setAtsTargetRole(normalizedData.personal.title);
                setTargetVacancy(parsedPendingMatch.vacancyText);
                window.sessionStorage.setItem(
                    getTargetVacancySessionKey(id),
                    parsedPendingMatch.vacancyText,
                );
                setVisibleOptionalSections(deriveVisibleOptionalSections(normalizedData));
                setShowAdditionalPersonalDetails(hasAdditionalPersonalDetails(normalizedData));
                setIsSaved(false);

                const updateResult = await saveEditorData(normalizedData, "upload");
                if (!updateResult.success) {
                    throw new Error('CV save failed');
                }

                window.sessionStorage.removeItem(PENDING_CV_MATCH_STORAGE_KEY);
                setMatchImportFeedback({
                    status: 'success',
                    result: parsedPendingMatch.result,
                });
                track('resume_screener_editor_imported', {
                    cvId: id,
                    locale: parsedPendingMatch.locale,
                    input_type: parsedPendingMatch.inputMode,
                    score_band: parsedPendingMatch.result.scoreBand,
                    top_issue_category: parsedPendingMatch.result.topFixes[0]?.category || 'unknown',
                });
            } catch {
                setIsSaved(false);
                setMatchImportFeedback({
                    status: 'error',
                    message: uiLanguage === 'en'
                        ? 'Your assessment was preserved, but the CV could not be imported automatically. Return to the check and try again.'
                        : 'Je analyse is bewaard, maar het CV kon niet automatisch worden ingevuld. Ga terug naar de controle en probeer het opnieuw.',
                });
                track('resume_screener_failed', {
                    locale: parsedPendingMatch.locale,
                    input_type: parsedPendingMatch.inputMode,
                    reason: 'import_failed',
                });
            }
        };

        void applyPendingMatch();
    }, [id, isPublicMode, isMatchPackWorkspace, reset, uiLanguage, saveEditorData, watch]);

    useEffect(() => {
        const storedVacancy = window.sessionStorage.getItem(getTargetVacancySessionKey(id));
        if (storedVacancy) setTargetVacancy(storedVacancy);
    }, [id]);

    const pageCountRef = useRef(1);
    const handlePageCountChange = useCallback((count: number) => {
        pageCountRef.current = count;
        setPageCount(count);
    }, []);

    useEffect(() => {
        const computeScale = (
            el: HTMLDivElement | null,
            minScale: number,
            maxScale: number,
            setter: (value: number) => void
        ) => {
            if (!el) return;
            const styles = window.getComputedStyle(el);
            const horizontalPadding = Number.parseFloat(styles.paddingLeft)
                + Number.parseFloat(styles.paddingRight);
            const width = Math.max(
                0,
                el.clientWidth - horizontalPadding - DESKTOP_PREVIEW_GUTTER_PX
            );
            const fitScale = width / A4_WIDTH_PX;
            const clamped = Math.max(minScale, Math.min(maxScale, fitScale));
            if (Number.isFinite(clamped)) {
                setter(clamped);
            }
        };

        const recalc = () => {
            computeScale(
                desktopPreviewViewportRef.current,
                DESKTOP_PREVIEW_MIN_SCALE,
                documentMode ? 1 : DESKTOP_PREVIEW_MAX_SCALE,
                setDesktopPreviewScale
            );
        };

        recalc();

        const observer = new ResizeObserver(recalc);
        if (desktopPreviewViewportRef.current) observer.observe(desktopPreviewViewportRef.current);

        return () => observer.disconnect();
    }, [shouldRenderDesktopPreview, documentMode]);

    useEffect(() => {
        if (!isMobilePreviewOpen) return;

        const updateMobilePreviewScale = () => {
            const availableWidth = Math.max(0, window.innerWidth - 24);
            const nextScale = availableWidth / A4_WIDTH_PX;
            setMobilePreviewScale(Math.max(0.32, Math.min(0.9, nextScale)));
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                event.preventDefault();
                setIsMobilePreviewOpen(false);
                return;
            }
            if (event.key !== "Tab") return;
            const dialog = mobilePreviewDialogRef.current;
            if (!dialog) return;
            const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
                "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
            ));
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const nativeDialog = mobilePreviewDialogRef.current;
        if (nativeDialog && typeof nativeDialog.showModal === "function" && !nativeDialog.open) {
            nativeDialog.showModal();
        }
        const restoreFocusTarget = mobilePreviewPreviousFocusRef.current || mobilePreviewTriggerRef.current;
        const backgroundNodes = editorSplitRef.current
            ? Array.from(editorSplitRef.current.children).filter((node) => (
                !(node instanceof HTMLElement) || !node.hasAttribute("data-mobile-preview-dialog")
            ))
            : [];
        backgroundNodes.forEach((node) => {
            if (node instanceof HTMLElement) node.setAttribute("inert", "");
        });
        updateMobilePreviewScale();
        requestAnimationFrame(() => {
            const dialog = mobilePreviewDialogRef.current;
            const firstFocusable = dialog?.querySelector<HTMLElement>(
                "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
            );
            firstFocusable?.focus();
        });
        window.addEventListener("resize", updateMobilePreviewScale);
        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.body.style.overflow = previousOverflow;
            backgroundNodes.forEach((node) => {
                if (node instanceof HTMLElement) node.removeAttribute("inert");
            });
            window.removeEventListener("resize", updateMobilePreviewScale);
            document.removeEventListener("keydown", handleKeyDown);
            if (nativeDialog?.open && typeof nativeDialog.close === "function") nativeDialog.close();
            if (restoreFocusTarget && document.contains(restoreFocusTarget)) restoreFocusTarget.focus();
            mobilePreviewPreviousFocusRef.current = null;
        };
    }, [isMobilePreviewOpen]);

    useEffect(() => {
        if (hasEditorStartedTracked(id)) return;

        let fromPath: string | undefined;
        if (typeof document !== 'undefined' && document.referrer) {
            try {
                const referrerUrl = new URL(document.referrer);
                if (referrerUrl.origin === window.location.origin) {
                    fromPath = referrerUrl.pathname;
                }
            } catch {
                // Ignore malformed referrers.
            }
        }

        const editorSearchContext = getEditorSearchContext();
        const roleExampleSource = parseEnglishRoleExampleStartSource(editorSearchContext.startSource);
        track('editor_started', {
            cvId: id,
            fromPath,
            templateId,
            uiLanguage,
            ...editorSearchContext,
            ...(roleExampleSource
                ? {
                    roleSlug: roleExampleSource.roleSlug,
                    entryMethod: roleExampleSource.entryMethod,
                }
                : {}),
        });
        markEditorStartedTracked(id);
    }, [id, templateId, uiLanguage]);

    // editor_started fires when the editor loads, so it also counts people who only looked. This
    // marks the first time someone types or chooses something in the CV itself: trusted events on
    // a CV form field (name starts with a CV section) or an in-place field. Programmatic fills
    // (example CV, import, upload) are not trusted events. Only the section name is sent.
    useEffect(() => {
        if (hasEditorFirstEditTracked(id)) return;
        const openedAt = Date.now();
        const cvSections = new Set(Object.keys(cvSchema.shape));
        const onEdit = (event: Event) => {
            if (!event.isTrusted || !(event.target instanceof HTMLElement)) return;
            const target = event.target;
            const fieldName = target.getAttribute("name") ?? "";
            const formSection = fieldName.split(".")[0];
            const section = cvSections.has(formSection)
                ? formSection
                : target.closest("[data-cv-inline]") ? "document" : null;
            if (!section) return;
            document.removeEventListener("input", onEdit, true);
            document.removeEventListener("change", onEdit, true);
            if (hasEditorFirstEditTracked(id)) return;
            markEditorFirstEditTracked(id);
            track("editor_first_edit", {
                cvId: id,
                section,
                secondsToFirstEdit: Math.round((Date.now() - openedAt) / 1000),
                templateId,
                uiLanguage,
                ...getEditorSearchContext(),
            });
        };
        document.addEventListener("input", onEdit, true);
        document.addEventListener("change", onEdit, true);
        return () => {
            document.removeEventListener("input", onEdit, true);
            document.removeEventListener("change", onEdit, true);
        };
    }, [id, templateId, uiLanguage]);

    useEffect(() => {
        if (!isGuidedBuild || quickBuildViewedRef.current) return;
        quickBuildViewedRef.current = true;
        track('quick_build_viewed', {
            cvId: id,
            uiLanguage,
            completionScore,
            ...getEditorSearchContext(),
        });
    }, [completionScore, id, isGuidedBuild, uiLanguage]);

    const handleQuickBuildInput = useCallback(() => {
        if (!isGuidedBuild || quickBuildStartedRef.current) return;
        quickBuildStartedRef.current = true;
        track('quick_build_started', { cvId: id, completionScore });
    }, [completionScore, id, isGuidedBuild]);

    useEffect(() => {
        if (!isReadyToDownload || showDesignWorkspace) return;
        setShowDesignWorkspace(true);
        track('quick_build_completed', { cvId: id, completionScore });
    }, [completionScore, id, isReadyToDownload, showDesignWorkspace]);

    useEffect(() => {
        const milestones: Array<25 | 50 | 75 | 100> = [25, 50, 75, 100];
        if (!progressTrackingInitializedRef.current) {
            for (const milestone of milestones) {
                if (completionScore >= milestone) progressMilestonesTrackedRef.current.add(milestone);
            }
            for (const step of completionState.steps) {
                if (step.complete) completedSectionsTrackedRef.current.add(step.id);
            }
            progressTrackingInitializedRef.current = true;
        } else {
            for (const milestone of milestones) {
                if (completionScore >= milestone && !progressMilestonesTrackedRef.current.has(milestone)) {
                    track('cv_progress_milestone', { cvId: id, milestone, completionScore });
                    progressMilestonesTrackedRef.current.add(milestone);
                }
            }

            for (const step of completionState.steps) {
                if (step.complete && !completedSectionsTrackedRef.current.has(step.id)) {
                    track('cv_section_completed', { cvId: id, section: step.id, completionScore });
                    completedSectionsTrackedRef.current.add(step.id);
                }
            }
        }

        if (completionState.isReady && !readyToDownloadTrackedRef.current) {
            const trackedKey = `${READY_TO_DOWNLOAD_TRACKED_PREFIX}${id}`;
            if (!window.sessionStorage.getItem(trackedKey)) {
                track('ready_to_download_viewed', {
                    cvId: id,
                    completionScore,
                    uiLanguage,
                    ...getEditorSearchContext(),
                });
                window.sessionStorage.setItem(trackedKey, '1');
            }
            readyToDownloadTrackedRef.current = true;
        }
    }, [completionScore, completionState.isReady, completionState.steps, id, uiLanguage]);

    const handlePhotoChange = useCallback((base64: string) => {
        setValue('personal.photo', base64, { shouldDirty: true });
        setIsSaved(false);
    }, [setValue]);

    const maybeTrackCompletion = useCallback((cvData: CVData) => {
        if (hasCompletionTracked(id)) return;
        const state = getCompletionState(cvData, uiLanguage);
        if (!state.isComplete) return;
        track('complete_cv', { cvId: id, completionScore: state.score });
        markCompletionTracked(id);
    }, [id, uiLanguage]);

    const toggleOptionalSection = (sectionId: OptionalSectionId) => {
        setVisibleOptionalSections((prev) => ({
            ...prev,
            [sectionId]: !prev[sectionId],
        }));
    };

    const moveReorderableSection = (sectionId: CvBodySectionId, direction: -1 | 1) => {
        const nextOrder = moveSectionWithinLane(data, templateId, sectionId, direction, visibleOptionalSections);
        if (nextOrder.join("|") === normalizeCvSectionOrder(data.sectionOrder).join("|")) return;
        setValue("sectionOrder", nextOrder, { shouldDirty: true });
        track("cta_clicked", {
            location: "editor_section_reorder",
            label: `${sectionId}_${direction < 0 ? "up" : "down"}`,
        });
    };

    const onSubmit = async (formData: CVData) => {
        if (!isPublicMode && isReadOnlyWorkspace) return;
        setIsSaved(false);
        if (isPublicMode) {
            const saved = persistPublicDraft(formData);
            setIsSaved(saved);
            if (saved) {
                maybeTrackCompletion(formData);
            }
            return;
        }
        const res = await saveEditorData(formData, "manual_save");
        if (res.success) {
            maybeTrackCompletion(formData);
        } else {
            alert(tr("Er ging iets mis bij het opslaan.", "Something went wrong while saving."));
        }
    };

    // Dirty detection logic + auto-save
    const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (!isPublicMode && isReadOnlyWorkspace) return;
        const subscription = watch(() => {
            setIsSaved(false);

            // Debounced auto-save: save 3 seconds after last change
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
            }
            autoSaveTimerRef.current = setTimeout(async () => {
                try {
                    const currentData = watch() as CVData;
                    const saved = isPublicMode
                        ? persistPublicDraft(currentData)
                        : (await saveEditorData(currentData, "auto_save")).success;
                    if (saved) {
                        if (isPublicMode) setIsSaved(JSON.stringify(watch()) === JSON.stringify(currentData));
                        maybeTrackCompletion(currentData);
                    }
                } catch {
                    setSaveProblem(true);
                    setIsSaved(false);
                }
            }, 3000);
        });
        // A browser draft is saved synchronously, so a change still waiting for the debounce is
        // written straight away when the tab is hidden or closed.
        const flushPublicDraft = () => {
            if (!isPublicMode || !autoSaveTimerRef.current) return;
            clearTimeout(autoSaveTimerRef.current);
            autoSaveTimerRef.current = null;
            persistPublicDraft(watch() as CVData);
        };
        const flushWhenHidden = () => {
            if (document.visibilityState === "hidden") flushPublicDraft();
        };
        window.addEventListener("pagehide", flushPublicDraft);
        document.addEventListener("visibilitychange", flushWhenHidden);
        return () => {
            subscription.unsubscribe();
            window.removeEventListener("pagehide", flushPublicDraft);
            document.removeEventListener("visibilitychange", flushWhenHidden);
            if (autoSaveTimerRef.current) {
                clearTimeout(autoSaveTimerRef.current);
            }
        };
    }, [isPublicMode, isReadOnlyWorkspace, maybeTrackCompletion, persistPublicDraft, watch, id, uiLanguage, saveEditorData]);

    // "Hoe wil je beginnen?" for a new, empty CV: upload, an example for your job, or the empty form
    // (lib/start-choice.ts). A 50/50 test against today's form; decided once when the editor opens.
    const startChoiceKey = (isPublicMode ? publicDraftId : id) || "";
    // Without an account an untouched draft gets a new id on reload, so the choice is kept per editor.
    const startChoiceDoneKey = isPublicMode ? `public:${publicSource || "editor"}` : startChoiceKey;
    const [startChoiceVariant, setStartChoiceVariant] = useState<StartChoiceVariant | undefined>(undefined);
    const [startChoiceClosed, setStartChoiceClosed] = useState(false);
    // Read before the route-intent effect strips ?upload=1 from the address.
    const startedWithUploadIntentRef = useRef(typeof window !== "undefined" && new URLSearchParams(window.location.search).get("upload") === "1");
    useEffect(() => {
        const eligible = isSteps && !isMatchPackWorkspace && !isReadOnlyWorkspace
            && (!isPublicMode || publicFlow === "consumer")
            && isCurrentCvEmpty && initialStep === "persoonlijk"
            && !publicImportCheckedCv && !publicHandoffToken && !publicOpenUploader
            && !startedWithUploadIntentRef.current && Boolean(startChoiceKey);
        if (!eligible) return;
        // Deferred like usePriceCopy: the assignment and the checks below read browser storage.
        const timeoutId = window.setTimeout(() => {
            try {
                // An example chosen before login is applied by its own effect.
                if (window.sessionStorage.getItem(PENDING_EXAMPLE_CV_STORAGE_KEY)) return;
            } catch {
                // no storage: carry on
            }
            if (isStartChoiceDone(startChoiceDoneKey)) return;
            const assigned = getOrAssignStartChoiceVariant();
            setStartChoiceVariant(assigned.variant);
            track("start_choice_exposed", {
                experiment: START_CHOICE_EXPERIMENT,
                variant: assigned.variant,
                cvId: startChoiceKey,
                mode: isPublicMode ? "public" : "account",
                uiLanguage,
                newAssignment: assigned.isNew,
            });
        }, 0);
        return () => window.clearTimeout(timeoutId);
        // Decided once, when the editor opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const showStartChoice = startChoiceVariant === "choice" && !startChoiceClosed && isCurrentCvEmpty && activeStep === "persoonlijk" && !showUploader;
    const trackStartChoice = (option: StartChoiceOption, extra: { exampleKey?: string; queryLength?: number } = {}) => {
        track("start_choice_selected", {
            experiment: START_CHOICE_EXPERIMENT,
            option,
            cvId: startChoiceKey,
            mode: isPublicMode ? "public" : "account",
            uiLanguage,
            ...extra,
        });
    };
    const closeStartChoice = () => {
        markStartChoiceDone(startChoiceDoneKey);
        setStartChoiceClosed(true);
    };
    const handleStartChoiceUpload = () => {
        // Not closed: if the visitor cancels the upload, the choice is still there.
        trackStartChoice("upload");
        openUploader("start_choice");
    };
    const handleStartChoiceBlank = () => {
        trackStartChoice("blank");
        closeStartChoice();
    };
    const handleStartChoiceExample = async (example: StartExampleSummary, query: string): Promise<boolean> => {
        try {
            const response = await fetch(`/api/start-examples?key=${encodeURIComponent(example.key)}`);
            if (!response.ok) return false;
            const body = (await response.json()) as { sampleCV?: unknown };
            const parsed = cvSchema.safeParse(body.sampleCV);
            if (!parsed.success) return false;
            // The job content of the example, without its fictional person: step 1 asks for theirs.
            const normalizedData = ensureEditorData(withoutExamplePerson(parsed.data as CVData), uiLanguage);
            reset(normalizedData);
            setVisibleOptionalSections(deriveVisibleOptionalSections(normalizedData));
            setShowAdditionalPersonalDetails(hasAdditionalPersonalDetails(normalizedData));
            setIsSaved(false);
            if (isPublicMode) {
                setIsSaved(persistPublicDraft(normalizedData));
            } else {
                await saveEditorData(normalizedData, "upload");
            }
            trackStartChoice("example", { exampleKey: example.key, queryLength: query.length });
            closeStartChoice();
            return true;
        } catch {
            return false;
        }
    };

    const [resumeNoticeOpen, setResumeNoticeOpen] = useState(Boolean(resumedNewCvHref));
    useEffect(() => {
        if (resumedNewCvHref) track("cta_viewed", { location: "editor_resume_notice", variant: "shown", locale: appLocale });
        // Once per opening.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Warn user before closing tab with unsaved changes
    useEffect(() => {
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            if (!isSaved) {
                e.preventDefault();
            }
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isSaved]);

    const handleTemplateChange = async (newTemplateId: string, defaultThemeId: string) => {
        if (!canChangeWorkspaceDesign) return;
        const previousTemplateId = templateId;
        const previousThemeId = colorThemeId;
        const requestId = ++designSaveRequestRef.current;
        setDesignSaveError(null);
        track('template_selected', {
            cvId: id,
            templateId: newTemplateId,
            previousId: templateId,
            source: templateSelectorSource,
            completionScore,
            isReady: isReadyToDownload,
        });
        setTemplateId(newTemplateId);
        setColorThemeId(defaultThemeId);
        if (isPublicMode) {
            setIsSaved(persistPublicDraft(watch() as CVData, newTemplateId, defaultThemeId));
            return;
        }
        setIsDesignSaving(true);
        try {
            const templateResult = await updateCVTemplate(id, newTemplateId);
            const themeResult = templateResult.success
                ? await updateCVColorTheme(id, defaultThemeId)
                : templateResult;
            if (!themeResult.success) {
                if (requestId === designSaveRequestRef.current) {
                    setTemplateId(previousTemplateId);
                    setColorThemeId(previousThemeId);
                    setDesignSaveError(tr("Ontwerp opslaan is niet gelukt. Je vorige ontwerp blijft behouden.", "The design could not be saved. Your previous design is still active."));
                }
            }
        } catch {
            if (requestId === designSaveRequestRef.current) {
                setTemplateId(previousTemplateId);
                setColorThemeId(previousThemeId);
                setDesignSaveError(tr("Ontwerp opslaan is niet gelukt. Probeer opnieuw.", "The design could not be saved. Please try again."));
            }
        } finally {
            if (requestId === designSaveRequestRef.current) setIsDesignSaving(false);
        }
    };

    const openTemplateSelector = (source: TemplateSelectorSource) => {
        track('template_selector_opened', {
            cvId: id,
            source,
            completionScore,
            isReady: isReadyToDownload,
            templateId,
            uiLanguage,
            ...getEditorSearchContext(),
        });
        setTemplateSelectorSource(source);
        setIsTemplateSelectorOpen(true);
    };

    const closeTemplateSelector = (reason: "dismissed" | "selected") => {
        track('template_selector_closed', {
            cvId: id,
            source: templateSelectorSource,
            reason,
            completionScore,
            isReady: isReadyToDownload,
            templateId,
        });
        setIsTemplateSelectorOpen(false);
    };

    const handleColorThemeChange = async (newThemeId: string) => {
        if (!canChangeWorkspaceDesign) return;
        const previousThemeId = colorThemeId;
        const requestId = ++designSaveRequestRef.current;
        setDesignSaveError(null);
        track('color_theme_changed', { themeId: newThemeId, templateId });
        setColorThemeId(newThemeId);
        if (isPublicMode) {
            setIsSaved(persistPublicDraft(watch() as CVData, templateId, newThemeId));
            return;
        }
        setIsDesignSaving(true);
        try {
            const result = await updateCVColorTheme(id, newThemeId);
            if (!result.success && requestId === designSaveRequestRef.current) {
                setColorThemeId(previousThemeId);
                setDesignSaveError(tr("Kleur opslaan is niet gelukt. Je vorige kleur blijft behouden.", "The colour could not be saved. Your previous colour is still active."));
            }
        } catch {
            if (requestId === designSaveRequestRef.current) {
                setColorThemeId(previousThemeId);
                setDesignSaveError(tr("Kleur opslaan is niet gelukt. Probeer opnieuw.", "The colour could not be saved. Please try again."));
            }
        } finally {
            if (requestId === designSaveRequestRef.current) setIsDesignSaving(false);
        }
    };

    const handleCVParsed = (data: CVData) => {
        const normalizedData = ensureEditorData(data, uiLanguage);
        const targetRoleSuggestion = suggestTargetRoleFromExperience(normalizedData);
        if (targetRoleSuggestion) {
            normalizedData.personal.title = targetRoleSuggestion;
        }
        // Reset the form with the parsed CV data
        reset(normalizedData);
        setShowDesignWorkspace(true);
        setSuggestedTargetRole(targetRoleSuggestion || null);
        setAtsTargetRole(normalizedData.personal.title);
        setVisibleOptionalSections(deriveVisibleOptionalSections(normalizedData));
        setShowAdditionalPersonalDetails(hasAdditionalPersonalDetails(normalizedData));
        setShowUploader(false);
        setIsSaved(false);
        setShowPostUploadReview(getCompletionState(normalizedData, uiLanguage).isReady);
        persistPublicDraft(normalizedData);
        track('cv_uploaded', {
            cvId: id,
            fileType: 'parsed',
            templateId,
            ...getEditorSearchContext(),
            entryMethod: 'upload',
        });
    };

    useEffect(() => {
        handleCVParsedRef.current = handleCVParsed;
    });

    useEffect(() => {
        if (!isPublicMode || !publicHandoffToken || handoffExchangedRef.current) return;
        handoffExchangedRef.current = true;
        // The token is single-use and secret: take it out of the address bar once the server has
        // answered. When the answer is "busy" (429) the handoff is still valid, so the link stays
        // in the address bar and can be reloaded later.
        const removeTokenFromUrl = () => {
            const cleaned = new URL(window.location.href);
            cleaned.searchParams.delete('handoff');
            window.history.replaceState(window.history.state, '', `${cleaned.pathname}${cleaned.search}${cleaned.hash}`);
        };
        void (async () => {
            try {
                const response = await fetch('/api/public/cv/handoff', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token: publicHandoffToken }),
                });
                if (response.status === 429) {
                    setHandoffState('busy');
                    return;
                }
                removeTokenFromUrl();
                const result = await response.json().catch(() => ({}));
                if (!response.ok || !result.data) {
                    setHandoffState('failed');
                    return;
                }
                handleCVParsed(result.data as CVData);
                if (typeof result.vacancyText === 'string') setTargetVacancy(result.vacancyText);
                setHandoffState('idle');
            } catch {
                removeTokenFromUrl();
                setHandoffState('failed');
            }
        })();
        // handleCVParsed is recreated on every render; the exchange must run once per token.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isPublicMode, publicHandoffToken]);

    const revealDesignWorkspace = () => {
        setShowDesignWorkspace(true);
        track('quick_build_design_revealed', { cvId: id, completionScore });
    };

    const startCheckout = async (
        source: DownloadSource,
        plan: CheckoutPlan = "cv-download",
        includeProfilePhoto = false,
    ) => {
        const baseAmountCents = plan === "job-pass" ? jobPassPrice.amountCents : cvDownloadPrice.amountCents;
        const addons = includeProfilePhoto ? (["profile-photo"] as const) : ([] as const);
        const checkoutEventContext = {
            cvId: id,
            product: plan,
            amountCents: baseAmountCents + (includeProfilePhoto ? profilePhotoBumpPrice.amountCents : 0),
            source,
            variant: CHECKOUT_FLOW_VARIANT,
            experimentVariant: CHECKOUT_FLOW_VARIANT,
            priceCopyVariant: priceCopyExperiment.variant,
            templateId,
            uiLanguage,
            ...getEditorSearchContext(),
        };
        track('checkout_start', checkoutEventContext);
        try {
            const checkoutResult = await getCheckoutURL(id, undefined, [...addons], plan);
            if (!checkoutResult.ok && checkoutResult.code === "PASS_ALREADY_ACTIVE") {
                // A pass bought in another tab already covers this CV: reload so the download is free.
                track('checkout_failed', { ...checkoutEventContext, reason: checkoutResult.code });
                window.location.reload();
                return;
            }
            if (!checkoutResult.ok) {
                track('checkout_failed', {
                    ...checkoutEventContext,
                    reason: checkoutResult.reason || checkoutResult.code,
                });
                alert(checkoutResult.supportNotified ? supportNotifiedMessage : tr(
                    "Betalen kon niet worden gestart. Probeer opnieuw of neem contact op met contact@werkcv.nl.",
                    "Checkout could not be opened. Try again or contact contact@werkcv.nl."
                ));
                return;
            }
            track('checkout_started', checkoutEventContext);
            markCheckoutPending(id);
            window.location.href = checkoutResult.url;
        } catch (error) {
            track('checkout_failed', {
                ...checkoutEventContext,
                reason: getCheckoutFailureReason(error),
            });
            alert(tr("Betalen kon niet worden gestart. Probeer opnieuw of neem contact op met contact@werkcv.nl.", "Checkout could not be opened. Try again or contact contact@werkcv.nl."));
        }
    };

    const scrollToCompletionStep = (step: CompletionStep) => {
        if (typeof document === "undefined") return;
        document.getElementById(step.anchorId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    };

    const handleOpenCoverLetter = () => {
        if (typeof window !== "undefined") {
            window.sessionStorage.setItem(getTargetVacancySessionKey(id), targetVacancy);
        }
        track('cta_clicked', { location: 'editor_final_review', label: 'open_cover_letter' });
    };


    const handleDownload = async (source: DownloadSource = "toolbar") => {
        setIsDownloading(true);
        if (isPublicMode) {
            track('public_editor_download_intent', {
                location: publicSource,
                uiLanguage,
                flow: publicFlow,
                completionScore,
                templateId,
            });
        } else {
            track('pdf_download_started', {
                cvId: id,
                source,
                completionScore,
                templateId,
                pageCount,
                uiLanguage,
                ...getEditorSearchContext(),
            });
        }
        try {
            if (isPublicMode) {
                const formData = ensureEditorData(watch() as CVData, uiLanguage);
                if (!persistPublicDraft(formData)) return;
                if (publicDraftId && onPublicDownloadRequest) {
                    await onPublicDownloadRequest({
                        checkSummary: checkSummaryRef.current,
                        data: formData,
                        templateId,
                        colorThemeId,
                        draftId: publicDraftId,
                        flow: publicFlow,
                        source: publicSource,
                    });
                }
                return;
            }

            // Editable documents are saved first. Approved MatchPack snapshots are
            // immutable but remain exportable through the Agency entitlement gate.
            const formData = watch();
            if (!isReadOnlyWorkspace) {
                const res = await saveEditorData(formData, "download");
                if (!res.success) {
                    alert(tr("Er ging iets mis bij het opslaan.", "Something went wrong while saving."));
                    return;
                }
                maybeTrackCompletion(formData);
            }

            // Fetch PDF as blob so we can track completion and handle errors
            const response = await fetch(`/api/pdf?cvId=${id}`);
            if (!response.ok) {
                const errorData = await response.json().catch(() => null);
                if (errorData?.code === 'PAYMENT_REQUIRED') {
                    track('checkout_paywall_reached', {
                        cvId: id,
                        variant: CHECKOUT_FLOW_VARIANT,
                        experimentVariant: CHECKOUT_FLOW_VARIANT,
                        priceCopyVariant: priceCopyExperiment.variant,
                        source,
                        completionScore,
                        pageCount,
                        templateId,
                        uiLanguage,
                        ...getEditorSearchContext(),
                    });
                    if (source === "checkout_exit_question" && !jobPassOffered && !profilePhotoBumpOffered) {
                        await startCheckout(source);
                    } else {
                        setUnlockModalSource(source);
                        if (jobPassOffered) {
                            track('checkout_plan_viewed', { cvId: id, source, uiLanguage });
                        }
                        track('checkout_modal_viewed', {
                            cvId: id,
                            source: 'pdf_download',
                            variant: CHECKOUT_FLOW_VARIANT,
                            experimentVariant: CHECKOUT_FLOW_VARIANT,
                            priceCopyVariant: priceCopyExperiment.variant,
                            templateId,
                            uiLanguage,
                            ...getEditorSearchContext(),
                        });
                    }
                } else if (errorData?.code === 'PDF_ERROR') {
                    alert(errorData?.supportNotified
                        ? supportNotifiedMessage
                        : tr("Er ging iets mis bij het genereren van de PDF. Probeer het opnieuw.", "Something went wrong while generating the PDF. Please try again."));
                } else {
                    alert(tr("Er ging iets mis bij het downloaden.", "Something went wrong while downloading."));
                }
                return;
            }

            await downloadPdfResponse(response);
            track('pdf_download_completed', {
                cvId: id,
                source,
                uiLanguage,
                ...getEditorSearchContext(),
            });
        } catch {
            track('pdf_download_failed', { cvId: id, source, uiLanguage });
            alert(tr("Downloaden is niet gelukt. Probeer opnieuw; je gekochte CV blijft beschikbaar.", "Download failed. Please try again; your purchased CV remains available."));
        } finally {
            setIsDownloading(false);
        }
    };

    const handleDownloadDocx = async (source: DownloadSource = "post_completion_tools") => {
        if (isPublicMode) {
            await handleDownload(source);
            return;
        }
        setIsDownloadingDocx(true);
        try {
            const formData = watch();
            if (!isReadOnlyWorkspace) {
                const res = await saveEditorData(formData, "download");
                if (!res.success) {
                    alert(tr("Er ging iets mis bij het opslaan.", "Something went wrong while saving."));
                    return;
                }
                maybeTrackCompletion(formData);
            }

            const response = await fetch(`/api/cv/docx?cvId=${encodeURIComponent(id)}`);
            if (!response.ok) {
                const errorData = await response.json().catch(() => null);
                if (errorData?.code === "PAYMENT_REQUIRED") {
                    setUnlockModalSource(source);
                    if (jobPassOffered) {
                        track('checkout_plan_viewed', { cvId: id, source, uiLanguage });
                    }
                    track('checkout_modal_viewed', {
                        cvId: id,
                        source: 'pdf_download',
                        variant: CHECKOUT_FLOW_VARIANT,
                        experimentVariant: CHECKOUT_FLOW_VARIANT,
                        priceCopyVariant: priceCopyExperiment.variant,
                        templateId,
                        uiLanguage,
                        ...getEditorSearchContext(),
                    });
                    return;
                }
                alert(tr("Er ging iets mis bij het maken van het Word-bestand.", "Something went wrong while creating the Word file."));
                return;
            }
            await downloadDocxResponse(response);
        } catch {
            alert(tr("Word-downloaden is niet gelukt. Probeer het opnieuw.", "Word download failed. Please try again."));
        } finally {
            setIsDownloadingDocx(false);
        }
    };

    const desktopEditorPaneStyle = isDesktopSplit && showLivePreview
        ? { flex: `0 0 ${editorPaneWidth}%`, minWidth: 0 }
        : undefined;
    const desktopPreviewPaneStyle = isDesktopSplit && showLivePreview
        ? { flex: `0 0 ${100 - editorPaneWidth}%`, minWidth: 0 }
        : undefined;

    const handleStepsDownload = () => {
        if (!hasExportableContent) {
            goToStep("persoonlijk", "download_without_content");
            return;
        }
        void handleDownload("toolbar");
    };

    const inlineEditApi = useMemo<InlineEditApi>(() => {
        const labels: Record<InlineField, [string, string]> = {
            name: ["Naam", "Name"], title: ["Functietitel", "Job title"], summary: ["Schrijf hier je profiel", "Write your profile here"],
            email: ["E-mail", "Email"], phone: ["Telefoon", "Phone"], city: ["Plaats", "City"],
            linkedIn: ["LinkedIn", "LinkedIn"], github: ["GitHub", "GitHub"], website: ["Website", "Website"],
            role: ["Functie", "Job title"], company: ["Bedrijf", "Company"], location: ["Plaats", "Location"],
            start: ["Start", "Start"], end: ["Eind", "End"], description: ["Omschrijving", "Description"], bullet: ["Punt", "Bullet"],
            degree: ["Opleiding", "Degree"], school: ["School", "School"], skill: ["Vaardigheid", "Skill"], language: ["Taal", "Language"],
            heading: ["Kop", "Heading"],
            addExperience: ["Werkervaring toevoegen", "Add work experience"], addEducation: ["Opleiding toevoegen", "Add education"],
            addInternship: ["Stage toevoegen", "Add internship"], addBullet: ["Punt toevoegen", "Add bullet"],
        };
        const update = (path: string, value: unknown) => setValue(path as never, value as never, { shouldDirty: true });
        return {
            onChange: (path, value) => {
                update(path, value);
                if (!inlineFirstEditTracked.current) {
                    inlineFirstEditTracked.current = true;
                    track("cta_clicked", { location: "editor_inline_edit", label: "first_edit" });
                }
            },
            insertListItem: (listPath, afterIndex) => {
                const list = [...((getValues(listPath as never) as unknown as string[] | undefined) ?? [])];
                list.splice(afterIndex + 1, 0, "");
                inlineFocusRequest.current = `${listPath}.${afterIndex + 1}`;
                update(listPath, list);
            },
            removeListItem: (listPath, index) => {
                const list = [...((getValues(listPath as never) as unknown as string[] | undefined) ?? [])];
                list.splice(index, 1);
                if (index > 0) inlineFocusRequest.current = `${listPath}.${index - 1}`;
                update(listPath, list);
            },
            appendListItem: (listPath, item, focusPath) => {
                const list = [...((getValues(listPath as never) as unknown as unknown[] | undefined) ?? [])];
                list.push(item);
                inlineFocusRequest.current = focusPath;
                update(listPath, list);
                track("cta_clicked", { location: "editor_document_add", label: listPath.split(".").pop() ?? listPath });
            },
            takeFocusRequest: (path) => {
                if (inlineFocusRequest.current !== path) return false;
                inlineFocusRequest.current = null;
                return true;
            },
            label: (field) => labels[field][uiLanguage === "en" ? 1 : 0],
        };
    }, [getValues, setValue, uiLanguage]);

    const handlePreviewClick = (event: ReactMouseEvent<HTMLElement>) => {
        const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-edit],[data-cv-section]");
        if (!target) return;
        const step = stepForPreviewTarget({ edit: target.dataset.cvEdit, section: target.dataset.cvSection });
        if (step) {
            goToStep(step, "preview_click");
            const entry = (event.target as HTMLElement).closest<HTMLElement>("[data-cv-entry]");
            setPreviewEntry(entryForPreviewTarget(entry?.dataset.cvEntry));
        }
    };

    const extraSectionPicker = (
        <section aria-labelledby="extra-picker-title" className="rounded-2xl border border-[var(--wk-border)] bg-[var(--wk-surface)] p-5 sm:p-6">
            <h2 id="extra-picker-title" className={STEPS_CARD_HEADING}>{tr("Wat wil je toevoegen?", "What would you like to add?")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-[var(--wk-ink-muted)]">
                {tr("Kies de onderdelen die iets over jou zeggen. Ze verschijnen hieronder om in te vullen.", "Pick the sections that say something about you. They appear below for you to fill in.")}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
                {optionalSectionOptions.map((option) => {
                    const isActive = visibleOptionalSections[option.id];
                    return (
                        <button
                            key={option.id}
                            type="button"
                            aria-pressed={isActive}
                            onClick={() => toggleOptionalSection(option.id)}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--wk-focus)] ${isActive
                                ? "border-[var(--wk-primary)] bg-[var(--wk-primary)] text-[var(--wk-primary-contrast)] hover:bg-[var(--wk-primary-hover)]"
                                : "border-[var(--wk-border-strong)] bg-white text-[var(--wk-ink)] hover:border-[var(--wk-primary)] hover:bg-[var(--wk-surface-subtle)]"}`}
                        >
                            <Icon name={isActive ? "check" : "plus"} size={16} aria-hidden="true" />
                            {option.label}
                        </button>
                    );
                })}
            </div>
        </section>
    );
    const previewHighlightSelectors = isSteps && !documentMode ? previewSelectorsForStep(activeStep) : [];
    const previewHighlightStyle = previewHighlightSelectors.length ? (
        <style>{`${previewHighlightSelectors.map((selector) => `[data-preview-step-scope] ${selector}`).join(",")}{outline:2px solid rgba(78,205,196,.55);outline-offset:6px;border-radius:2px}`}</style>
    ) : null;

    const stepsTopBar = isSteps ? (
        <StepsTopBar
            activeStep={activeStep}
            stepStates={stepStates}
            onStep={(step) => goToStep(step, "top_bar")}
            mode={documentMode ? "document" : "form"}
            onModeChange={documentModeAvailable ? changeEditorMode : undefined}
            saveState={saveProblem ? "problem" : isSaved ? "saved" : "saving"}
            onUpload={!isReadOnlyWorkspace ? () => openUploader("toolbar") : undefined}
            onOpenPreview={() => {
                track("cta_clicked", { location: "editor_mobile_preview", label: "open_preview" });
                mobilePreviewPreviousFocusRef.current = document.activeElement as HTMLElement | null;
                setIsMobilePreviewOpen(true);
            }}
            previewTriggerRef={mobilePreviewTriggerRef}
            downloadLabel={toolbarCtaLabel}
            onDownload={handleStepsDownload}
            downloadDisabled={isDownloading || !canDownloadWorkspace}
            isDownloading={isDownloading}
            priceCaption={hasExportableContent && showsDownloadPrice ? priceCopyExperiment.copy.toolbarCaption : null}
            completionScore={completionScore}
            locale={appLocale}
            gradeLabel={cvGrade.status === "ok" ? `${isEnglish ? "Grade" : "Cijfer"} ${formatCheckGrade(cvGrade.grade, appLocale)}` : null}
            gradeGood={cvGrade.status === "ok" && cvGrade.grade >= 8}
            onGradeClick={openCheckPanel}
            dashboardHref={isPublicMode ? null : undefined}
            saveLabel={isPublicMode ? (isEnglish ? "Saved in this browser" : "Bewaard in deze browser") : undefined}
        />
    ) : null;

    const editorRow = (
        <div data-clarity-mask="true"
            ref={editorSplitRef}
            className={`${isPublicEditorFullscreen ? "" : "relative"} flex flex-col lg:flex-row bg-[#FFFEF9] font-sans text-slate-900 overflow-hidden ${isResizingPanes ? "select-none" : ""} ${isPublicMode && !isSteps
            ? isPublicEditorFullscreen
                ? "fixed inset-0 z-[70] h-[100dvh] min-h-0 w-full rounded-none border-0 shadow-none"
                : "h-[980px] min-h-[760px] rounded-2xl border border-slate-200 shadow-[0_20px_60px_rgba(15,23,42,0.12)] lg:h-[760px]"
            : isSteps ? "min-h-0 flex-1" : "h-screen"
        }`}
        >
            {/* Left: Editor Form */}
            <div
                ref={editorPaneRef}
                className={`${isSteps ? "werkcv-brand bg-[var(--wk-canvas)]" : "bg-[#FFFEF9]"} flex w-full min-h-0 flex-col border-r-0 border-slate-200 z-10 ${isPublicMode && !isSteps
                ? isPublicEditorFullscreen
                    ? "h-[55%] min-h-0 shrink-0 lg:h-auto lg:w-1/2 lg:flex-none lg:border-r"
                    : "h-[540px] shrink-0 lg:h-auto lg:w-1/2 lg:flex-none lg:border-r"
                : `${isSteps ? "h-full" : "h-screen"} ${showLivePreview ? "lg:w-1/2 lg:flex-none lg:border-r" : "lg:w-full"}`
            }`}
                style={documentMode ? { display: "none" } : isSteps ? { ...desktopEditorPaneStyle, minHeight: 0 } : desktopEditorPaneStyle}
            >
                {saveProblem && <div role="alert" className="border-b border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                    {tr("Opslaan is gestopt om je tekst te beschermen. Een andere tab kan dit CV hebben gewijzigd, of de verbinding is onderbroken. Bewaar eerst een kopie van je tekst voordat je opnieuw laadt. Je lokale wijzigingen blijven hier zichtbaar.",
                        "Saving has stopped to protect your text. Another tab may have changed this CV, or the connection was interrupted. Copy your text before reloading. Your local changes remain visible here.")}
                </div>}
                {designSaveError && <div role="alert" className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950">
                    {designSaveError}
                </div>}
                {/* Toolbar */}
                {!isSteps ? (
                <div className="sticky top-0 z-20 flex min-h-14 w-full min-w-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2 py-2 backdrop-blur sm:px-3">
                    {/* Left side - Logo and tools */}
                    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-visible sm:gap-2">
                        <Link
                            href={isEnglish ? "/en" : "/"}
                            className={isCompactToolbar ? "hidden" : "hidden shrink-0 items-center gap-1 lg:flex"}
                        >
                            <span className="font-semibold text-lg sm:text-xl tracking-tight text-slate-900">
                                Werk<span className="bg-[#4ECDC4] px-1 rounded-sm">CV</span>.nl
                            </span>
                        </Link>
                        {workspaceContext && !isPublicMode ? (
                            <Link
                                href={isEnglish && workspaceContext.kind === "personal" ? "/en" : workspaceContext.backHref}
                                className="hidden min-w-0 max-w-[10rem] truncate rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600 transition-colors hover:border-emerald-300 hover:text-emerald-800 sm:inline-flex"
                                title={tr("Terug naar werkruimte", "Back to workspace")}
                            >
                                ← {isEnglish && workspaceContext.kind === "personal" ? "English CV" : workspaceContext.label}
                            </Link>
                        ) : null}
                        {workspaceEntitlements && workspaceSwitcherEnabled && !isPublicMode ? (
                            <WorkspaceSwitcher
                                workspaces={workspaceEntitlements}
                                currentWorkspace={isMatchPackWorkspace ? "matchpack" : "personal"}
                                locale={isEnglish ? "en" : "nl"}
                                compact
                            />
                        ) : null}
                        {isGuidedBuild ? (
                            <div className="relative flex shrink-0 items-center gap-1 sm:gap-2">
                                <span className={isCompactToolbar
                                    ? "hidden"
                                    : "hidden rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-800 sm:inline-flex"}>
                                    {tr("Stap voor stap", "Guided build")}
                                </span>
                                <TemplateSelector
                                    currentTemplateId={templateId}
                                    data={data}
                                    isOpen={isTemplateSelectorOpen}
                                    reviewMode={false}
                                    compactToolbar={isCompactToolbar}
                                    triggerLabel={tr("Template", "Template")}
                                    onOpen={() => openTemplateSelector("toolbar")}
                                    onClose={closeTemplateSelector}
                                    onSelectTemplate={handleTemplateChange}
                                    uiLanguage={uiLanguage}
                                />
                                <ColorThemePicker
                                    templateId={templateId}
                                    currentThemeId={colorThemeId}
                                    onSelectTheme={handleColorThemeChange}
                                    uiLanguage={uiLanguage}
                                    disabled={isDesignSaving}
                                />
                            </div>
                        ) : isMatchPackWorkspace && canChangeWorkspaceDesign ? (
                            <div className="relative flex shrink-0 items-center gap-1 sm:gap-2">
                                <TemplateSelector
                                    currentTemplateId={templateId}
                                    data={data}
                                    isOpen={isTemplateSelectorOpen}
                                    reviewMode={isReadyToDownload}
                                    compactToolbar={false}
                                    triggerLabel={tr("Design wijzigen", "Change design")}
                                    onOpen={() => openTemplateSelector(isReadyToDownload ? "ready_state" : "toolbar")}
                                    onClose={closeTemplateSelector}
                                    onSelectTemplate={handleTemplateChange}
                                    uiLanguage={uiLanguage}
                                />
                                <ColorThemePicker
                                    templateId={templateId}
                                    currentThemeId={colorThemeId}
                                    onSelectTheme={handleColorThemeChange}
                                    uiLanguage={uiLanguage}
                                    disabled={isDesignSaving}
                                />
                            </div>
                        ) : isMatchPackWorkspace ? (
                            <span className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-600">
                                {tr("Ontwerp vergrendeld", "Design locked")}
                            </span>
                        ) : (
                            <div className="relative flex shrink-0 items-center gap-1 sm:gap-2">
                                <TemplateSelector
                                    currentTemplateId={templateId}
                                    data={data}
                                    isOpen={isTemplateSelectorOpen}
                                    reviewMode={isReadyToDownload}
                                    compactToolbar={isCompactToolbar}
                                    onOpen={() => openTemplateSelector(isReadyToDownload ? "ready_state" : "toolbar")}
                                    onClose={closeTemplateSelector}
                                    onSelectTemplate={handleTemplateChange}
                                    uiLanguage={uiLanguage}
                                />
                                <ColorThemePicker
                                    templateId={templateId}
                                    currentThemeId={colorThemeId}
                                    onSelectTheme={handleColorThemeChange}
                                    uiLanguage={uiLanguage}
                                    disabled={isDesignSaving}
                                />
                            </div>
                        )}
                    </div>

                    {/* Right side - Save and Download */}
                    <div className="flex shrink-0 items-center">
                        {isReadOnlyWorkspace ? (
                            <span className="mr-2 hidden max-w-[12rem] truncate text-[11px] font-semibold text-slate-500 lg:inline" role="status">
                                {tr("Alleen bekijken", "View only")}
                            </span>
                        ) : null}
                        <div className="flex flex-col items-end">
                        <div className="flex items-center gap-1 sm:gap-2">
                            {!isCurrentCvEmpty && !isReadOnlyWorkspace ? (
                                <button
                                    type="button"
                                    onClick={() => openUploader("toolbar")}
                                    className={`inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 ${isCompactToolbar ? "w-9 px-0" : "px-2.5 sm:px-3"}`}
                                    title={tr("Upload je bestaande CV", "Upload your existing CV")}
                                    aria-label={tr("Upload je bestaande CV", "Upload your existing CV")}
                                >
                                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                                    </svg>
                                    <span className={isCompactToolbar ? "hidden" : "hidden sm:inline"}>{tr("CV uploaden", "Upload CV")}</span>
                                </button>
                            ) : null}
                            <button
                                type="button"
                                onClick={() => {
                                    track("cta_clicked", { location: "editor_mobile_preview", label: "open_preview" });
                                    mobilePreviewPreviousFocusRef.current = document.activeElement as HTMLElement | null;
                                    setIsMobilePreviewOpen(true);
                                }}
                                ref={mobilePreviewTriggerRef}
                                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-sky-300 bg-sky-50 px-2.5 text-xs font-semibold text-sky-800 transition-colors hover:bg-sky-100 lg:hidden"
                                aria-label={tr("Voorbeeld bekijken", "View preview")}
                            >
                                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.25 12s3.5-6 9.75-6 9.75 6 9.75 6-3.5 6-9.75 6-9.75-6-9.75-6Z" />
                                    <circle cx="12" cy="12" r="2.5" strokeWidth={2} />
                                </svg>
                                <span className="hidden min-[380px]:inline">{tr("Voorbeeld", "Preview")}</span>
                            </button>
                            {isPublicMode ? (
                                <button
                                    type="button"
                                    onClick={handlePublicEditorFullscreenToggle}
                                    aria-pressed={isPublicEditorFullscreen}
                                    className={`inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 ${isCompactToolbar ? "w-9 px-0" : "px-2.5 sm:px-3"}`}
                                    title={isPublicEditorFullscreen
                                        ? tr("Volledig scherm sluiten", "Exit full screen")
                                        : tr("Open in volledig scherm", "Open full screen")}
                                    aria-label={isPublicEditorFullscreen
                                        ? tr("Volledig scherm sluiten", "Exit full screen")
                                        : tr("Open in volledig scherm", "Open full screen")}
                                >
                                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        {isPublicEditorFullscreen ? (
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.25} d="M9 4H4v5m0-5 6 6M15 20h5v-5m0 5-6-6" />
                                        ) : (
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.25} d="M4 9V4h5M4 4l6 6m10 5v5h-5m5 0-6-6" />
                                        )}
                                    </svg>
                                    <span className={isCompactToolbar ? "hidden" : "hidden md:inline"}>
                                        {isPublicEditorFullscreen
                                            ? tr("Sluiten", "Exit")
                                            : tr("Volledig scherm", "Full screen")}
                                    </span>
                                </button>
                            ) : null}
                            <button
                                onClick={handleSubmit(onSubmit)}
                                disabled={isSubmitting || isSaved || isReadOnlyWorkspace}
                                title={tr("CV opslaan", "Save CV")}
                                aria-label={tr("CV opslaan", "Save CV")}
                                className={`${isCompactToolbar ? "h-9 min-w-9 px-2" : "px-3 sm:px-4"} py-2 font-semibold text-xs sm:text-sm rounded-md border transition-colors ${isSaved
                                        ? "border-transparent bg-transparent text-emerald-700 cursor-default"
                                        : "bg-white text-slate-800 border-slate-300 hover:bg-slate-50"
                                    }`}
                            >
                                {isCompactToolbar ? (
                                    isSubmitting ? "…" : isSaved ? "✓" : tr("Opslaan", "Save")
                                ) : (
                                    isSubmitting
                                        ? tr("Opslaan...", "Saving...")
                                        : isSaved
                                            ? `✓ ${tr("Opgeslagen", "Saved")}`
                                            : tr("Opslaan", "Save")
                                )}
                            </button>
                            <button
                                onClick={() => {
                                    if (!hasExportableContent) {
                                        if (completionState.nextStep) scrollToCompletionStep(completionState.nextStep);
                                        return;
                                    }
                                    void handleDownload("toolbar");
                                }}
                                disabled={isDownloading || !canDownloadWorkspace}
                                aria-label={isDownloading ? tr("PDF wordt gemaakt", "Generating PDF") : toolbarCtaLabel}
                                title={toolbarCtaLabel}
                                className={`${isCompactToolbar ? "px-2" : "px-3 sm:px-4"} py-2 font-semibold text-xs sm:text-sm rounded-md border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${hasExportableContent
                                    ? "border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-700"
                                    : "border-slate-800 bg-slate-900 text-white hover:bg-slate-800"
                                }`}
                            >
                                {isDownloading ? (
                                    isCompactToolbar ? "…" : tr("Bezig...", "Working...")
                                ) : (
                                    <span>{toolbarCtaLabel}</span>
                                )}
                            </button>
                        </div>
                        {hasExportableContent && showsDownloadPrice && priceCopyExperiment.copy.toolbarCaption ? (
                            <p className="mt-1 whitespace-nowrap text-right text-[11px] font-medium leading-none text-slate-500" data-price-copy={priceCopyExperiment.variant}>
                                {priceCopyExperiment.copy.toolbarCaption}
                            </p>
                        ) : null}
                        </div>
                    </div>
                </div>
                ) : null}

                {/* Scrollable Form Area */}
                <div
                    ref={formScrollRef}
                    className={`min-h-0 flex-1 overflow-y-auto scroll-smooth ${isSteps ? "px-4 pb-6 pt-7 sm:px-8 lg:px-10" : "p-4 sm:p-5 bg-[#FFFEF9]"}`}
                    onInputCapture={handleQuickBuildInput}
                >
                    <div className={isSteps ? "mx-auto flex max-w-[680px] flex-col gap-5 pb-12" : "max-w-3xl mx-auto space-y-4 sm:space-y-6 pb-12"}>
                        {/* On Afronden the list sits under the download block (StepsFinishPanel afterDownload). */}
                        {isSteps && checkTodo && activeStep !== "afronden" ? checkPanel("steps") : null}
                        {unlockModalSource ? (
                            <DownloadUnlockModal
                                uiLanguage={isEnglish ? "en" : "nl"}
                                busy={isStartingCheckout}
                                priceAnchorLine={priceCopyExperiment.copy.previewLine}
                                jobPassOffered={jobPassOffered}
                                profilePhotoBumpOffered={profilePhotoBumpOffered}
                                onContinue={async ({ plan, includeProfilePhoto }) => {
                                    if (jobPassOffered) {
                                        track('checkout_plan_selected', { cvId: id, plan, source: unlockModalSource, uiLanguage });
                                    }
                                    setIsStartingCheckout(true);
                                    try {
                                        await startCheckout(unlockModalSource, plan, includeProfilePhoto);
                                    } finally {
                                        setIsStartingCheckout(false);
                                    }
                                }}
                                onClose={(reason, { plan }) => {
                                    if (jobPassOffered) {
                                        track('checkout_plan_closed', { cvId: id, plan, source: unlockModalSource, uiLanguage });
                                    }
                                    track('checkout_modal_closed', {
                                        cvId: id,
                                        reason,
                                        uiLanguage: isEnglish ? "en" : "nl",
                                        priceCopyVariant: priceCopyExperiment.variant,
                                    });
                                    setUnlockModalSource(null);
                                }}
                            />
                        ) : null}
                        <CheckoutExitQuestion
                            cvId={id}
                            locale={isEnglish ? "en" : "nl"}
                            enabled={showsDownloadPrice && !isPublicMode}
                            downloadLabel={paidDownloadCtaLabel}
                            isDownloading={isDownloading}
                            onRetry={() => void handleDownload("checkout_exit_question")}
                        />

                        {resumeNoticeOpen && resumedNewCvHref ? (
                            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-[14px] border border-[var(--wk-border)] bg-[var(--wk-accent-soft)] px-4 py-3 text-[14px] text-[var(--wk-ink)]" role="status">
                                <span className="font-semibold">{tr("Je gaat verder met je cv.", "You are continuing your CV.")}</span>
                                <span className="flex items-center gap-3">
                                    <a
                                        href={resumedNewCvHref}
                                        onClick={() => track("cta_clicked", { location: "editor_resume_notice", label: "new_cv" })}
                                        className="font-bold text-[var(--wk-primary)] underline underline-offset-4"
                                    >
                                        {tr("Nieuw cv maken", "Start a new CV")}
                                    </a>
                                    <button
                                        type="button"
                                        onClick={() => setResumeNoticeOpen(false)}
                                        aria-label={tr("Melding sluiten", "Close notice")}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--wk-ink-muted)] hover:bg-white/60"
                                    >
                                        ×
                                    </button>
                                </span>
                            </div>
                        ) : null}
                        {isSteps ? (showStartChoice ? (
                            <StartChoicePanel
                                locale={appLocale}
                                onUpload={handleStartChoiceUpload}
                                onBlank={handleStartChoiceBlank}
                                onExample={handleStartChoiceExample}
                            />
                        ) : <StepHeader step={activeStep} locale={appLocale} />) : isGuidedBuild ? (
                            <section className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm sm:p-5">
                                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div className="min-w-0">
                                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
                                            {tr("Eerst de inhoud", "Content first")}
                                        </p>
                                        <h1 className="mt-1 text-lg font-semibold text-slate-950">
                                            {tr("Maak je CV af in 5 duidelijke stappen", "Complete your CV in 5 clear steps")}
                                        </h1>
                                        <p className="mt-1 text-sm font-medium text-slate-600">
                                            {tr(
                                                "Vul alleen de basis in. Template, kleur, foto en extra onderdelen komen daarna.",
                                                "Add the essentials first. Template, colour, photo, and extra sections come afterwards."
                                            )}
                                        </p>
                                        <div className="mt-3 flex items-center gap-3">
                                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                                                <div className="h-full rounded-full bg-teal-600 transition-all duration-300" style={{ width: `${completionScore}%` }} />
                                            </div>
                                            <span className="shrink-0 text-xs font-bold text-slate-600">{completionScore}%</span>
                                        </div>
                                    </div>
                                    {completionState.nextStep ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                track('quick_build_next_clicked', {
                                                    cvId: id,
                                                    step: completionState.nextStep?.id || 'unknown',
                                                    completionScore,
                                                });
                                                scrollToCompletionStep(completionState.nextStep!);
                                            }}
                                            className="inline-flex shrink-0 items-center justify-center rounded-md border border-teal-800 bg-teal-700 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-teal-800"
                                        >
                                            {tr(`Volgende: ${completionState.nextStep.label}`, `Next: ${completionState.nextStep.label}`)} →
                                        </button>
                                    ) : null}
                                </div>
                                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs font-semibold">
                                    <button type="button" onClick={() => openUploader("empty_state")} disabled={isReadOnlyWorkspace} className="text-teal-800 underline underline-offset-2 hover:text-teal-950 disabled:cursor-not-allowed disabled:opacity-50">
                                        {tr("Heb je al een CV? Upload het", "Already have a CV? Upload it")}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => openTemplateSelector("toolbar")}
                                        className="text-teal-800 underline underline-offset-2 hover:text-teal-950"
                                    >
                                        {tr("Bekijk voorbeeldtemplates", "Preview template examples")}
                                    </button>
                                    <button type="button" onClick={revealDesignWorkspace} className="text-slate-500 underline underline-offset-2 hover:text-slate-800">
                                        {tr("Alle CV-onderdelen tonen", "Show all CV sections")}
                                    </button>
                                </div>
                            </section>
                        ) : (
                            <CompletionPanel
                                state={completionState}
                                onGoToStep={scrollToCompletionStep}
                                uiLanguage={uiLanguage}
                            />
                        )}

                        {matchImportFeedback.status === 'importing' ? (
                            <section className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3" aria-live="polite">
                                <p className="text-sm font-semibold text-teal-900">
                                    {tr(
                                        'Je CV en vacature worden in de editor gezet...',
                                        'Your CV and vacancy are being added to the editor...',
                                    )}
                                </p>
                            </section>
                        ) : null}

                        {matchImportFeedback.status === 'error' ? (
                            <section className="rounded-lg border border-red-200 bg-red-50 px-4 py-3" role="alert">
                                <p className="text-sm font-semibold text-red-800">{matchImportFeedback.message}</p>
                                <Link
                                    href={isEnglish ? '/en/cv-check/job-match' : '/cv-check/vacature'}
                                    className="mt-2 inline-block text-sm font-bold text-red-900 underline"
                                >
                                    {tr('Terug naar de controle', 'Return to the check')}
                                </Link>
                            </section>
                        ) : null}

                        {matchImportFeedback.status === 'success' ? (
                            <section className="rounded-lg border border-teal-200 bg-white px-4 py-4 shadow-sm">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-teal-700">
                                            {tr('Vacaturematch meegenomen', 'Vacancy match imported')}
                                        </p>
                                        <h2 className="mt-1 text-base font-semibold text-slate-950">
                                            {tr(
                                                `Je CV en vacature staan klaar. Begin met deze ${matchImportFeedback.result.topFixes.length} verbeterpunten.`,
                                                `Your CV and vacancy are ready. Start with these ${matchImportFeedback.result.topFixes.length} priorities.`,
                                            )}
                                        </h2>
                                    </div>
                                    <span className="shrink-0 rounded-md bg-teal-50 px-2 py-1 text-sm font-black text-teal-800">
                                        {matchImportFeedback.result.score}/100
                                    </span>
                                </div>
                                <ol className="mt-3 space-y-2">
                                    {matchImportFeedback.result.topFixes.map((fix, index) => (
                                        <li key={`${fix.category}-${index}`} className="flex gap-2 text-sm text-slate-700">
                                            <span className="font-black text-teal-700">{index + 1}.</span>
                                            <span><strong className="text-slate-900">{fix.title}:</strong> {fix.action}</span>
                                        </li>
                                    ))}
                                </ol>
                                <button
                                    type="button"
                                    onClick={() => setMatchImportFeedback({ status: 'idle' })}
                                    className="mt-3 text-xs font-bold text-slate-500 underline hover:text-slate-800"
                                >
                                    {tr('Verbergen', 'Hide')}
                                </button>
                            </section>
                        ) : null}

                        {isSteps && activeStep === "persoonlijk" && isCurrentCvEmpty && !isReadOnlyWorkspace && !showStartChoice ? (
                            <button
                                type="button"
                                onClick={() => openUploader("empty_state")}
                                className="flex w-full items-center gap-3 rounded-[14px] border border-[var(--wk-border)] bg-[var(--wk-surface)] p-4 text-left transition-colors hover:border-[var(--wk-border-strong)]"
                            >
                                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--wk-accent-soft)] text-[var(--wk-primary)]">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                                </span>
                                <span className="flex-1">
                                    <span className="block text-[15px] font-bold text-[var(--wk-ink)]">{tr("Heb je al een CV?", "Already have a CV?")}</span>
                                    <span className="block text-[13px] text-[var(--wk-ink-muted)]">{tr("Upload je PDF of Word-bestand, dan vullen we alle stappen voor je in.", "Upload your PDF or Word file and we fill in every step for you.")}</span>
                                </span>
                            </button>
                        ) : null}

                        {!isSteps && !isGuidedBuild && !isReadyToDownload && isCurrentCvEmpty ? (
                            <section className="rounded-2xl border border-teal-200 bg-teal-50 p-4 shadow-sm sm:p-5">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
                                            {tr("Sneller starten", "Faster start")}
                                        </p>
                                        <h2 className="mt-1 text-base font-semibold text-slate-950">
                                            {tr("Heb je al een CV? Upload hem en vul dit formulier automatisch.", "Already have a CV? Upload it and fill this form automatically.")}
                                        </h2>
                                        <p className="mt-1 text-sm font-medium text-slate-600">
                                            {tr("Je kunt daarna alles aanpassen voordat je downloadt.", "You can edit everything before downloading.")}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            track("cta_clicked", {
                                                location: "editor_empty_cv_upload_nudge",
                                                label: "upload_existing_cv",
                                            });
                                            if (!isReadOnlyWorkspace) openUploader("empty_state");
                                        }}
                                        className="inline-flex shrink-0 items-center justify-center rounded-md border border-teal-700 bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700"
                                    >
                                        {tr("CV uploaden", "Upload CV")}
                                    </button>
                                </div>
                            </section>
                        ) : null}

                        {isReadyToDownload && showPostUploadReview ? (
                            <section className="rounded-2xl border-2 border-blue-300 bg-blue-50 p-4 shadow-sm sm:p-5">
                                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-700">
                                            {tr("Upload geslaagd", "Upload complete")}
                                        </p>
                                        <h2 className="mt-1 text-lg font-semibold text-slate-950">
                                            {tr("Controleer eerst je volledige CV", "Review your complete CV first")}
                                        </h2>
                                        <p className="mt-1 text-sm font-medium text-slate-600">
                                            {tr(
                                                "Je gegevens zijn ingevuld. Controleer de opmaak en inhoud; daarna kun je de PDF downloaden.",
                                                "Your details are filled in. Review the layout and content, then download the PDF when you are satisfied."
                                            )}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            track("cta_clicked", { location: "editor_upload_success", label: "continue_in_editor" });
                                            setShowPostUploadReview(false);
                                        }}
                                        className="inline-flex shrink-0 items-center justify-center rounded-md border border-blue-800 bg-blue-700 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-blue-800"
                                    >
                                        {tr("Verder in editor →", "Continue in editor →")}
                                    </button>
                                </div>
                            </section>
                        ) : null}

                        {editorFocusContext === "profile" ? (
                            <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-950" role="status">
                                <p>Gebruik het voorbeeld als inspiratie en vervang algemene claims door je eigen ervaring en resultaten.</p>
                                <button
                                    type="button"
                                    onClick={() => setEditorFocusContext(null)}
                                    className="shrink-0 rounded px-2 py-1 font-bold text-emerald-900 hover:bg-emerald-100"
                                    aria-label="Sluit deze tip"
                                >
                                    ×
                                </button>
                            </div>
                        ) : null}

                        {/* Personal Section */}
                        {(!isSteps || activeStep === "persoonlijk" || activeStep === "profiel") && !showStartChoice ? (
                        <section id="section-personal" className="scroll-mt-28 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm">
                            {!isSteps ? (
                            <h2 className="text-base sm:text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
                                <span className="bg-slate-100 text-slate-700 px-2.5 py-1 border border-slate-200 rounded-md">
                                    {tr("Persoonlijke Gegevens", "Personal Details")}
                                </span>
                            </h2>
                            ) : null}

                            {!isSteps || activeStep === "persoonlijk" ? (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label className={labelClass}>{tr("Volledige Naam", "Full Name")}</label>
                                    <input {...register("personal.name")} placeholder={tr("bv. Simone van Roodenburg", "e.g. Emma Johnson")} className={fieldInputClass} style={inputStyle} />
                                </div>
                                <div>
                                    <label className={labelClass}>{tr("Gewenste Functie", "Target Role")}</label>
                                    <input {...register("personal.title")} placeholder={tr("bv. Leerkracht Basisonderwijs", "e.g. Primary School Teacher")} className={fieldInputClass} style={inputStyle} />
                                    {suggestedTargetRole && data.personal.title.trim() === suggestedTargetRole ? (
                                        <p className="mt-1.5 text-xs leading-relaxed text-emerald-700" role="status">
                                            {tr(
                                                "Voorgesteld op basis van je meest recente functie. Pas dit aan voor de vacature waarop je solliciteert.",
                                                "Suggested from your most recent role. Adjust it for the job you are targeting."
                                            )}
                                        </p>
                                    ) : null}
                                </div>
                                <div>
                                    <label className={labelClass}>Email</label>
                                    <input {...register("personal.email")} placeholder={tr("email@voorbeeld.nl", "email@example.com")} className={fieldInputClass} style={inputStyle} />
                                </div>
                                <div>
                                    <label className={labelClass}>{tr("Telefoonnummer", "Phone number")}</label>
                                    <input {...register("personal.phone")} placeholder={tr("06 12345678", "+31 6 12345678")} className={fieldInputClass} style={inputStyle} />
                                </div>
                                <div>
                                    <label className={labelClass}>{tr("Plaats", "City")}</label>
                                    <input {...register("personal.location")} placeholder={tr("bv. Utrecht", "e.g. Utrecht")} className={fieldInputClass} style={inputStyle} />
                                </div>
                                <div>
                                    <label className={labelClass}>{tr("CV taal", "CV language")}</label>
                                    <select {...register("personal.resumeLanguage")} className={fieldInputClass} style={inputStyle}>
                                        <option value="nl">{tr("Nederlands", "Dutch")}</option>
                                        <option value="en">English</option>
                                    </select>
                                </div>
                            </div>
                            ) : null}

                            {/* Summary */}
                            {!isSteps || activeStep === "profiel" ? (
                            <div className={isSteps ? "" : "mt-4"}>
                                <label className={labelClass}>{tr("Persoonlijk Profiel", "Personal Profile")}</label>
                                <textarea {...register("personal.summary")} placeholder={tr("Korte introductie over jezelf, je ervaring en wat je zoekt...", "Short introduction about yourself, your experience, and what you are looking for...")} className={`${fieldInputClass} h-28`} style={inputStyle} />
                                {aiReviewEnabled && !isPublicMode && !isMatchPackWorkspace && <div className="mt-2 flex flex-wrap gap-2">
                                    <button type="button" data-writing-trigger="profile:draft_profile" className={isSteps ? sectionStyles.assist : "rounded-lg border px-3 py-2 text-sm"} disabled={saveProblem} onClick={() => setWritingSelection({ target: { kind: "profile" }, action: "draft_profile" })}>{tr("Help mijn profiel schrijven", "Help write my profile")}</button>
                                    <button type="button" data-writing-trigger="profile:improve" className={isSteps ? sectionStyles.assist : "rounded-lg border px-3 py-2 text-sm"} disabled={saveProblem || !data.personal.summary.trim()} onClick={() => setWritingSelection({ target: { kind: "profile" }, action: "improve" })}>{tr("Verbeter de formulering", "Improve wording")}</button>
                                    <button type="button" data-writing-trigger="profile:shorten" className={isSteps ? sectionStyles.assist : "rounded-lg border px-3 py-2 text-sm"} disabled={saveProblem || !data.personal.summary.trim()} onClick={() => setWritingSelection({ target: { kind: "profile" }, action: "shorten" })}>{tr("Maak korter", "Make shorter")}</button>
                                </div>}
                            </div>
                            ) : null}

                            {(isSteps ? activeStep === "persoonlijk" : !isGuidedBuild) ? <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
                                {!data.personal.photo ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowMobilePhoto((visible) => !visible);
                                            track("cta_clicked", { location: "editor_mobile_optional_photo", label: showMobilePhoto ? "hide_photo" : "add_photo_later" });
                                        }}
                                        className="flex w-full items-center justify-between text-left sm:hidden"
                                        aria-expanded={showMobilePhoto}
                                    >
                                        <span>
                                            <span className="block text-sm font-semibold text-slate-900">{tr("Profielfoto", "Profile photo")}</span>
                                            <span className="mt-1 block text-xs text-slate-600">{tr("Optioneel — je kunt dit later toevoegen", "Optional — you can add this later")}</span>
                                        </span>
                                        <span className="text-sm font-bold text-slate-500">{showMobilePhoto ? "−" : "+"}</span>
                                    </button>
                                ) : null}
                                <div className={`${showMobilePhoto || data.personal.photo ? "flex" : "hidden"} flex-col gap-4 pt-4 sm:flex sm:flex-row sm:items-start sm:pt-0`}>
                                    <PhotoUpload
                                        currentPhoto={data.personal.photo}
                                        onPhotoChange={handlePhotoChange}
                                        uiLanguage={uiLanguage}
                                        variant={isSteps ? "steps" : "classic"}
                                    />
                                    <div className="flex-1 rounded-md border border-slate-200 bg-white p-3">
                                        <p className="text-sm font-semibold text-slate-900">{tr("Profielfoto", "Profile photo")}</p>
                                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                            {data.personal.photo
                                                ? tr(
                                                    `Maak van deze foto een zakelijke cv- en LinkedIn-foto. Je ziet eerst gratis 4 voorbeelden; wil je ze gebruiken, dan betaal je eenmalig ${profilePhotoPrice.display}.`,
                                                    `Turn this photo into a professional CV and LinkedIn photo. You see 4 previews for free; to use them, you pay a one-time ${profilePhotoPrice.displayEn}.`
                                                )
                                                : tr(
                                                    `Optioneel. Geen goede foto? Maak er een van een gewone foto of selfie. Eerst gratis voorbeelden, daarna eenmalig ${profilePhotoPrice.display} als je ze wilt gebruiken.`,
                                                    `Optional. No good photo? Make one from a regular photo or selfie. Free previews first, then a one-time ${profilePhotoPrice.displayEn} if you want to use them.`
                                                )}
                                        </p>
                                        {!isPublicMode && !isMatchPackWorkspace && !data.personal.photo ? (
                                            <div className="mt-2 flex items-center gap-2">
                                                <div className="w-[136px]">
                                                    <PhotoTransformation example={profilePhotoExamples[0]} locale={isEnglish ? "en" : "nl"} size="sm" />
                                                </div>
                                                <span className="text-[10px] leading-tight text-slate-500">{tr("AI-voorbeeld", "AI example")}</span>
                                            </div>
                                        ) : null}
                                        {!isPublicMode && !isMatchPackWorkspace ? (
                                            <button
                                                type="button"
                                                onClick={() => void openProfilePhotoTool()}
                                                disabled={isOpeningPhotoTool}
                                                className={data.personal.photo
                                                    ? "mt-2 inline-flex rounded-md border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
                                                    : "mt-2 inline-flex text-xs font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-800 disabled:opacity-60"}
                                            >
                                                {data.personal.photo
                                                    ? tr("Maak een professionele versie", "Make a professional version")
                                                    : tr("Maak een AI-profielfoto", "Create an AI profile photo")}
                                            </button>
                                        ) : null}
                                    </div>
                                </div>
                            </div> : null}

                            {!isSteps || activeStep === "persoonlijk" ? (<>
                            <button
                                type="button"
                                onClick={() => setShowAdditionalPersonalDetails((open) => !open)}
                                aria-expanded={showAdditionalPersonalDetails}
                                className={isSteps
                                    ? "mt-5 flex min-h-11 w-full items-center justify-between border-t border-[var(--wk-border)] pt-4 text-left text-sm font-bold text-[var(--wk-ink)] hover:text-[var(--wk-primary)]"
                                    : "mt-5 flex w-full items-center justify-between border-t border-slate-200 pt-4 text-left text-sm font-semibold text-slate-700 hover:text-slate-950"}
                            >
                                <span>
                                    {tr("Meer persoonlijke gegevens", "More personal details")}
                                    <span className="ml-2 text-xs font-medium text-slate-400">{tr("optioneel", "optional")}</span>
                                </span>
                                {isSteps
                                    ? <Icon name="chevronDown" aria-hidden="true" className={`text-[var(--wk-ink-muted)] transition-transform ${showAdditionalPersonalDetails ? "rotate-180" : ""}`} />
                                    : <span className={`text-slate-400 transition-transform ${showAdditionalPersonalDetails ? "rotate-180" : ""}`}>⌄</span>}
                            </button>

                            {showAdditionalPersonalDetails ? (
                                <div className="mt-4 space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div>
                                            <label className={labelClass}>{tr("Adres", "Address")}</label>
                                            <input {...register("personal.address")} placeholder={tr("bv. Wilhelminastraat 78", "e.g. Wilhelminastraat 78")} className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label className={labelClass}>{tr("Postcode", "Postal code")}</label>
                                            <input {...register("personal.postalCode")} placeholder="1234 AB" className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label className={labelClass}>{tr("Geboortedatum", "Date of birth")}</label>
                                            <input {...register("personal.birthDate")} placeholder="15-03-1994" className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label className={labelClass}>{tr("Geboorteplaats", "Place of birth")}</label>
                                            <input {...register("personal.birthPlace")} placeholder="Naarden" className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label className={labelClass}>{tr("Nationaliteit", "Nationality")}</label>
                                            <input {...register("personal.nationality")} placeholder={tr("Nederlandse", "Dutch")} className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label className={labelClass}>{tr("Rijbewijs", "Driver's license")}</label>
                                            <input {...register("personal.driversLicense")} placeholder="B" className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label className={labelClass}>{tr("Geslacht", "Gender")}</label>
                                            <select {...register("personal.gender")} className={fieldInputClass} style={inputStyle}>
                                                {genderOptions.map((option) => (
                                                    <option key={option.value || "empty"} value={option.value}>{option.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className={labelClass}>{tr("Burgerlijke staat", "Marital status")}</label>
                                            <select {...register("personal.maritalStatus")} className={fieldInputClass} style={inputStyle}>
                                                {maritalStatusOptions.map((option) => (
                                                    <option key={option.value || "empty"} value={option.value}>{option.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className={labelClass}>LinkedIn</label>
                                            <input {...register("personal.linkedIn")} placeholder={tr("linkedin.com/in/naam", "linkedin.com/in/name")} className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div>
                                            <label className={labelClass}>GitHub</label>
                                            <input {...register("personal.github")} placeholder="github.com/username" className={fieldInputClass} style={inputStyle} />
                                        </div>
                                        <div className="sm:col-span-2">
                                            <label className={labelClass}>Website</label>
                                            <input {...register("personal.website")} placeholder="portfolio.example.com" className={fieldInputClass} style={inputStyle} />
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                            </>) : null}
                        </section>
                        ) : null}

                        {isSteps && activeStep === "extra" ? extraSectionPicker : null}

                        {!isSteps && !isGuidedBuild ? (
                            <SectionOrderPanel
                                layout={resolveCvSectionLayout(data, templateId, visibleOptionalSections)}
                                uiLanguage={uiLanguage}
                                onMove={moveReorderableSection}
                            />
                        ) : null}

                        {getOrderedSectionIds(data, visibleOptionalSections).map((sectionId) => {
                            if (isSteps
                                ? stepForSection(sectionId) !== activeStep
                                : isGuidedBuild && !["experience", "education", "skills"].includes(sectionId)
                            ) return null;

                            const section = sectionId === "experience"
                                ? <ExperienceSection entryRequest={isSteps && previewEntry?.section === "experience" ? previewEntry : undefined} control={control} register={register} uiLanguage={uiLanguage}
                                    onWritingAssist={aiReviewEnabled && !isPublicMode && !isMatchPackWorkspace ? (entryId, action, bullet) => setWritingSelection({ target: { kind: "experience", entryId }, action, bullet }) : undefined}
                                    writingBlocked={saveProblem} />
                                : sectionId === "education"
                                    ? <EducationSection entryRequest={isSteps && previewEntry?.section === "education" ? previewEntry : undefined} control={control} register={register} uiLanguage={uiLanguage} />
                                    : sectionId === "skills"
                                        ? <SkillsSection control={control} register={register} uiLanguage={uiLanguage} />
                                        : sectionId === "languages"
                                            ? <LanguagesSection control={control} register={register} uiLanguage={uiLanguage} />
                                            : sectionId === "internships"
                                                ? <InternshipsSection entryRequest={isSteps && previewEntry?.section === "internships" ? previewEntry : undefined} control={control} register={register} uiLanguage={uiLanguage} />
                                                : sectionId === "courses"
                                                    ? <CoursesSection control={control} register={register} uiLanguage={uiLanguage} />
                                                    : sectionId === "awards"
                                                        ? <AwardsSection control={control} register={register} uiLanguage={uiLanguage} />
                                                        : sectionId === "interests"
                                                            ? <InterestsSection control={control} register={register} uiLanguage={uiLanguage} />
                                                            : sectionId === "properties"
                                                                ? <PropertiesSection control={control} register={register} uiLanguage={uiLanguage} />
                                                                : sectionId === "references"
                                                                    ? <ReferencesSection control={control} register={register} uiLanguage={uiLanguage} />
                                                                    : sectionId === "sideActivities"
                                                                        ? <SideActivitiesSection control={control} register={register} uiLanguage={uiLanguage} />
                                                                        : sectionId === "customSections"
                                                                            ? <CustomSectionsSection control={control} register={register} uiLanguage={uiLanguage} />
                                                            : null;

                            return section ? (
                                <div key={sectionId} id={`section-${sectionId}`} className="scroll-mt-28">
                                    {sectionId === "skills" && editorFocusContext === "skills" ? (
                                        <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-950" role="status">
                                            <p>Gebruik alleen vaardigheden die bij de vacature passen en die je kunt onderbouwen.</p>
                                            <button
                                                type="button"
                                                onClick={() => setEditorFocusContext(null)}
                                                className="shrink-0 rounded px-2 py-1 font-bold text-emerald-900 hover:bg-emerald-100"
                                                aria-label="Sluit deze tip"
                                            >
                                                ×
                                            </button>
                                        </div>
                                    ) : null}
                                    {section}
                                </div>
                            ) : null;
                        })}

                        {isSteps && activeStep === "extra" ? (
                            <SectionOrderPanel
                                layout={resolveCvSectionLayout(data, templateId, visibleOptionalSections)}
                                uiLanguage={uiLanguage}
                                onMove={moveReorderableSection}
                                variant="steps"
                            />
                        ) : null}

                        <div className={isGuidedBuild && !isSteps ? "hidden" : "contents"} aria-hidden={isGuidedBuild && !isSteps}>
                        {isSteps && activeStep === "afronden" ? (
                            <StepsFinishPanel
                                templateSelector={canChangeWorkspaceDesign ? (
                                    <TemplateGallery
                                        compact
                                        currentTemplateId={templateId}
                                        data={isReadyToDownload ? data : getTemplatePreviewData(uiLanguage)}
                                        onSelectTemplate={handleTemplateChange}
                                        uiLanguage={uiLanguage}
                                        idPrefix="steps-template"
                                    />
                                ) : null}
                                colorPicker={canChangeWorkspaceDesign ? (
                                    <ColorThemePicker
                                        templateId={templateId}
                                        currentThemeId={colorThemeId}
                                        onSelectTheme={handleColorThemeChange}
                                        uiLanguage={uiLanguage}
                                        disabled={isDesignSaving}
                                    />
                                ) : null}
                                hasContent={hasExportableContent}
                                isReady={isReadyToDownload}
                                downloadLabel={paidDownloadCtaLabel}
                                priceLine={showsDownloadPrice
                                    ? tr(`${cvDownloadPrice.display} eenmalig · geen abonnement`, `${cvDownloadPrice.displayEn} one-time · no subscription`)
                                    : tr("Al betaald · je betaalt niet opnieuw", "Already paid · you will not pay again")}
                                isDownloading={isDownloading}
                                downloadDisabled={isDownloading || !canDownloadWorkspace}
                                onDownload={() => void handleDownload("post_completion_tools")}
                                onDownloadDocx={!isPublicMode && !isMatchPackWorkspace ? () => void handleDownloadDocx("post_completion_tools") : undefined}
                                isDownloadingDocx={isDownloadingDocx}
                                onPreviewPdf={isPublicMode ? undefined : () => setIsFinalPdfPreviewOpen(true)}
                                onFillIn={() => goToStep(stepStates.persoonlijk ? "werkervaring" : "persoonlijk", "finish_fill_in")}
                                afterDownload={checkPanel(checkTodo ? "steps" : "finish")}
                                locale={appLocale}
                            />
                        ) : null}
                        {!isSteps ? (
                        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm">
                            <h2 className="text-base sm:text-lg font-semibold text-slate-900 mb-4">
                                <span className="bg-slate-100 text-slate-700 px-2.5 py-1 border border-slate-200 rounded-md inline-block">
                                    {tr("Extra onderdelen", "Add Section")}
                                </span>
                            </h2>
                            <p className="text-xs font-bold text-gray-700 mb-4">
                                {tr("Activeer extra onderdelen zoals referenties, nevenactiviteiten of een eigen sectie.", "Enable extra sections such as references, side activities, or a custom section.")}
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {optionalSectionOptions.map((option) => {
                                    const isActive = visibleOptionalSections[option.id];
                                    return (
                                        <button
                                            key={option.id}
                                            type="button"
                                            onClick={() => toggleOptionalSection(option.id)}
                                            className={`px-3 py-2 text-xs font-semibold rounded-md border transition-colors ${
                                                isActive
                                                    ? 'bg-slate-900 text-white border-slate-900'
                                                    : 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                                            }`}
                                        >
                                            {isActive ? '✓ ' : '+ '}
                                            {option.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                        ) : null}

                        {!isSteps || activeStep === "afronden" ? (
                        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                <div>
                                    {isSteps ? (
                                    <h2 className={STEPS_CARD_HEADING}>{tr("Laatste controle", "Final check")}</h2>
                                    ) : (
                                    <h2 className="text-base sm:text-lg font-semibold text-slate-900">
                                        <span className="bg-slate-100 text-slate-700 px-2.5 py-1 border border-slate-200 rounded-md inline-block">
                                            {tr("Laatste controle", "Final check")}
                                        </span>
                                    </h2>
                                    )}
                                    <p className="mt-2 text-sm font-medium leading-relaxed text-slate-600">
                                        {isReadyToDownload
                                            ? tr("Je basis-CV is klaar. Gebruik deze checks om je PDF sterker te maken voor een specifieke vacature.", "Your core CV is ready. Use these checks to make your PDF stronger for a specific vacancy.")
                                            : tr("Je kunt je CV nu al downloaden. Vul deze onderdelen aan als je de inhoud verder wilt versterken.", "You can download your CV now. Complete these sections if you want to strengthen the content further.")}
                                    </p>
                                </div>
                                {isReadyToDownload && !isSteps ? (
                                    <button
                                        type="button"
                                        onClick={() => handleDownload("post_completion_tools")}
                                        disabled={isDownloading || !canDownloadWorkspace}
                                        className="inline-flex shrink-0 items-center justify-center rounded-md border border-emerald-700 bg-emerald-600 px-4 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                                    >
                                        {isDownloading
                                            ? tr("Bezig...", "Working...")
                                            : paidDownloadCtaLabel}
                                    </button>
                                ) : null}
                            </div>

                            {isReadyToDownload ? (
                                <CustomerQuote locale={uiLanguage === "en" ? "en" : "nl"} variant="compact" className="mt-4" />
                            ) : null}

                            <div className="mt-5 grid gap-4">
                                {!isSteps ? <CvScoreWidget data={data} uiLanguage={uiLanguage} templateId={templateId} /> : null}
                                {!isPublicMode ? (
                                    <KeywordScannerWidget
                                        cvId={id}
                                        data={data}
                                        jobDescription={targetVacancy}
                                        onJobDescriptionChange={setTargetVacancy}
                                        uiLanguage={uiLanguage}
                                    />
                                ) : (
                                    <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-semibold leading-relaxed text-slate-600">
                                        {tr("ATS- en vacaturematching komt beschikbaar nadat je je CV hebt opgeslagen.", "ATS and vacancy matching become available after you save your CV.")}
                                    </p>
                                )}
                            </div>
                        </section>
                        ) : null}

                        {!isPublicMode && (!isSteps || activeStep === "afronden") ? (
                            <>
                                {(aiReviewEnabled || initialTargetVacancy) && <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm">
                                    {isSteps ? (
                                    <h2 className={`${STEPS_CARD_HEADING} mb-4`}>{tr("Pas aan op een vacature", "Tailor to a vacancy")}</h2>
                                    ) : (
                                    <h2 className="text-base sm:text-lg font-semibold text-slate-900 mb-4">
                                        <span className="bg-slate-100 text-slate-700 px-2.5 py-1 border border-slate-200 rounded-md inline-block">
                                            {tr("Pas aan op een vacature", "Tailor to a vacancy")}
                                        </span>
                                    </h2>
                                    )}

                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                                        <div className="sm:col-span-2">
                                            <label htmlFor="vacancy-target-role" className={labelClass}>{tr("Doelrol", "Target role")}</label>
                                            <input
                                                id="vacancy-target-role"
                                                value={atsTargetRole}
                                                maxLength={200}
                                                onChange={(e) => setAtsTargetRole(e.target.value)}
                                                placeholder={data.personal.title || tr("bv. Backend Developer", "e.g. Backend Developer")}
                                                className={fieldInputClass}
                                                style={inputStyle}
                                            />
                                        </div>
                                        <p className="text-sm text-slate-600">{tr("Suggestietaal volgt de CV-taal.", "Suggestions use your CV language.")}</p>
                                    </div>

                                    <div className="mb-4">
                                        {initialTargetVacancy && <p className="mb-3 text-sm text-slate-600">{tr("Dit is een aparte CV-kopie voor je bewaarde vacature. Je originele CV blijft behouden.", "This is a separate CV copy for your saved vacancy. Your original CV is preserved.")}</p>}
                                        <label htmlFor="target-vacancy" className={labelClass}>{tr("Vacaturetekst (optioneel)", "Job description (optional)")}</label>
                                        <textarea
                                            id="target-vacancy"
                                            value={targetVacancy}
                                            maxLength={19000}
                                            onChange={(e) => setTargetVacancy(e.target.value)}
                                            placeholder={tr("Plak de vacature. Gevraagde vaardigheden worden niet automatisch aan je cv toegevoegd.", "Paste the vacancy. Requested skills are not automatically added to your CV.")}
                                            className={`${fieldInputClass} h-24`}
                                            style={inputStyle}
                                        />
                                        {targetVacancy.length > 8000 && <p className="mt-2 text-xs text-slate-600">{tr("Voor AI-suggesties worden de eerste 8.000 tekens gebruikt. Kort de tekst zo nodig in tot de belangrijkste eisen.", "AI suggestions use the first 8,000 characters. If needed, shorten the text to the most relevant requirements.")}</p>}
                                    </div>

                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                        {aiReviewEnabled && <button
                                            type="button"
                                            onClick={() => setWritingSelection({ target: { kind: "all" }, action: "tailor" })}
                                            disabled={saveProblem}
                                            className={isSteps
                                                ? "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-[var(--wk-primary)] px-5 text-sm font-bold text-[var(--wk-primary-contrast)] hover:bg-[var(--wk-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                                                : "px-4 py-2 rounded-md border border-sky-300 bg-sky-50 text-sky-900 font-semibold text-xs hover:bg-sky-100 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"}
                                        >
                                            {tr('Bekijk voorgestelde aanpassingen', 'Review proposed changes')}
                                        </button>}
                                        <p className={isSteps ? "text-sm text-[var(--wk-ink-muted)]" : "text-xs font-bold text-gray-600"}>
                                            {aiReviewEnabled ? tr("Controleer de suggestie voordat je tekst vervangt. Controleer alle feiten zelf.", "Review the suggestion before replacing text. Check every fact yourself.") : tr("AI-suggesties zijn momenteel niet beschikbaar. Pas je CV handmatig aan via de stappen hierboven.", "AI suggestions are currently unavailable. Edit your CV manually using the steps above.")}
                                        </p>
                                    </div>
                                </section>

                                }
                                <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <h2 className="text-base font-semibold text-slate-950">{tr("Ook een sollicitatiebrief nodig?", "Need a cover letter too?")}</h2>
                                        <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-600">
                                            {tr("Open een aparte werkruimte voor je brief. Je CV blijft overzichtelijk en de vacaturetekst wordt meegenomen.", "Open a focused workspace for your letter. Your CV stays uncluttered and the job description carries over.")}
                                        </p>
                                    </div>
                                    <Link
                                        href={isSteps ? appPaths(appLocale).coverLetter(id) : isEnglish ? `/en/cover-letter?id=${encodeURIComponent(id)}` : `/sollicitatiebrief?id=${encodeURIComponent(id)}`}
                                        onClick={handleOpenCoverLetter}
                                        className="inline-flex shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                                    >
                                        {tr("Open sollicitatiebrief", "Open cover letter")} →
                                    </Link>
                                </section>
                            </>
                        ) : null}
                        </div>

                        {isSteps && !showStartChoice ? <StepNav step={activeStep} onStep={(step) => goToStep(step, "step_nav")} locale={appLocale} /> : null}
                    </div>
                </div>
            </div>

            {showLivePreview && !documentMode ? (
                <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={tr("Editor en preview verdelen", "Resize editor and preview")}
                    aria-valuemin={MIN_EDITOR_PANE_WIDTH}
                    aria-valuemax={MAX_EDITOR_PANE_WIDTH}
                    aria-valuenow={Math.round(editorPaneWidth)}
                    aria-valuetext={`${Math.round(editorPaneWidth)}% ${tr("editor", "editor")} / ${Math.round(100 - editorPaneWidth)}% ${tr("preview", "preview")}`}
                    tabIndex={0}
                    onPointerDown={handlePaneResizePointerDown}
                    onKeyDown={handlePaneResizeKeyDown}
                    onDoubleClick={resetPaneWidth}
                    className="pointer-events-auto absolute inset-y-0 z-30 hidden w-5 -translate-x-1/2 touch-none items-center justify-center cursor-col-resize lg:flex"
                    style={{ left: `${editorPaneWidth}%` }}
                >
                    <span className="flex h-16 w-2 items-center justify-center rounded-full border border-slate-300 bg-white shadow-sm transition-colors hover:border-emerald-400 hover:bg-emerald-50 focus-visible:border-emerald-500">
                        <span className="h-8 w-0.5 rounded-full bg-slate-400" aria-hidden="true" />
                    </span>
                </div>
            ) : null}

            {/* Right: Live Preview */}
            {shouldRenderDesktopPreview ? <div
                className={`flex flex-col bg-[#f0faf9] overflow-hidden ${isPublicMode && !isSteps
                ? isPublicEditorFullscreen
                    ? "h-[45%] min-h-0 shrink-0 lg:h-auto lg:w-1/2 lg:flex-none"
                    : "h-[420px] shrink-0 lg:h-auto lg:w-1/2 lg:flex-none"
                : "hidden lg:flex lg:w-1/2 lg:flex-none"
            }`}
                style={documentMode ? { flex: "1 1 auto", minWidth: 0 } : desktopPreviewPaneStyle}
            >
                {/* Fixed header */}
                <div className="shrink-0 flex items-center justify-between px-4 py-2.5 bg-white/95 backdrop-blur border-b border-slate-200">
                    <div className="flex min-w-0 items-center gap-2">
                        <span className="text-xs font-semibold text-slate-600">
                            {documentMode
                                ? null
                                : isSteps ? tr("Klik op een onderdeel om het te bewerken", "Click any part to edit it") : tr("Live preview", "Live preview")}
                        </span>
                        {isCurrentCvEmpty ? (
                            <span className="truncate rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                {tr("Voorbeeldtemplate", "Example template")}
                            </span>
                        ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                        {!isPublicMode && !isMatchPackWorkspace ? (
                            <button
                                type="button"
                                onClick={() => setIsFinalPdfPreviewOpen(true)}
                                className="rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                            >
                                {tr("Definitieve PDF", "Final PDF")}
                            </button>
                        ) : null}
                        {pageCount > 1 && (
                            <div className={`px-2 py-1 text-xs font-semibold rounded-md border ${
                                pageCount > 2
                                    ? "border-amber-300 bg-amber-100 text-amber-900"
                                    : "border-slate-200 bg-slate-100 text-slate-700"
                            }`}>
                                {pageCount} {tr("pagina's", "pages")}
                            </div>
                        )}
                        <div className="bg-slate-900 px-2 py-1 text-xs font-semibold text-white border border-slate-900 rounded-md">
                            Live
                        </div>
                    </div>
                </div>
                <div className="flex min-h-0 flex-1">
                {/* Scrollable preview area */}
                <div
                    ref={desktopPreviewViewportRef}
                    data-live-preview-viewport
                    data-preview-step-scope={isSteps ? "" : undefined}
                    onClick={isSteps && !inlineEditActive ? handlePreviewClick : undefined}
                    className={`relative min-h-0 flex-1 overflow-y-auto p-2 flex justify-center items-start ${isSteps && !inlineEditActive ? PREVIEW_CLICK_TO_EDIT_CLASS : ""}`}
                >
                    {previewHighlightStyle}
                    {documentMode ? (
                        <SectionDragHandles
                            rootRef={desktopPreviewViewportRef}
                            sectionLabel={(sectionId) => getCvSectionLabel(sectionId, uiLanguage)}
                            onReorder={reorderSectionInDocument}
                            locale={appLocale}
                        />
                    ) : null}
                    {inlineEditActive ? (
                        <InlineEditProvider value={inlineEditApi}>
                            {/* lang: the spell checker uses the CV's language, not the browser's. */}
                            <div lang={data.personal.resumeLanguage === "en" ? "en" : "nl"}>
                            <ScaledCvPreview
                                data={previewData}
                                templateId={templateId}
                                colorThemeId={colorThemeId}
                                scale={desktopPreviewScale}
                                pageCount={pageCount}
                                editable
                                pageBreakLabel={(page) => tr(`Pagina ${page}`, `Page ${page}`)}
                                onPageCountChange={handlePageCountChange}
                            />
                            </div>
                        </InlineEditProvider>
                    ) : (
                        <ScaledCvPreview
                            data={previewData}
                            templateId={templateId}
                            colorThemeId={colorThemeId}
                            scale={desktopPreviewScale}
                            pageCount={pageCount}
                            paginated
                            onPageCountChange={handlePageCountChange}
                        />
                    )}
                </div>
                {documentMode ? (
                    <DocumentDesignPanel
                        locale={appLocale}
                        checkPanel={checkPanel("document")}
                        layoutControls={(
                            <LayoutControls
                                layout={data.layout}
                                onChange={setCvLayout}
                                pageCount={pageCount}
                                onFitOnePage={() => void fitOnOnePage()}
                                fitting={isFittingPage}
                                fitFailed={fitPageFailed}
                                locale={appLocale}
                            />
                        )}
                        colorPicker={canChangeWorkspaceDesign ? (
                            <ColorThemePicker
                                templateId={templateId}
                                currentThemeId={colorThemeId}
                                onSelectTheme={handleColorThemeChange}
                                uiLanguage={uiLanguage}
                                disabled={isDesignSaving}
                            />
                        ) : null}
                        templateSelector={canChangeWorkspaceDesign ? (
                            <TemplateGallery
                                compact
                                currentTemplateId={templateId}
                                data={data}
                                onSelectTemplate={handleTemplateChange}
                                uiLanguage={uiLanguage}
                                idPrefix="document-template"
                            />
                        ) : null}
                    />
                ) : null}
                </div>
            </div> : null}

            {isMobilePreviewOpen ? (
                <dialog
                    ref={mobilePreviewDialogRef}
                    data-mobile-preview-dialog
                    className="fixed inset-0 z-[80] m-0 flex h-[100dvh] max-h-none w-full max-w-none flex-col border-0 bg-[#edf7f6] p-0 backdrop:bg-slate-950/35 lg:hidden"
                    aria-labelledby="mobile-preview-title"
                    onCancel={(event) => {
                        event.preventDefault();
                        setIsMobilePreviewOpen(false);
                    }}
                >
                    <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 py-3 shadow-sm">
                        <div className="flex min-w-0 items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setIsMobilePreviewOpen(false)}
                                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-lg font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                aria-label={tr("Sluit voorbeeld", "Close preview")}
                            >
                                <span aria-hidden="true">×</span>
                            </button>
                            <div className="min-w-0">
                                <h2 id="mobile-preview-title" className="truncate text-sm font-bold text-slate-900">
                                    {tr("Live voorbeeld", "Live preview")}
                                </h2>
                                <p className="truncate text-[11px] font-medium text-slate-500">
                                    {isCurrentCvEmpty
                                        ? tr("Voorbeeldtemplate — jouw gegevens verschijnen hier", "Example template — your details will appear here")
                                        : tr("Dit is hoe je CV er nu uitziet", "This is how your CV looks now")}
                                </p>
                            </div>
                        </div>
                        <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-600">
                            {pageCount} {tr("pagina's", "pages")}
                        </span>
                    </header>

                    <div className="min-h-0 flex-1 overflow-auto p-3">
                        <div
                            onClick={isSteps ? (event) => {
                                if (!(event.target as HTMLElement).closest("[data-cv-edit],[data-cv-section]")) return;
                                handlePreviewClick(event);
                                setIsMobilePreviewOpen(false);
                            } : undefined}
                            data-preview-step-scope={isSteps ? "" : undefined}
                            className={`mx-auto w-max rounded-md border border-slate-200 bg-white p-2 shadow-lg ${isSteps ? PREVIEW_CLICK_TO_EDIT_CLASS : ""}`}
                        >
                            <ScaledCvPreview
                                data={previewData}
                                templateId={templateId}
                                colorThemeId={colorThemeId}
                                scale={mobilePreviewScale}
                                pageCount={pageCount}
                                paginated
                                onPageCountChange={handlePageCountChange}
                            />
                        </div>
                    </div>

                    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                        <button
                            type="button"
                            onClick={() => setIsMobilePreviewOpen(false)}
                            className="inline-flex min-h-11 items-center justify-center rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                        >
                            {tr("Terug", "Back")}
                        </button>
                        <div className="flex items-center gap-2">
                            {!isPublicMode && !isMatchPackWorkspace ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsMobilePreviewOpen(false);
                                        setIsFinalPdfPreviewOpen(true);
                                    }}
                                    className="inline-flex min-h-11 items-center justify-center rounded-md border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                >
                                    {tr("Exact voorbeeld", "Final PDF")}
                                </button>
                            ) : null}
                            <button
                                type="button"
                                disabled={isDownloading || !canDownloadWorkspace}
                                onClick={() => {
                                    setIsMobilePreviewOpen(false);
                                    void handleDownload("toolbar");
                                }}
                                className="inline-flex min-h-11 items-center justify-center rounded-md border border-emerald-700 bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                            >
                                {isDownloading ? tr("Bezig…", "Working…") : paidDownloadCtaLabel}
                            </button>
                        </div>
                    </footer>
                </dialog>
            ) : null}

            {writingSelection && aiReviewEnabled && !isPublicMode && !isMatchPackWorkspace && <AiWritingAssistant
                selection={writingSelection} locale={uiLanguage} cvId={id} vacancy={targetVacancy.slice(0, 8000)}
                role={atsTargetRole.trim() || data.personal.title} getData={() => watch() as CVData}
                prepare={async source => (await saveEditorData(source, "manual_save")).success}
                getVersion={saveQueue.getVersion} apply={next => { reset(next); setIsSaved(false); }}
                history={writingHistory} onHistory={setWritingHistory} blocked={saveProblem}
                onClose={() => setWritingSelection(null)}
            />}
            {isFinalPdfPreviewOpen && !isPublicMode && !isMatchPackWorkspace ? (
                <FullCvPreviewDialog
                    cvId={id}
                    data={data}
                    templateId={templateId}
                    colorThemeId={colorThemeId}
                    completionScore={completionScore}
                    isReady={isReadyToDownload}
                    remainingSteps={remainingCoreSteps}
                    isSaved={isSaved}
                    isSaving={!isSaved}
                    isDownloading={isDownloading}
                    pageCount={finalPdfPageCount ?? pageCount}
                    source="desktop_preview_header"
                    uiLanguage={uiLanguage}
                    onClose={() => { setIsFinalPdfPreviewOpen(false); setFinalPdfPageCount(null); }}
                    onContinueEditing={() => { setIsFinalPdfPreviewOpen(false); setFinalPdfPageCount(null); }}
                    onDownload={() => handleDownload("toolbar")}
                    onPageCountChange={setFinalPdfPageCount}
                    onSelectTemplate={handleTemplateChange}
                    onSelectTheme={handleColorThemeChange}
                    downloadLabel={showsDownloadPrice
                        ? tr(`Downloaden · ${cvDownloadPrice.display}`, `Download · ${cvDownloadPrice.displayEn}`)
                        : undefined}
                    priceCopyShort={showsDownloadPrice
                        ? priceCopyExperiment.copy.toolbarCaption ?? undefined
                        : isMatchPackWorkspace ? undefined : tr("Al inbegrepen · je betaalt niet opnieuw", "Included · you won't pay again")}
                    priceCopyLong={showsDownloadPrice
                        ? priceCopyExperiment.copy.previewLine
                        : isMatchPackWorkspace ? undefined : tr("Al inbegrepen · je betaalt niet opnieuw", "Included · you won't pay again")}
                />
            ) : null}

            {handoffState !== 'idle' ? (
                <div role="status" aria-live="polite" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
                    <div className="max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl">
                        {handoffState === 'loading' ? (
                            <>
                                <p className="text-sm font-semibold text-slate-800">{tr("Je cv wordt ingeladen…", "Loading your CV…")}</p>
                                <p className="mt-1 text-xs text-slate-500">{tr("Even geduld, dit duurt meestal enkele seconden.", "One moment, this usually takes a few seconds.")}</p>
                            </>
                        ) : handoffState === 'busy' ? (
                            <>
                                <p className="text-sm font-semibold text-slate-800">{tr("Het is nu even druk", "It is busy right now")}</p>
                                <p className="mt-1 text-xs text-slate-500">
                                    {tr("Je cv is niet verloren: de link blijft nog even geldig. Probeer deze pagina over een uur opnieuw te laden, of begin hier met je cv.", "Your CV is not lost: the link stays valid for a while. Reload this page in an hour, or start your CV here.")}
                                </p>
                                <button type="button" onClick={() => setHandoffState('idle')} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
                                    {tr("Verder in de editor", "Continue in the editor")}
                                </button>
                            </>
                        ) : (
                            <>
                                <p className="text-sm font-semibold text-slate-800">{tr("Deze link is niet meer geldig", "This link is no longer valid")}</p>
                                <p className="mt-1 text-xs text-slate-500">
                                    {tr("De link werkt één keer en 60 minuten. Vraag de assistent om een nieuwe link, of begin hier met je cv.", "The link works once and for 60 minutes. Ask the assistant for a new link, or start your CV here.")}
                                </p>
                                <button type="button" onClick={() => setHandoffState('idle')} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">
                                    {tr("Verder in de editor", "Continue in the editor")}
                                </button>
                            </>
                        )}
                    </div>
                </div>
            ) : null}

            {!isPublicMode ? (
                <EditorFeedbackWidget
                    accountEmail={accountEmail}
                    userName={data.personal.name}
                    uiLanguage={uiLanguage}
                    context={{
                        cvId: id,
                        uiLanguage,
                        templateId,
                        completionScore,
                        pageCount,
                        nextStep: completionState.nextStep?.id || null,
                    }}
                />
            ) : null}

            {/* CV Upload Modal */}
            {showUploader && (
                <CVUploader
                    cvId={id}
                    source={uploaderSource}
                    initialFile={uploaderInitialFile}
                    onParsed={handleCVParsed}
                    onClose={() => {
                        setShowUploader(false);
                        setUploaderInitialFile(null);
                    }}
                    uiLanguage={uiLanguage}
                    endpoint={isPublicMode ? "/api/public/cv/parse" : undefined}
                    allowLegacyDoc
                    maxFileSizeMb={10}
                />
            )}

        </div>
    );

    const editorMarkup = isSteps ? (
        // Without an account the app opens full screen over the page and has no account rail
        // (its links and "Nieuw CV" need an account).
        <div data-clarity-mask="true" className={`flex overflow-hidden bg-[var(--wk-canvas)] ${isPublicSteps ? "fixed inset-0 z-[70] h-[100dvh]" : "h-screen"}`}>
            {/* Only the rail carries the brand wrapper: the CV preview keeps its own fonts and colours. */}
            {!isPublicSteps && <div className="werkcv-brand hidden min-[520px]:flex" style={{ minHeight: 0 }}>
                <NewCvDialogProvider locale={appLocale}>
                    <AppSidebar active="none" email={accountEmail} locale={appLocale} mode="rail" />
                </NewCvDialogProvider>
            </div>}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                {stepsTopBar}
                <SectionStylesProvider value={sectionStyles}>{editorRow}</SectionStylesProvider>
            </div>
        </div>
    ) : editorRow;

    return isPublicEditorFullscreen && typeof document !== "undefined"
        ? createPortal(editorMarkup, document.body)
        : editorMarkup;
}
