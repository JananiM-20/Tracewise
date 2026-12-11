import React from "react";
import Link from "next/link";
import { BrandMark } from "@/components/ui/BrandMark";

export const Footer: React.FC = () => {
  return (
    <footer className="border-t border-[#DDD8CE] bg-[#FAF8F5] print:hidden">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <BrandMark compact />
          <p className="text-xs text-[#57554E]">
            Structured guidance for digital incidents — never guaranteed recovery or automatic filing.
          </p>
        </div>

        <nav
          aria-label="Footer Navigation"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#57554E]"
        >
          <Link href="/#how-it-works" className="hover:text-[#23221F] transition-colors">
            How it works
          </Link>
          <Link href="/#what-it-helps-with" className="hover:text-[#23221F] transition-colors">
            What it helps with
          </Link>
          <Link href="/incident-analysis" className="hover:text-[#23221F] transition-colors">
            Discovery
          </Link>
          <Link href="/cases" className="hover:text-[#23221F] transition-colors">
            My Cases
          </Link>
          <Link href="/trust-privacy" className="hover:text-[#23221F] transition-colors">
            Privacy
          </Link>
          <Link href="/auth/login" className="hover:text-[#005C55] transition-colors">
            Sign in
          </Link>
        </nav>
      </div>
    </footer>
  );
};
