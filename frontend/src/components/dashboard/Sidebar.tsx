import React from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Search,
  Compass,
  FileSearch,
  Headphones,
  ShieldCheck,
  Lock,
  MoreVertical,
} from "lucide-react";

interface SidebarProps {
  activeNav?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeNav = "Overview" }) => {
  const navItems = [
    { label: "Overview", icon: LayoutDashboard, href: "/" },
    { label: "Incident Analysis", icon: Search, href: "/incident-analysis" },
    { label: "Recovery Navigator", icon: Compass, href: "/" },
    { label: "Evidence Intelligence", icon: FileSearch, href: "/" },
    { label: "Support Intelligence", icon: Headphones, href: "/" },
    { label: "Trust & Privacy", icon: ShieldCheck, href: "/" },
  ];

  return (
    <aside className="w-64 flex-shrink-0 bg-[#0b1322] border-r border-slate-800/80 flex flex-col justify-between h-screen sticky top-0">
      {/* Brand & Organization */}
      <div>
        <div className="p-5 border-b border-slate-800/60">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 text-white font-black text-lg group-hover:scale-105 transition">
              X
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-base text-white tracking-wide">CyberX</span>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-400 border border-cyan-800/50">
                  DEMO
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">Incident Operations</p>
            </div>
          </Link>
          <p className="mt-3 text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
            Workspace: Vanguard Financial
          </p>
        </div>

        {/* Navigation Items */}
        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.label === activeNav;
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-all ${
                  isActive
                    ? "bg-[#16253b] text-cyan-400 border border-cyan-500/30 shadow-sm shadow-cyan-500/10 font-semibold"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/40"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? "text-cyan-400" : "text-slate-400 group-hover:text-slate-300"
                  }`}
                />
                <span className="flex-1 text-left">{item.label}</span>
                {isActive && <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Security Enclave Badge & User Profile */}
      <div className="p-3 space-y-3 border-t border-slate-800/60 bg-[#090f1a]/50">
        {/* Hardware Enclave Status Card */}
        <div className="p-2.5 rounded-lg bg-[#0e1a2d] border border-cyan-500/20 flex items-center gap-2.5">
          <div className="p-1.5 rounded bg-cyan-500/10 text-cyan-400">
            <Lock className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold text-cyan-300 uppercase tracking-wider">
                HARDWARE ENCLAVE
              </span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <p className="text-[10px] text-slate-400 truncate">End-to-End Encrypted Vault</p>
          </div>
        </div>

        {/* User Card */}
        <div className="flex items-center justify-between p-2 rounded-lg bg-slate-900/60 border border-slate-800/50">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-slate-700 to-slate-600 flex items-center justify-center text-xs font-semibold text-white border border-slate-600">
              MV
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-200 truncate">Marcus Vance</p>
              <p className="text-[10px] text-slate-400 truncate">Security Operations Lead</p>
            </div>
          </div>
          <button
            type="button"
            title="Options"
            className="text-slate-400 hover:text-slate-200 p-1 rounded hover:bg-slate-800/60 transition"
          >
            <MoreVertical className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
