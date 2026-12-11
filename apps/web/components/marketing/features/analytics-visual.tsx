"use client";

import { motion, useReducedMotion } from "motion/react";

const assessments = [
  25, 45, 32, 62, 48,
  35, 70, 55, 48, 65,
  72, 60, 80, 52, 75,
];

export function AnalyticsVisual() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="w-full rounded-xl border bg-background/60 p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          CI activity
        </span>

        <span className="font-mono text-xs text-success">
          Demo history
        </span>
      </div>

      <div
        className="mt-5 flex h-28 items-end gap-1.5"
        role="img"
        aria-label="Illustrative CI activity bar chart"
      >
        {assessments.map((value, index) => (
          <motion.div
            key={index}
            initial={
              reduceMotion
                ? false
                : { height: 0 }
            }
            whileInView={{ height: `${value}%` }}
            viewport={{ once: true }}
            transition={{
              delay: reduceMotion ? 0 : index * 0.05,
              duration: reduceMotion ? 0 : 0.6,
            }}
            className={`flex-1 rounded-t-sm ${
              index % 4 === 0
                ? "bg-danger/70"
                : "bg-success/70"
            }`}
          />
        ))}
      </div>

      <div className="mt-4 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>Earlier</span>
        <span>Recent</span>
      </div>
    </div>
  );
}