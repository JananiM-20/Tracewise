"use client";

import React, { useSyncExternalStore } from "react";
import Link from "next/link";
import { Info } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  getCasesServerSnapshot,
  getComplaintDraftsServerSnapshot,
  getFollowUpsServerSnapshot,
  getPrivacySettingsServerSnapshot,
  getProtectionProgressServerSnapshot,
  getSavedSupportServerSnapshot,
  loadCases,
  loadComplaintDrafts,
  loadFollowUps,
  loadPrivacySettings,
  loadProtectionProgress,
  loadSavedSupport,
  subscribeToCases,
  subscribeToComplaintDrafts,
  subscribeToFollowUps,
  subscribeToPrivacySettings,
  subscribeToProtectionProgress,
  subscribeToSavedSupport,
} from "@/lib/caseSessionStore";
import { TrustPrivacyView } from "@/components/trust/TrustPrivacyView";

const noopSubscribe = () => () => {};

export default function TrustPrivacyPage() {
  const { configured, user } = useAuth();
  const cases = useSyncExternalStore(
    subscribeToCases,
    loadCases,
    getCasesServerSnapshot
  );
  const followUps = useSyncExternalStore(
    subscribeToFollowUps,
    loadFollowUps,
    getFollowUpsServerSnapshot
  );
  const protectionProgress = useSyncExternalStore(
    subscribeToProtectionProgress,
    loadProtectionProgress,
    getProtectionProgressServerSnapshot
  );
  const savedSupport = useSyncExternalStore(
    subscribeToSavedSupport,
    loadSavedSupport,
    getSavedSupportServerSnapshot
  );
  const complaintDrafts = useSyncExternalStore(
    subscribeToComplaintDrafts,
    loadComplaintDrafts,
    getComplaintDraftsServerSnapshot
  );
  const settings = useSyncExternalStore(
    subscribeToPrivacySettings,
    loadPrivacySettings,
    getPrivacySettingsServerSnapshot
  );
  const loaded = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  return (
    <main className="w-full min-h-[calc(100vh-4rem)] bg-[#FAF8F5]">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="font-ui-mono text-[11px] font-medium uppercase tracking-wider text-[#005C55]">
              Privacy &amp; Data Control
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-normal tracking-tight text-[#23221F]">
              Trust &amp; Privacy Center
            </h1>
            <p className="text-sm sm:text-base text-[#57554E] max-w-2xl leading-relaxed">
              Review what Tracewise stores on this device, export or delete local session records, and understand current security boundaries.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
            <Link
              href="/cases"
              className="inline-flex items-center justify-center px-4 py-2 rounded-md border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] text-xs sm:text-sm font-medium transition-colors"
            >
              My Cases &amp; Reports
            </Link>
            <Link
              href="/follow-ups"
              className="inline-flex items-center justify-center px-4 py-2 rounded-md border border-[#DDD8CE] bg-white hover:bg-[#F4F1EA] text-[#23221F] text-xs sm:text-sm font-medium transition-colors"
            >
              Follow-ups
            </Link>
          </div>
        </header>

        <div className="rounded-xl bg-white border border-[#DDD8CE] px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-[#57554E]">
          <Info className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {configured ? (
              <>
                <strong className="font-semibold text-[#23221F]">
                  Account sync &amp; local browser controls:
                </strong>{" "}
                {user
                  ? "Signed-in account records sync with your private Tracewise account; evidence binaries use private Storage. Controls below export or clear local browser data on this device only."
                  : "Account authentication is available; sign in to sync cases across sessions. Controls below export or delete Tracewise data stored in this browser."}
              </>
            ) : (
              <>
                <strong className="font-semibold text-[#23221F]">
                  Browser-only storage:
                </strong>{" "}
                Backend authentication is not configured in this environment. Exporting or deleting records here affects only Tracewise data in this browser.
              </>
            )}
          </p>
        </div>

        {loaded && (
          <TrustPrivacyView
            cases={cases}
            followUps={followUps}
            protectionProgress={protectionProgress}
            savedSupport={savedSupport}
            complaintDrafts={complaintDrafts}
            settings={settings}
          />
        )}
      </div>
    </main>
  );
}
