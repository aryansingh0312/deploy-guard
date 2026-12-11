import type { RiskLevel } from "@/types/deployment";

export function getRiskLevel(score: number): RiskLevel {
  if (score >= 70) {
    return "high";
  }

  if (score >= 35) {
    return "medium";
  }

  return "low";
}

export const riskStyles: Record<RiskLevel, string> = {
  low: "text-success",
  medium: "text-warning",
  high: "text-danger",
};