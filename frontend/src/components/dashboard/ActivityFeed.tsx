import React from "react";
import { Filter, ArrowRight, Mail, KeyRound, Globe, HardDrive } from "lucide-react";
import { ActivityItem } from "@/types/dashboard";

export const ActivityFeed: React.FC = () => {
  const sampleActivities: ActivityItem[] = [
    {
      id: "act-1",
      title: "Email forensic headers parsed for phishing indicators",
      timeAgo: "12 mins ago",
      badge: { label: "EVIDENCE ADDED", variant: "cyan" },
      details: {
        type: "Automated",
        source: "DKIM/SPF signature extraction complete",
      },
    },
    {
      id: "act-2",
      title: "Financial institution fraud disclosure package generated",
      timeAgo: "1 hr ago",
      badge: { label: "REPORT READY", variant: "indigo" },
      details: {
        type: "Manual Review",
        source: "Gen-IV wire intercept response draft",
      },
    },
    {
      id: "act-3",
      title: "OAuth token revocation logged for compromised service account",
      timeAgo: "3 hrs ago",
      badge: { label: "CONTAINMENT", variant: "rose" },
      details: {
        type: "Automated",
        source: "Consent grant expired and removed",
      },
    },
    {
      id: "act-4",
      title: "New suspicious domain payload sample quarantined in sandbox",
      timeAgo: "Yesterday",
      badge: { label: "SAMPLE TEST", variant: "slate" },
      details: {
        type: "Analyst",
        source: "hxxp://secure-auth-verify.cc captured",
      },
    },
  ];

  const getBadgeClass = (variant: ActivityItem["badge"]["variant"]) => {
    switch (variant) {
      case "cyan":
        return "bg-cyan-950/80 text-cyan-300 border-cyan-700/50";
      case "indigo":
        return "bg-blue-950/80 text-blue-300 border-blue-700/50";
      case "rose":
        return "bg-rose-950/80 text-rose-300 border-rose-700/50";
      case "slate":
      default:
        return "bg-slate-800 text-slate-300 border-slate-700";
    }
  };

  const getIcon = (id: string) => {
    switch (id) {
      case "act-1":
        return <Mail className="h-4 w-4 text-cyan-400" />;
      case "act-2":
        return <HardDrive className="h-4 w-4 text-blue-400" />;
      case "act-3":
        return <KeyRound className="h-4 w-4 text-rose-400" />;
      case "act-4":
      default:
        return <Globe className="h-4 w-4 text-slate-400" />;
    }
  };

  return (
    <div className="bg-[#0b1424] rounded-2xl border border-slate-800/90 p-5 flex flex-col justify-between shadow-xl shadow-cyan-950/10">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800/80">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white tracking-tight">
                Recent Incident & Evidence Activity
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                SAMPLE STREAM
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Chronological forensic event audit log
            </p>
          </div>

          <button
            type="button"
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 rounded-lg transition"
          >
            <Filter className="h-3 w-3 text-cyan-400" />
            <span>Filter Logs</span>
          </button>
        </div>

        {/* Activity Items */}
        <div className="divide-y divide-slate-800/60">
          {sampleActivities.map((act) => (
            <div key={act.id} className="py-3.5 flex items-start gap-3.5 group hover:bg-slate-900/30 px-2 rounded-lg transition">
              <div className="p-2 rounded-lg bg-slate-900/90 border border-slate-800 mt-0.5">
                {getIcon(act.id)}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-200 group-hover:text-cyan-300 transition truncate">
                    {act.title}
                  </p>
                  <span
                    className={`text-[9px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${getBadgeClass(
                      act.badge.variant
                    )}`}
                  >
                    {act.badge.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-400">
                  <span className="text-slate-500 font-medium">{act.timeAgo}</span>
                  <span className="text-slate-700">•</span>
                  <span className="font-mono text-cyan-400/90">{act.details.type}</span>
                  <span className="text-slate-700">•</span>
                  <span className="truncate text-slate-400">{act.details.source}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Footer link */}
      <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
        <span className="text-[11px] text-slate-500">
          Displaying 4 illustrative audit records
        </span>
        <button
          type="button"
          className="flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 font-semibold transition"
        >
          <span>View Full Audit Logs</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
