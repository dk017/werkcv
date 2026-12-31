"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type PublicEditorSectionComponent from "./PublicEditorSection";

const DynamicPublicEditorSection = dynamic(() => import("./PublicEditorSection"), {
  ssr: false,
  loading: () => (
    <section id="public-editor" className="bg-[#f3faf8] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <div
          aria-busy="true"
          className="flex min-h-[520px] items-center justify-center rounded-2xl border border-slate-200 bg-white"
        >
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-emerald-700" />
        </div>
      </div>
    </section>
  ),
});

export default function LazyPublicEditorSection(
  props: ComponentProps<typeof PublicEditorSectionComponent>,
) {
  return <DynamicPublicEditorSection {...props} />;
}
