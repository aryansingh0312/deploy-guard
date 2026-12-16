import "dotenv/config";
import { getGitHubAppConfig } from "../lib/github/config";

try {
  getGitHubAppConfig();
  console.log("GitHub App configuration is valid locally. No API request was made.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "GitHub App configuration failed.");
  process.exitCode = 1;
}
