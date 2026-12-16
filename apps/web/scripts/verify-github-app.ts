import "dotenv/config";
import { GitHubApiError, verifyGitHubApp } from "../lib/github/client";

verifyGitHubApp()
  .then(() => console.log("GitHub verified the app signature. App ID and slug match."))
  .catch((error: unknown) => {
    console.error(error instanceof GitHubApiError
      ? error.message
      : "Check the local configuration with pnpm --filter web github:check.");
    process.exitCode = 1;
  });
