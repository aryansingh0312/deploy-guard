export type RiskLevel = "low" | "medium" | "high";

export interface RiskFinding {
  id: string;
  title: string;
  description: string;
  severity: RiskLevel;
}

export interface RiskTrend {
  date: string;
  score: number;
}

export interface Deployment {
  id: string;
  repository: string;
  branch: string;
  pullRequest: number;
  commitHash: string;

  riskScore: number;
  changedFiles: number;

  findings: RiskFinding[];
  riskTrend: RiskTrend[];

  recommendation: string;
}