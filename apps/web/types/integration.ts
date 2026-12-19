// Safe for UI consumers. Valid app credentials alone never imply a workspace binding.
export type GitHubIntegrationStatus =
  | { status: "unavailable" }
  | { status: "disconnected" }
  | { status: "suspended" | "revoked"; accountLogin: string }
  | { status: "connected"; accountLogin: string; lastVerifiedAt: Date };
