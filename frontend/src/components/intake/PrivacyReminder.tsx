"use client";

import React, { useSyncExternalStore } from "react";
import { LockKeyhole } from "lucide-react";
import {
  getPrivacySettingsServerSnapshot,
  loadPrivacySettings,
  subscribeToPrivacySettings,
} from "@/lib/caseSessionStore";

export const PrivacyReminder: React.FC = () => {
  const settings = useSyncExternalStore(
    subscribeToPrivacySettings,
    loadPrivacySettings,
    getPrivacySettingsServerSnapshot
  );

  if (!settings.showPrivacyReminders) {
    return null;
  }

  return (
    <div className="rounded-xl bg-[#E6F3F0]/75 border border-[#005C55]/20 p-4 flex items-start gap-3 text-xs sm:text-sm text-[#57554E]">
      <LockKeyhole className="h-4 w-4 text-[#005C55] flex-shrink-0 mt-0.5" />
      <p className="leading-relaxed">
        <strong className="font-semibold text-[#23221F]">Privacy reminder:</strong>{" "}
        Never submit passwords, PINs, OTPs, or full card/security codes. Tracewise does not need them and will never ask for them.
      </p>
    </div>
  );
};
