import React from "react";
import { Activity, ExternalLink } from "lucide-react";

export const TelemetryBar: React.FC = () => {
  return (
    <section className="rounded-xl bg-[#0b1424] border border-cyan-500/20 p-3.5 px-5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-lg shadow-cyan-950/20">
      <div className="flex items-center gap-3">
        <div className="h-8 w-8 rounded-lg bg-cyan-950/60 border border-cyan-800/50 flex items-center justify-center text-cyan-400">
          <Activity className="h-4 w-4 animate-pulse" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white tracking-wide">
              Live Threat Telemetry Sync
            </span>
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
            <span className="text-[10px] uppercase font-semibold text-cyan-400/80 bg-cyan-950/60 px-1.5 py-0.5 rounded border border-cyan-900/50">
              SIMULATED FEED
            </span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Cross-referencing IOCs against MITRE ATT&CK framework matrix (v14.1) in near real-time.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4 self-end md:self-auto">
        <div className="text-right">
          <span className="text-[9px] uppercase tracking-wider text-slate-500 block font-semibold">
            TELEMETRY ENGINE
          </span>
          <span className="text-xs font-bold text-emerald-400">Operational</span>
        </div>
        <button
          type="button"
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:text-white bg-[#10223d] hover:bg-[#152e54] border border-cyan-500/30 rounded-lg transition"
        >
          <span>View MITRE Heatmap</span>
          <ExternalLink className="h-3 w-3 text-cyan-400" />
        </button>
      </div>
    </section>
  );
};
