import React from "react";

interface BrandMarkProps {
  className?: string;
  compact?: boolean;
}

export const BrandIcon: React.FC<{ className?: string }> = ({
  className = "h-6 w-6",
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M4.5 7.5H9.5L13 12L9.5 16.5H4.5"
      stroke="#005C55"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M13 12H19.5"
      stroke="#005C55"
      strokeWidth="1.9"
      strokeLinecap="round"
    />
    <circle cx="19.5" cy="12" r="2" fill="#0F766E" />
    <circle cx="4.5" cy="7.5" r="1.4" fill="#4F645D" />
    <circle cx="4.5" cy="16.5" r="1.4" fill="#794225" />
  </svg>
);

export const BrandMark: React.FC<BrandMarkProps> = ({
  className = "",
  compact = false,
}) => (
  <span className={`inline-flex items-center gap-2.5 ${className}`}>
    <span className="h-8 w-8 rounded-lg bg-[#E6F3F0] border border-[#DDD8CE] flex items-center justify-center flex-shrink-0">
      <BrandIcon className="h-5 w-5" />
    </span>
    <span className="flex flex-col leading-none">
      <span className="font-editorial text-lg font-semibold tracking-tight text-[#23221F]">
        Tracewise
      </span>
      {!compact && (
        <span className="font-ui-mono text-[10px] tracking-[0.06em] uppercase text-[#57554E] mt-0.5">
          Incident Clarity
        </span>
      )}
    </span>
  </span>
);
