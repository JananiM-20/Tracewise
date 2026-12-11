import React from "react";

export const SectionEyebrow: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = "" }) => (
  <span
    className={`font-ui-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[#4F645D] block ${className}`}
  >
    {children}
  </span>
);

export const EpistemicBadge: React.FC<{
  kind: "confirmed" | "possibility" | "unknown" | "neutral";
  children: React.ReactNode;
  className?: string;
}> = ({ kind, children, className = "" }) => {
  const styles =
    kind === "confirmed"
      ? "bg-[#E6F3F0] text-[#004741] border-[#BBD9D2]"
      : kind === "possibility"
      ? "bg-[#F6ECE6] text-[#794225] border-[#E4CEC1]"
      : kind === "unknown"
      ? "bg-[#EAE6DD] text-[#57554E] border-[#DDD8CE]"
      : "bg-[#F4F1EA] text-[#23221F] border-[#DDD8CE]";

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles} ${className}`}
    >
      {children}
    </span>
  );
};

export const TW_BUTTON_PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-[#005C55] hover:bg-[#004741] active:bg-[#003934] text-white font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed";

export const TW_BUTTON_SECONDARY =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-white hover:bg-[#F4F1EA] text-[#23221F] border border-[#DDD8CE] font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed";

export const TW_INPUT_BASE =
  "w-full rounded-lg bg-[#FAF8F5] border border-[#DDD8CE] focus:bg-white focus:border-[#005C55] focus:ring-2 focus:ring-[#005C55]/15 px-3.5 py-2.5 text-sm text-[#23221F] placeholder:text-[#74736A] outline-none transition";

export const TW_CARD_SURFACE =
  "bg-white rounded-xl border border-[#DDD8CE] shadow-[0_1px_2px_rgba(35,34,31,0.04)]";
