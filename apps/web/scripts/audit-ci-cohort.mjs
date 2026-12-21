// Local operator audit of the controlled public smoke repository. No row exports.
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { Client } from "pg";

config({ path: new URL("../.env", import.meta.url), quiet: true });
const sql = readFileSync(new URL("../../../docs/ci-cohort.sql", import.meta.url), "utf8");

async function audit() {
  const url = new URL(process.env.DATABASE_URL);
  if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.pathname !== "/deployguard") {
    throw new Error("Unexpected development database");
  }
  const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 5000 });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '10s'");
    const scope = await client.query(`
      SELECT r.id, r."workspaceId" FROM "Repository" r
      JOIN "GitHubInstallation" i ON i.id = r."githubInstallationId" AND i."workspaceId" = r."workspaceId"
      WHERE current_database() = 'deployguard' AND i.status = 'ACTIVE' AND NOT r."isPrivate"
        AND lower(r."fullName") = 'aryansingh0312/deploy-guard'
    `);
    if (scope.rowCount !== 1) throw new Error("Expected one active public smoke repository");
    const { workspaceId, id } = scope.rows[0];
    const result = await client.query(sql, [workspaceId, id]);
    await client.query("ROLLBACK");
    console.log(JSON.stringify(result.rows, null, 2));
  } finally {
    await client.end();
  }
}

audit().catch(() => {
  console.error("Cohort audit failed. Check the local development database, schema and public smoke binding.");
  process.exitCode = 1;
});
