
"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "motion/react";

export function PredictiveVisual() {
  const gradientId = useId();
  const reduceMotion = useReducedMotion();

  return (
    <div className="w-full rounded-xl border bg-background/60 p-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            Risk assessment
          </p>

          <div className="mt-2 flex items-baseline gap-1">
            <span className="font-heading text-4xl font-semibold text-danger">
              82
            </span>

            <span className="text-sm text-muted-foreground">
              /100
            </span>
          </div>
        </div>

        <span className="rounded-full border border-danger/20 bg-danger/10 px-3 py-1 text-xs text-danger">
          High risk
        </span>
      </div>

      <svg
        viewBox="0 0 400 120"
        className="mt-5 w-full"
        role="img"
        aria-label="Illustrative rising deployment risk trend"
      >
        <defs>
          <linearGradient
            id={gradientId}
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop
              offset="0%"
              stopColor="var(--primary)"
              stopOpacity="0.25"
            />

            <stop
              offset="100%"
              stopColor="var(--primary)"
              stopOpacity="0"
            />
          </linearGradient>
        </defs>

        {[20, 45, 70, 95].map((y) => (
          <line
            key={y}
            x1="0"
            x2="400"
            y1={y}
            y2={y}
            stroke="var(--border)"
            strokeDasharray="4 4"
          />
        ))}

        <path
          d="M0 95 L40 80 L80 87 L120 60 L160 72 L200 42 L240 55 L280 25 L320 38 L360 18 L400 8 V120 H0 Z"
          fill={`url(#${gradientId})`}
        />

        <motion.path
          d="M0 95 L40 80 L80 87 L120 60 L160 72 L200 42 L240 55 L280 25 L320 38 L360 18 L400 8"
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeLinejoin="round"
          initial={
            reduceMotion
              ? false
              : { pathLength: 0 }
          }
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true }}
          transition={{
            duration: reduceMotion ? 0 : 1.8,
            ease: "easeInOut",
          }}
        />
      </svg>

      <div className="mt-3 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>Previous releases</span>
        <span>Current release</span>
      </div>
    </div>
  );
}
