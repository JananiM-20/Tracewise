import React from "react";
import { ExternalLink, Info, PhoneCall } from "lucide-react";
import { SectionEyebrow } from "@/components/ui/EditorialPrimitives";

interface PublicResource {
  id: string;
  title: string;
  description: string;
  href: string;
  authority: string;
}

export const VerifiedResources: React.FC = () => {
  const resources: PublicResource[] = [
    {
      id: "cybercrime-portal",
      title: "National Cyber Crime Reporting Portal",
      description:
        "Official Government of India portal (MHA / I4C) for reporting financial cyber fraud, phishing, identity misuse, online harassment, and cybercrimes.",
      href: "https://cybercrime.gov.in/",
      authority: "cybercrime.gov.in",
    },
    {
      id: "sanchar-saathi",
      title: "Sanchar Saathi — Chakshu (Department of Telecommunications)",
      description:
        "Report suspected fraud calls, SMS, or WhatsApp scam communications, and review mobile numbers registered under your name.",
      href: "https://sancharsaathi.gov.in/",
      authority: "sancharsaathi.gov.in",
    },
    {
      id: "rbi-sachet",
      title: "RBI Sachet Portal",
      description:
        "Reserve Bank of India portal to verify financial entities or lending apps and report unauthorized deposit schemes or digital loan scams.",
      href: "https://sachet.rbi.org.in/",
      authority: "sachet.rbi.org.in",
    },
    {
      id: "rbi-cms",
      title: "RBI Complaint Management System (CMS)",
      description:
        "File escalation complaints against regulated Indian banks, NBFCs, or payment wallets if a fraud grievance remains unresolved.",
      href: "https://cms.rbi.org.in/",
      authority: "cms.rbi.org.in",
    },
    {
      id: "cert-in",
      title: "CERT-In (Indian Computer Emergency Response Team)",
      description:
        "National nodal agency for technical cybersecurity incident reporting, advisories, and vulnerability alerts.",
      href: "https://www.cert-in.org.in/",
      authority: "cert-in.org.in",
    },
  ];

  return (
    <div className="bg-white rounded-xl border border-[#DDD8CE] shadow-[0_1px_2px_rgba(35,34,31,0.04)] p-6 sm:p-7 space-y-5">
      <div className="space-y-1">
        <SectionEyebrow>Official Indian Channels</SectionEyebrow>
        <h3 className="font-editorial text-xl font-semibold text-[#23221F]">
          Official Cybercrime Reporting &amp; Support
        </h3>
        <p className="text-sm text-[#57554E]">
          Verified Government of India portals and helplines for independent reporting.
        </p>
      </div>

      {/* Financial Fraud 1930 Helpline Callout */}
      <div className="rounded-lg bg-[#E6F3F0] border border-[#BBD9D2] p-4 flex items-start gap-3">
        <PhoneCall className="h-5 w-5 text-[#005C55] flex-shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[#23221F]">
              National Cyber Crime Helpline:
            </span>
            <a
              href="tel:1930"
              className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#005C55] text-white font-ui-mono text-xs font-semibold hover:bg-[#004741] transition-colors"
            >
              1930
            </a>
            <span className="font-ui-mono text-[11px] uppercase tracking-wider text-[#004741]">
              24×7 Financial Cyber Fraud
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#23221F] leading-relaxed">
            If money was debited via UPI, card, or net banking, call{" "}
            <strong>1930</strong> promptly and submit details at{" "}
            <a
              href="https://cybercrime.gov.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#005C55] underline underline-offset-2 hover:text-[#004741]"
            >
              cybercrime.gov.in
            </a>{" "}
            so authorities can attempt to trace or freeze funds.
          </p>
        </div>
      </div>

      <div className="divide-y divide-[#EAE6DD]">
        {resources.map((item) => (
          <a
            key={item.id}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-4 group"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold text-[#23221F] group-hover:text-[#005C55] transition-colors">
                  {item.title}
                </span>
                <span className="font-ui-mono text-xs text-[#57554E]">
                  {item.authority}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#57554E] leading-relaxed">
                {item.description}
              </p>
            </div>
            <ExternalLink className="h-4 w-4 text-[#74736A] group-hover:text-[#005C55] flex-shrink-0 mt-1 transition-colors" />
          </a>
        ))}
      </div>

      <div className="rounded-lg bg-[#FAF8F5] border border-[#DDD8CE] p-3.5 flex items-start gap-2.5 text-xs text-[#57554E] leading-relaxed">
        <Info className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
        <p>
          <strong className="font-semibold text-[#23221F]">Notice:</strong>{" "}
          Tracewise helps you organize incident details and find official reporting channels. It does not provide legal advice or submit complaints on your behalf.
        </p>
      </div>
    </div>
  );
};
