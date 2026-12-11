import type { Deployment } from "@/types/deployment";

export const mockDeployments: Deployment[] = [
  {
    id: "dep-001",
    repository: "payment-service",
    branch: "main",
    pullRequest: 104,
    commitHash: "8f2a9c1",

    riskScore: 82,
    changedFiles: 24,

    findings: [
      {
        id: "finding-001",
        title: "Database schema modified",
        description:
          "A migration introduces changes to the payment schema.",
        severity: "high",
      },
      {
        id: "finding-002",
        title: "Insufficient integration coverage",
        description:
          "Modified payment logic requires additional tests.",
        severity: "high",
      },
      {
        id: "finding-003",
        title: "Authentication logic changed",
        description:
          "Review token validation and authorization rules.",
        severity: "medium",
      },
      {
        id: "finding-004",
        title: "Dependency version updated",
        description:
          "Verify compatibility with the updated dependency.",
        severity: "low",
      },
    ],

    riskTrend: [
      { date: "Dec 1", score: 22 },
      { date: "Dec 2", score: 35 },
      { date: "Dec 3", score: 28 },
      { date: "Dec 4", score: 48 },
      { date: "Dec 5", score: 42 },
      { date: "Dec 6", score: 64 },
      { date: "Dec 7", score: 82 },
    ],

    recommendation:
      "Review database migration compatibility and integration test coverage before merging.",
  },

  {
    id: "dep-002",
    repository: "auth-service",
    branch: "main",
    pullRequest: 82,
    commitHash: "3c9d2e7",

    riskScore: 48,
    changedFiles: 12,

    findings: [
      {
        id: "finding-005",
        title: "Authentication middleware modified",
        description:
          "Validate the updated authentication flow.",
        severity: "medium",
      },
      {
        id: "finding-006",
        title: "Session handling changed",
        description:
          "Review session expiration behavior.",
        severity: "medium",
      },
    ],

    riskTrend: [
      { date: "Dec 1", score: 18 },
      { date: "Dec 2", score: 24 },
      { date: "Dec 3", score: 20 },
      { date: "Dec 4", score: 32 },
      { date: "Dec 5", score: 28 },
      { date: "Dec 6", score: 40 },
      { date: "Dec 7", score: 48 },
    ],

    recommendation:
      "Verify token validation and session expiration behavior.",
  },

  {
    id: "dep-003",
    repository: "frontend-app",
    branch: "main",
    pullRequest: 216,
    commitHash: "7a4b8f2",

    riskScore: 16,
    changedFiles: 8,

    findings: [
      {
        id: "finding-007",
        title: "UI components modified",
        description:
          "Changes primarily affect presentation logic.",
        severity: "low",
      },
    ],

    riskTrend: [
      { date: "Dec 1", score: 12 },
      { date: "Dec 2", score: 18 },
      { date: "Dec 3", score: 10 },
      { date: "Dec 4", score: 22 },
      { date: "Dec 5", score: 14 },
      { date: "Dec 6", score: 20 },
      { date: "Dec 7", score: 16 },
    ],

    recommendation:
      "Run standard UI regression tests before merging.",
  },
];