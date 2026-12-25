import "server-only";
import { z } from "zod";
import { getGitHubAppConfig } from "./github/config";
import { mlConfig } from "./services/ml-client";

const required = z.string().trim().min(1);
const shared = z.object({
  DATABASE_URL: z.string().refine(value => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return ["postgres:", "postgresql:"].includes(url.protocol) &&
      !!url.hostname && url.pathname.length > 1;
  }),
});

const web = shared.extend({
  AUTH_URL: z.string().refine(value => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.protocol === "https:" &&
      (value === url.origin || value === url.origin + "/");
  }),
  AUTH_SECRET: required.min(32),
  AUTH_GITHUB_ID: required,
  AUTH_GITHUB_SECRET: required,
  GITHUB_WEBHOOK_SECRET: required,
});

export function validateEnvironment(service: "web" | "worker") {
  const result = (service === "web" ? web : shared).safeParse(process.env);
  // Only report schema field names. Never serialize Zod issues or input values.
  const fields = result.success ? [] : result.error.issues.map(issue => issue.path[0]);
  if (service === "worker") {
    const origin = process.env.DEPLOYGUARD_ML_URL;
    const token = process.env.DEPLOYGUARD_ML_TOKEN;
    if ((origin || token) && !mlConfig.safeParse({ origin, token }).success) {
      fields.push("DEPLOYGUARD_ML_URL", "DEPLOYGUARD_ML_TOKEN");
    }
  }
  if (fields.length) {
    throw new Error(`Invalid ${service} environment: ${fields.join(", ")}`);
  }
  getGitHubAppConfig();
}
