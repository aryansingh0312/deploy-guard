import { loadEnvConfig } from "@next/env";
import { validateEnvironment } from "../lib/environment";

// Load the same production env files as next start before opening a port.
loadEnvConfig(process.cwd(), false);
validateEnvironment("web");
