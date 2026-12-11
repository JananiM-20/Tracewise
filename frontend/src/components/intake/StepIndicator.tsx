import React from "react";
import { Check } from "lucide-react";

interface StepIndicatorProps {
  currentStep: 1 | 2 | 3;
  onStepClick?: (step: 1 | 2 | 3) => void;
}

export const StepIndicator: React.FC<StepIndicatorProps> = ({
  currentStep,
  onStepClick,
}) => {
  const steps = [
    { number: 1 as const, title: "Tell us what happened" },
    { number: 2 as const, title: "A few questions" },
    { number: 3 as const, title: "Review & submit" },
  ];

  return (
    <nav
      aria-label="Incident intake progress"
      className="bg-white rounded-2xl border border-slate-200 shadow-sm px-4 py-3.5 sm:px-6 sm:py-4 mb-8"
    >
      <ol className="flex items-center justify-between gap-2 sm:gap-4">
        {steps.map((step, index) => {
          const isActive = currentStep === step.number;
          const isDone = currentStep > step.number;

          return (
            <li
              key={step.number}
              className="flex items-center flex-1 last:flex-initial"
            >
              <button
                type="button"
                onClick={() => onStepClick && onStepClick(step.number)}
                aria-current={isActive ? "step" : undefined}
                className="flex items-center gap-2.5 text-left group cursor-pointer focus:outline-none"
              >
                <span
                  className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 transition-colors ${
                    isActive
                      ? "bg-[#1E4E79] text-white ring-4 ring-[#EFF6FF]"
                      : isDone
                      ? "bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]"
                      : "bg-slate-100 text-slate-600 border border-slate-200 group-hover:border-slate-300"
                  }`}
                >
                  {isDone ? <Check className="h-4 w-4" /> : step.number}
                </span>

                <span className="hidden sm:block">
                  <span
                    className={`block text-xs uppercase tracking-wider font-semibold ${
                      isActive
                        ? "text-[#1E4E79]"
                        : isDone
                        ? "text-[#0F766E]"
                        : "text-slate-500"
                    }`}
                  >
                    Step {step.number}
                  </span>
                  <span
                    className={`block text-sm font-semibold leading-tight ${
                      isActive
                        ? "text-[#0B1F3A]"
                        : isDone
                        ? "text-[#0B1F3A]"
                        : "text-slate-600"
                    }`}
                  >
                    {step.title}
                  </span>
                </span>
              </button>

              {index < steps.length - 1 && (
                <div
                  className={`hidden sm:block flex-1 h-px mx-4 ${
                    isDone ? "bg-[#99F6E4]" : "bg-slate-200"
                  }`}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};
