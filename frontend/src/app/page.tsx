import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  KeyRound,
  LockKeyhole,
  UserCheck,
} from "lucide-react";
import { HeroBanner } from "@/components/dashboard/HeroBanner";
import { WorkflowStages } from "@/components/dashboard/WorkflowStages";
import { VerifiedResources } from "@/components/dashboard/VerifiedResources";
import { EpistemicBadge, SectionEyebrow } from "@/components/ui/EditorialPrimitives";
import { Footer } from "@/components/ui/Footer";

export default function OverviewPage() {
  const situationCards = [
    {
      title: "Online impersonation and identity misuse",
      description:
        "Handle fake social profiles using your photos or name, unwanted KYC use, or unknown accounts contacting friends.",
      icon: UserCheck,
      accent: "bg-[#E6F3F0] text-[#005C55]",
    },
    {
      title: "Financial scams and suspicious transactions",
      description:
        "Organize UPI, card, or bank transfer details quickly, preserve UTR references, and prioritize official 1930 / bank steps.",
      icon: CreditCard,
      accent: "bg-[#F6ECE6] text-[#794225]",
    },
    {
      title: "Account compromise and unauthorised access",
      description:
        "Assess lockout status, changed recovery details, and active-session risk without guessing what happened.",
      icon: KeyRound,
      accent: "bg-[#DCECE9] text-[#4F645D]",
    },
    {
      title: "Online harassment and digital threats",
      description:
        "Document abusive messages, extortion attempts, or doxxing calmly while keeping screenshots and URLs intact.",
      icon: AlertTriangle,
      accent: "bg-[#EAE6DD] text-[#57554E]",
    },
  ];

  const trustPrinciples = [
    {
      title: "Your situation stays under your control",
      detail:
        "Describe things in everyday language, mark answers unknown anytime, and edit or export your own records whenever you choose.",
    },
    {
      title: "Facts, possibilities, and unknowns stay separate",
      detail:
        "Tracewise never silently upgrades suspicions or chat suggestions into confirmed incident facts.",
    },
    {
      title: "Guidance stays practical and honest",
      detail:
        "Assessments use clear qualitative reasoning—no invented recovery probability percentages or simulated claims.",
    },
    {
      title: "Official reporting remains in your hands",
      detail:
        "Prepare a clear formal complaint draft ready for your review, then submit it independently on official portals.",
    },
  ];

  return (
    <main className="w-full bg-[#FAF8F5] text-[#23221F]">
      {/* 1. Hero */}
      <HeroBanner />

      {/* 2. What It Helps With */}
      <section
        id="what-it-helps-with"
        aria-labelledby="what-helps-heading"
        className="border-b border-[#DDD8CE] bg-[#F4F1EA]"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-4 space-y-3">
            <SectionEyebrow>What it helps with</SectionEyebrow>
            <h2
              id="what-helps-heading"
              className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-[#23221F]"
            >
              Focused support when digital incidents feel overwhelming.
            </h2>
            <p className="text-sm text-[#57554E] leading-relaxed">
              Every situation receives tailored clarifying questions, an honest risk assessment, and category-relevant safety steps.
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {situationCards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.title}
                  href="/incident-analysis"
                  className="bg-white rounded-xl border border-[#DDD8CE] p-5 space-y-3 hover:border-[#005C55] transition-colors shadow-[0_1px_2px_rgba(35,34,31,0.04)] group"
                >
                  <div
                    className={`h-9 w-9 rounded-lg ${card.accent} flex items-center justify-center`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-editorial text-base font-semibold text-[#23221F] group-hover:text-[#005C55] transition-colors">
                      {card.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Three-Stage Path */}
      <WorkflowStages />

      {/* 4. Interactive System Preview */}
      <section
        aria-labelledby="preview-heading"
        className="border-b border-[#DDD8CE] bg-[#F4F1EA]"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-7">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <SectionEyebrow>Structured assessment preview</SectionEyebrow>
              <h2
                id="preview-heading"
                className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-[#23221F]"
              >
                Structured assessment beside calm conversation.
              </h2>
            </div>
            <span className="font-ui-mono text-[11px] uppercase tracking-wider text-[#57554E]">
              Illustrative workspace preview
            </span>
          </div>

          <div className="rounded-xl bg-white border border-[#DDD8CE] shadow-[0_2px_6px_rgba(35,34,31,0.05)] overflow-hidden">
            <div className="px-5 py-3 border-b border-[#EAE6DD] bg-[#FAF8F5] flex items-center justify-between text-xs text-[#57554E]">
              <span className="font-ui-mono">Tracewise / Incident Discovery</span>
              <span className="font-ui-mono text-[#005C55]">
                1. Discovery &amp; Intelligence → 2. Incident Report
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#EAE6DD]">
              {/* Preview Left: Conversation */}
              <div className="lg:col-span-5 p-5 space-y-3 bg-[#FAF8F5]/60">
                <div className="rounded-lg bg-white border border-[#DDD8CE] p-3.5 text-xs text-[#23221F] space-y-1">
                  <span className="font-ui-mono text-[10px] uppercase text-[#005C55]">
                    Tracewise
                  </span>
                  <p className="text-[#57554E]">
                    Describe what happened in your own words. You can mark any uncertain detail as “I don&apos;t know”.
                  </p>
                </div>
                <div className="rounded-lg bg-[#EAE6DD]/70 border border-[#DDD8CE] p-3.5 text-xs text-[#23221F] space-y-1">
                  <span className="font-ui-mono text-[10px] uppercase text-[#57554E]">
                    Your account
                  </span>
                  <p>
                    “Someone created a fake Instagram profile using my photo and started messaging people I know.”
                  </p>
                </div>
                <div className="rounded-lg bg-white border border-[#DDD8CE] px-3.5 py-2.5 flex items-center justify-between text-xs text-[#74736A]">
                  <span>Share an answer or clarify a detail...</span>
                  <span className="px-2.5 py-1 rounded bg-[#005C55] text-white font-semibold text-[11px]">
                    Share
                  </span>
                </div>
              </div>

              {/* Preview Right: Epistemic Assessment */}
              <div className="lg:col-span-7 p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="border-t-2 border-t-[#005C55] pt-2.5 space-y-1.5">
                    <EpistemicBadge kind="confirmed">Confirmed facts</EpistemicBadge>
                    <p className="text-xs text-[#23221F]">
                      Instagram impersonation profile reported using your photo.
                    </p>
                  </div>
                  <div className="border-t-2 border-t-[#794225] pt-2.5 space-y-1.5">
                    <EpistemicBadge kind="possibility">Possibilities</EpistemicBadge>
                    <p className="text-xs text-[#57554E]">
                      Public profile details may have been reused without account compromise.
                    </p>
                  </div>
                  <div className="border-t-2 border-t-[#74736A] pt-2.5 space-y-1.5">
                    <EpistemicBadge kind="unknown">Unknowns</EpistemicBadge>
                    <p className="text-xs text-[#57554E]">
                      Exact profile URL, first-noticed date, and whether money was asked.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#FAF8F5] border border-[#DDD8CE] p-3.5 space-y-2">
                  <span className="font-ui-mono text-[10px] uppercase tracking-wider text-[#4F645D] block">
                    Prioritized next steps
                  </span>
                  <div className="space-y-1.5 text-xs text-[#23221F]">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#005C55] flex-shrink-0" />
                      <span>Save exact profile URL, username, and uncropped screenshots first</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#4F645D] flex-shrink-0" />
                      <span>Submit an impersonation report inside the Instagram app</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Built on Trust & Verified Indian Resources */}
      <section
        id="immediate-guidance"
        className="border-b border-[#DDD8CE] bg-[#FAF8F5]"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-2">
              <SectionEyebrow>Built on trust</SectionEyebrow>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-[#23221F]">
                Honest guidance built around your agency.
              </h2>
              <p className="text-sm text-[#57554E] leading-relaxed">
                Never submit passwords, PINs, OTPs, or full card codes anywhere inside Tracewise.
              </p>
            </div>

            <ul className="divide-y divide-[#DDD8CE] border-t border-b border-[#DDD8CE]">
              {trustPrinciples.map((item) => (
                <li key={item.title} className="py-4 flex items-start gap-3">
                  <LockKeyhole className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-1" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#23221F]">
                      {item.title}
                    </p>
                    <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-7">
            <VerifiedResources />
          </div>
        </div>
      </section>

      {/* 6. Final CTA Band */}
      <section className="bg-[#F4F1EA] border-b border-[#DDD8CE]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#23221F]">
              You don&apos;t have to figure it all out at once.
            </h2>
            <p className="text-sm text-[#57554E]">
              Begin at your own pace with structured questions, clear next steps, and private record-keeping.
            </p>
          </div>
          <Link
            href="/incident-analysis"
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#005C55] hover:bg-[#004741] text-white font-semibold text-sm transition-colors flex-shrink-0"
          >
            <span>Get started</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}
