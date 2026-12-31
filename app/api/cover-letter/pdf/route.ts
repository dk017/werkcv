import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { CVData } from "@/lib/cv";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { getDefaultThemeId } from "@/lib/templates/registry";
import { authorizeCvDocument, CvAuthorizationError } from "@/lib/workspace/cv-authorization";
import { hasCvDownloadAccess } from "@/lib/cv-download-access";
import { getResumeLanguage } from "@/lib/resume-language";
import { generateCoverLetterPdf } from "@/lib/cover-letter-pdf";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await getCurrentUserFromRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required", code: "AUTH_REQUIRED" },
      { status: 401 },
    );
  }

  const cvId = request.nextUrl.searchParams.get("cvId")?.trim();
  const targetRole = request.nextUrl.searchParams.get("role")?.trim().slice(0, 200) || undefined;
  const companyName = request.nextUrl.searchParams.get("company")?.trim().slice(0, 200) || undefined;

  if (!cvId) {
    return NextResponse.json({ error: "cvId is required" }, { status: 400 });
  }

  let cv;
  try {
    cv = await authorizeCvDocument(user.id, cvId, "personal_download");
  } catch (error) {
    const code = error instanceof CvAuthorizationError ? error.code : "CV_NOT_FOUND";
    return NextResponse.json(
      { error: code === "ROLE_FORBIDDEN" ? "You cannot export this document." : "CV not found", code },
      { status: code === "ROLE_FORBIDDEN" ? 403 : 404 },
    );
  }

  if (!(await hasCvDownloadAccess(user.id, cvId, cv.workspace.kind))) {
    return NextResponse.json(
      { error: "Payment required", code: "PAYMENT_REQUIRED" },
      { status: 402 },
    );
  }

  const letterRecord = await prisma.cVDocument.findFirst({
    where: { id: cvId, userId: user.id, agencySubscriptionId: null },
    select: { coverLetter: true },
  });

  const coverLetterText = letterRecord?.coverLetter?.trim() || "";
  if (!coverLetterText) {
    return NextResponse.json(
      { error: "Cover letter is empty", code: "COVER_LETTER_EMPTY" },
      { status: 400 },
    );
  }

  try {
    const cvData = cv.data as CVData;
    const pdfBuffer = await generateCoverLetterPdf({
      cvData,
      templateId: cv.templateId,
      colorThemeId: cv.colorThemeId ?? getDefaultThemeId(cv.templateId),
      coverLetter: coverLetterText,
      targetRole,
      companyName,
    });

    void prisma.analyticsEvent
      .create({
        data: {
          event: "cover_letter_pdf_generated",
          path: "/api/cover-letter/pdf",
          cvId: cv.id,
          properties: {
            templateId: cv.templateId,
          },
        },
      })
      .catch(() => undefined);

    const lang = getResumeLanguage(cvData);
    const name = cvData.personal?.name || "cv";
    const safeName = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "").trim() || "cv";
    const suffix = lang === "en" ? "cover-letter" : "sollicitatiebrief";
    const filename = `${safeName}-${suffix}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("Cover letter PDF generation failed:", error);
    return NextResponse.json(
      { error: "Cover letter PDF generation failed", code: "PDF_ERROR" },
      { status: 500 },
    );
  }
}
