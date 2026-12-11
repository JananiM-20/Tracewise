import React from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { SectionEyebrow } from "@/components/ui/EditorialPrimitives";

export const HeroBanner: React.FC = () => {
  return (
    <section className="border-b border-[#DDD8CE] bg-[#FAF8F5]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left Editorial Hero */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E6F3F0] border border-[#BBD9D2] text-[#004741]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#005C55]" />
            <span className="font-ui-mono text-[11px] font-medium uppercase tracking-[0.08em]">
              Calm Incident Response
            </span>
          </div>

          <div className="space-y-4">
            <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[2.85rem] font-semibold tracking-tight text-[#23221F] leading-[1.12]">
              When something goes wrong online, know what to do next.
            </h1>
            <p className="text-base sm:text-lg text-[#57554E] leading-relaxed max-w-2xl">
              Understand what happened, separate confirmed facts from unknowns, and organize practical recovery steps at your own pace—without jargon, guessing, or pressure.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 pt-1">
            <Link
              href="/incident-analysis"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#005C55] hover:bg-[#004741] active:bg-[#003934] text-white font-semibold text-sm sm:text-base transition-colors"
            >
              <span>Explain what happened</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <a
              href="#what-it-helps-with"
              className="inline-flex items-center justify-center px-5 py-3 rounded-lg border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] font-medium text-sm transition-colors"
            >
              Explore how it works
            </a>
          </div>
        </div>

        {/* Right Structured Epistemic Diagram (Matches Stitch Reference #1) */}
        <div className="lg:col-span-5">
          <div className="rounded-xl bg-[#F4F1EA] border border-[#DDD8CE] p-5 sm:p-6 shadow-[0_1px_3px_rgba(35,34,31,0.05)] space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-white border border-[#DDD8CE] p-3.5 space-y-1">
                <SectionEyebrow>Direct input</SectionEyebrow>
                <p className="text-sm font-semibold text-[#23221F]">
                  Confirmed facts
                </p>
                <p className="text-xs text-[#57554E]">
                  Events &amp; details you verified
                </p>
              </div>
              <div className="rounded-lg bg-white border border-[#DDD8CE] p-3.5 space-y-1">
                <SectionEyebrow className="text-[#794225]">Kept distinct</SectionEyebrow>
                <p className="text-sm font-semibold text-[#23221F]">
                  Suspected &amp; unknown
                </p>
                <p className="text-xs text-[#57554E]">
                  Never promoted silently
                </p>
              </div>
            </div>

            {/* Flow Indicator */}
            <div className="flex justify-center py-0.5" aria-hidden="true">
              <div className="flex flex-col items-center">
                <div className="h-3 w-px bg-[#BBD9D2]" />
                <div className="h-2 w-2 rounded-full bg-[#005C55]" />
              </div>
            </div>

            {/* Working Understanding Callout */}
            <div className="rounded-lg bg-white border border-[#005C55] p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-ui-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#005C55]">
                  Working understanding
                </span>
                <span className="h-2 w-2 rounded-full bg-[#0F766E]" />
              </div>
              <p className="text-xs sm:text-sm text-[#23221F] leading-relaxed">
                Tracewise organizes your account beside structured facts, calm priorities, and evidence-ready records.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              {[
                { num: "01", label: "Clarify facts" },
                { num: "02", label: "Prioritise risk" },
                { num: "03", label: "Organise proof" },
              ].map((s) => (
                <div
                  key={s.num}
                  className="rounded-lg bg-white/80 border border-[#DDD8CE] px-3 py-2 text-center"
                >
                  <span className="font-ui-mono text-[10px] text-[#4F645D] block">
                    {s.num}
                  </span>
                  <span className="text-xs font-semibold text-[#23221F]">
                    {s.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
