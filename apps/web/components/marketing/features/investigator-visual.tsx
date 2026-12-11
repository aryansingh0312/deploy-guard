"use client";

import { motion, useReducedMotion } from "motion/react";
import {
  CheckCircle,
  CircleAlert,
  Sparkles,
} from "lucide-react";

const steps = [
  {
    title: "Inspect code changes",
    icon: CheckCircle,
    color: "text-success",
    status: "Complete",
  },
  {
    title: "Analyze dependencies",
    icon: CheckCircle,
    color: "text-success",
    status: "Complete",
  },
  {
    title: "Evaluate migration risk",
    icon: CircleAlert,
    color: "text-warning",
    status: "Review",
  },
  {
    title: "Generate recommendation",
    icon: Sparkles,
    color: "text-primary",
    status: "Complete",
  },
];

export function InvestigatorVisual() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="w-full space-y-2">
      {steps.map((step, index) => (
        <motion.div
          key={step.title}
          initial={
            reduceMotion
              ? false
              : { opacity: 0, x: -12 }
          }
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{
            delay: reduceMotion ? 0 : index * 0.2,
            duration: reduceMotion ? 0 : 0.4,
          }}
          className="flex items-center gap-3 rounded-lg border bg-background/60 p-3"
        >
          <step.icon
            className={`size-4 shrink-0 ${step.color}`}
          />

          <span className="flex-1 text-xs font-medium">
            {step.title}
          </span>

          <span className={`font-mono text-[10px] ${step.color}`}>
            {step.status}
          </span>
        </motion.div>
      ))}
    </div>
  );
}