"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, LogIn, LogOut, Menu, User, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandMark } from "@/components/ui/BrandMark";

interface NavItem {
  label: string;
  href: string;
  fullTitle: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/", fullTitle: "Overview" },
  {
    label: "Discovery",
    href: "/incident-analysis",
    fullTitle: "Incident Discovery & Intelligence",
  },
  {
    label: "Protection",
    href: "/protection",
    fullTitle: "Protection & Recovery",
  },
  {
    label: "Support",
    href: "/support-marketplace",
    fullTitle: "Support Marketplace & Complaint Prep",
  },
  {
    label: "My Cases & Reports",
    href: "/cases",
    fullTitle: "My Cases & Reports",
  },
  {
    label: "Trust & Privacy",
    href: "/trust-privacy",
    fullTitle: "Trust & Privacy Center",
  },
];

export const Header: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const displayName =
    (typeof user?.user_metadata?.full_name === "string" &&
      user.user_metadata.full_name.trim()) ||
    (typeof user?.user_metadata?.name === "string" &&
      user.user_metadata.name.trim()) ||
    user?.email ||
    "Account";

  const handleSignOut = async () => {
    setProfileOpen(false);
    setMobileMenuOpen(false);
    await signOut();
    router.push("/auth/login");
    router.refresh();
  };

  const isActiveRoute = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-sm border-b border-[#DDD8CE] print:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex-shrink-0 focus:outline-none rounded-lg"
          >
            <BrandMark />
          </Link>

          {/* Desktop Navigation */}
          <nav
            aria-label="Primary Navigation"
            className="hidden lg:flex items-center gap-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActiveRoute(item.href);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  title={item.fullTitle}
                  className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#E6F3F0] text-[#004741] font-bold border border-[#BBD9D2]"
                      : "text-[#57554E] hover:text-[#23221F] hover:bg-[#EAE6DD]/60 font-medium border border-transparent"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2 relative">
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notificationsOpen}
                onClick={() => {
                  setNotificationsOpen((prev) => !prev);
                  setProfileOpen(false);
                }}
                className="p-2 rounded-lg text-[#57554E] hover:text-[#23221F] hover:bg-[#EAE6DD]/70 transition-colors cursor-pointer"
              >
                <Bell className="h-4.5 w-4.5" />
              </button>

              {notificationsOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white border border-[#DDD8CE] shadow-md p-4 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-[#EAE6DD]">
                    <span className="text-sm font-semibold text-[#23221F]">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen(false)}
                      className="text-xs font-medium text-[#57554E] hover:text-[#23221F] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <p className="text-xs text-[#57554E] py-4 text-center">
                    No notifications at this time.
                  </p>
                </div>
              )}
            </div>

            {/* Auth Control */}
            {!loading && !user ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/auth/login"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-xs sm:text-sm font-semibold text-[#23221F] transition-colors"
                >
                  <LogIn className="h-3.5 w-3.5 text-[#005C55]" />
                  <span>Sign in</span>
                </Link>
                <Link
                  href="/incident-analysis"
                  className="hidden sm:inline-flex items-center px-3.5 py-1.5 rounded-lg bg-[#005C55] hover:bg-[#004741] text-xs sm:text-sm font-semibold text-white transition-colors"
                >
                  Get started
                </Link>
              </div>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  aria-label="User profile"
                  aria-expanded={profileOpen}
                  onClick={() => {
                    setProfileOpen((prev) => !prev);
                    setNotificationsOpen(false);
                  }}
                  className="flex items-center gap-2 pl-2 pr-2.5 py-1.5 rounded-lg border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] transition-colors cursor-pointer"
                >
                  <span className="h-7 w-7 rounded-full bg-[#E6F3F0] text-[#005C55] flex items-center justify-center">
                    <User className="h-4 w-4" />
                  </span>
                  <span className="hidden sm:inline text-sm font-medium max-w-[160px] truncate">
                    {loading ? "Checking session..." : displayName}
                  </span>
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-64 rounded-xl bg-white border border-[#DDD8CE] shadow-md p-3 z-40 space-y-1.5">
                    <div className="pb-2 border-b border-[#EAE6DD]">
                      <p className="text-sm font-semibold text-[#23221F] truncate">
                        {displayName}
                      </p>
                      {user?.email && (
                        <p className="text-xs text-[#57554E] mt-0.5 truncate">
                          {user.email}
                        </p>
                      )}
                    </div>
                    <Link
                      href="/follow-ups"
                      onClick={() => setProfileOpen(false)}
                      className="block w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#005C55] hover:bg-[#E6F3F0] transition-colors"
                    >
                      Follow-ups
                    </Link>
                    <Link
                      href="/trust-privacy"
                      onClick={() => setProfileOpen(false)}
                      className="block w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#4F645D] hover:bg-[#F4F1EA] transition-colors"
                    >
                      Trust &amp; Privacy Center
                    </Link>
                    {user && (
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="w-full flex items-center gap-1.5 text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#BA1A1A] hover:bg-[#F6ECE6] transition-colors cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setProfileOpen(false)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#57554E] hover:bg-[#F4F1EA] hover:text-[#23221F] transition-colors cursor-pointer"
                    >
                      Close menu
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Mobile Menu Button */}
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-lg text-[#57554E] hover:text-[#23221F] hover:bg-[#EAE6DD]/70 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile Navigation"
            className="lg:hidden py-3 border-t border-[#DDD8CE] space-y-1 bg-[#FAF8F5]"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActiveRoute(item.href);
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#E6F3F0] text-[#004741] font-semibold"
                      : "text-[#57554E] hover:text-[#23221F] hover:bg-[#EAE6DD]/60"
                  }`}
                >
                  {item.fullTitle}
                </Link>
              );
            })}

            <Link
              href="/follow-ups"
              onClick={() => setMobileMenuOpen(false)}
              className={`block px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActiveRoute("/follow-ups")
                  ? "bg-[#E6F3F0] text-[#004741] font-semibold"
                  : "text-[#57554E] hover:text-[#23221F] hover:bg-[#EAE6DD]/60"
              }`}
            >
              Follow-ups
            </Link>

            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#BA1A1A] hover:bg-[#F6ECE6] transition-colors"
              >
                Sign Out ({user.email})
              </button>
            ) : (
              <div className="pt-2 mt-2 border-t border-[#DDD8CE] flex items-center gap-2 px-3">
                <Link
                  href="/auth/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-sm font-semibold text-[#23221F] bg-white border border-[#DDD8CE]"
                >
                  Sign in
                </Link>
                <Link
                  href="/incident-analysis"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3.5 py-2 rounded-lg text-sm font-semibold text-white bg-[#005C55]"
                >
                  Get started
                </Link>
              </div>
            )}
          </nav>
        )}
      </div>
    </header>
  );
};
