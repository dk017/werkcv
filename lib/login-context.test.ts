import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveLoginContext, sanitizeLoginCodeInput } from "./login-context";

test("resolveLoginContext separates editor CV upload from resume translator upload", () => {
  assert.equal(
    resolveLoginContext({
      next: "/editor?template=professional&startSource=home_upload&upload=1",
      nextPath: "/editor",
    }),
    "editor_upload",
  );

  assert.equal(
    resolveLoginContext({
      next: "/en/editor?template=professional&startSource=en_role_example_upload_data-engineer&upload=1",
      nextPath: "/en/editor",
      entryMethod: "upload",
    }),
    "editor_upload",
  );

  assert.equal(
    resolveLoginContext({
      next: "/en/guides/translate-resume-to-dutch-format?resumeUpload=continue#resume-translator",
      nextPath: "/en/guides/translate-resume-to-dutch-format",
    }),
    "translator_upload",
  );
});

test("resolveLoginContext distinguishes pre-parsed upload claim vs download claim", () => {
  assert.equal(
    resolveLoginContext({
      next: "/editor/claim?draftId=draft_1234567890abcdef&flow=consumer&intent=resume",
      nextPath: "/editor/claim",
    }),
    "claim_resume",
  );

  assert.equal(
    resolveLoginContext({
      next: "/editor/claim?draftId=draft_1234567890abcdef&flow=consumer",
      nextPath: "/editor/claim",
    }),
    "claim_resume",
  );

  assert.equal(
    resolveLoginContext({
      next: "/editor/claim?draftId=draft_1234567890abcdef&flow=consumer&intent=download",
      nextPath: "/editor/claim",
    }),
    "claim_download",
  );
});

test("resolveLoginContext handles agency, example, and default editor starts", () => {
  assert.equal(
    resolveLoginContext({
      next: "/agency/account/matchpacks",
      nextPath: "/agency/account/matchpacks",
    }),
    "agency",
  );

  assert.equal(
    resolveLoginContext({
      next: "/editor?template=modern&startSource=linkedin_to_cv_tool",
      nextPath: "/editor",
    }),
    "example",
  );

  assert.equal(
    resolveLoginContext({
      next: "/en/editor?template=modern&startSource=en_role_example_data-engineer",
      nextPath: "/en/editor",
      entryMethod: "example",
    }),
    "example",
  );

  assert.equal(
    resolveLoginContext({
      next: "/editor?template=professional&startSource=home_hero_primary",
      nextPath: "/editor",
    }),
    "default",
  );
});

test("sanitizeLoginCodeInput strips spaces, hyphens, and extra characters cleanly", () => {
  assert.equal(sanitizeLoginCodeInput(" 123 456 "), "123456");
  assert.equal(sanitizeLoginCodeInput("12-34-56"), "123456");
  assert.equal(sanitizeLoginCodeInput("code: 987654321"), "987654");
  assert.equal(sanitizeLoginCodeInput("abc"), "");
});
