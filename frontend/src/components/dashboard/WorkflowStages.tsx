import React from "react";
import { SectionEyebrow } from "@/components/ui/EditorialPrimitives";

export const WorkflowStages: React.FC = () => {
  const steps = [
    {
      step: "01",
      ruleColor: "border-t-[#005C55]",
      title: "Explain what happened",
      description:
        "Start in your own words without needing legal or technical terms. Share only what feels comfortable while skipping or marking anything unsure.",
    },
    {
      step: "02",
      ruleColor: "border-t-[#4F645D]",
      title: "Understand the situation and prioritise risks",
      description:
        "See your confirmed facts, possible risks, and open questions side by side—clearly separated so nothing unverified is treated as fact.",
    },
    {
      step: "03",
      ruleColor: "border-t-[#794225]",
      title: "Get practical next steps and organise your information",
      description:
        "Review tailored containment actions, preserve evidence carefully, and prepare a formal complaint draft ready for your independent review.",
    },
  ];

  return (
    <section
      id="how-it-works"
      aria-labelledby="how-it-works-heading"
      className="border-b border-[#DDD8CE] bg-[#FAF8F5]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-8">
        <div className="space-y-2 max-w-2xl">
          <SectionEyebrow>How it works</SectionEyebrow>
          <h2
            id="how-it-works-heading"
            className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-[#23221F]"
          >
            A measured three-stage path from confusion to clarity.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {steps.map((item) => (
            <div
              key={item.step}
              className={`border-t-2 ${item.ruleColor} pt-5 space-y-2.5`}
            >
              <span className="font-ui-mono text-xs font-medium text-[#57554E] block">
                STAGE {item.step}
              </span>
              <h3 className="font-editorial text-lg font-semibold text-[#23221F]">
                {item.title}
              </h3>
              <p className="text-sm text-[#57554E] leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
