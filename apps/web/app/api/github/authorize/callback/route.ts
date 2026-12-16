import { handleGitHubCallback } from "@/lib/github/callback";

export function GET(request: Request) {
  return handleGitHubCallback(request, "authorize");
}
