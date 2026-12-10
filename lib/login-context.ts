export type LoginContextKind =
  | "agency"
  | "claim_download"
  | "claim_resume"
  | "translator_upload"
  | "editor_upload"
  | "example"
  | "default";

const EXAMPLE_START_MARKERS = [
  "startSource=example_page",
  "startSource=example_blank_template",
  "startSource=english_example_page",
  "startSource=linkedin_to_cv_tool",
  "startSource=salary_role_page",
] as const;

/**
 * Classify why the visitor arrived at /login so copy matches their actual action
 * (e.g. editor CV upload vs. resume translator upload vs. pre-parsed draft claim).
 */
export function resolveLoginContext(input: {
  next: string;
  nextPath: string;
  entryMethod?: "example" | "upload" | null;
}): LoginContextKind {
  const { next, nextPath, entryMethod } = input;

  if (nextPath === "/agency/account" || nextPath.startsWith("/agency/account/")) {
    return "agency";
  }

  if (nextPath === "/editor/claim") {
    const queryString = next.includes("?") ? next.slice(next.indexOf("?") + 1) : "";
    const params = new URLSearchParams(queryString);
    return params.get("intent") === "download" ? "claim_download" : "claim_resume";
  }

  if (next.includes("resumeUpload=continue")) {
    return "translator_upload";
  }

  if (next.includes("upload=1") || entryMethod === "upload") {
    return "editor_upload";
  }

  if (
    entryMethod === "example" ||
    EXAMPLE_START_MARKERS.some((marker) => next.includes(marker))
  ) {
    return "example";
  }

  return "default";
}

/**
 * Strip spaces, hyphens, or other non-digit characters when a user types or pastes a 6-digit OTP code.
 */
export function sanitizeLoginCodeInput(value: string): string {
  return value.replace(/\D/g, "").slice(0, 6);
}
