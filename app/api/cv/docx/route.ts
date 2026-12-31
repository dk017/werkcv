import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import type { CVData } from "@/lib/cv";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { getDefaultThemeId } from "@/lib/templates/registry";
import { authorizeCvDocument, CvAuthorizationError } from "@/lib/workspace/cv-authorization";
import { hasCvDownloadAccess } from "@/lib/cv-download-access";
import { generateConsumerCvDOCX } from "@/lib/consumer-docx";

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
  if (!cvId) {
    return NextResponse.json({ error: "cvId is required" }, { status: 400 });
  }

  let cv;
  try {
    const readable = await authorizeCvDocument(user.id, cvId, "read");
    cv = readable.workspace.kind === "matchpack"
      ? await authorizeCvDocument(user.id, cvId, "agency_export")
      : await authorizeCvDocument(user.id, cvId, "personal_download");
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

  try {
    const cvData = cv.data as CVData;
    const docxBuffer = await generateConsumerCvDOCX(
      cvData,
      cv.templateId,
      cv.colorThemeId ?? getDefaultThemeId(cv.templateId),
    );

    void prisma.analyticsEvent
      .create({
        data: {
          event: "docx_generated",
          path: "/api/cv/docx",
          cvId: cv.id,
          properties: {
            templateId: cv.templateId,
            workspaceKind: cv.workspace.kind,
          },
        },
      })
      .catch(() => undefined);

    const name = cvData.personal?.name || "cv";
    const safeName = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, "").trim() || "cv";
    const filename = `${safeName}-cv.docx`;

    return new NextResponse(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("Consumer DOCX generation failed:", error);
    return NextResponse.json(
      { error: "DOCX generation failed", code: "DOCX_ERROR" },
      { status: 500 },
    );
  }
}
