
import "dotenv/config";

import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured");
}

const adapter = new PrismaPg({
  connectionString,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Seeding DeployGuard database...");

  const user = await prisma.user.upsert({
    where: {
      email: "developer@example.com",
    },
    update: {},
    create: {
      name: "Demo Developer",
      email: "developer@example.com",
    },
  });

  const workspace = await prisma.workspace.upsert({
    where: {
      slug: "demo-workspace",
    },
    update: {},
    create: {
      name: "Demo Workspace",
      slug: "demo-workspace",
    },
  });

  await prisma.membership.upsert({
    where: {
      userId_workspaceId: {
        userId: user.id,
        workspaceId: workspace.id,
      },
    },
    update: {},
    create: {
      userId: user.id,
      workspaceId: workspace.id,
      role: "OWNER",
    },
  });

  const repositories = [
    {
      githubId: "demo-1001",
      name: "payment-service",
      fullName: "demo/payment-service",
      description: "Payment processing backend",
    },
    {
      githubId: "demo-1002",
      name: "auth-service",
      fullName: "demo/auth-service",
      description: "Authentication and authorization",
    },
    {
      githubId: "demo-1003",
      name: "frontend-app",
      fullName: "demo/frontend-app",
      description: "Customer-facing web application",
    },
  ];

  for (const repository of repositories) {
    await prisma.repository.upsert({
      where: {
        workspaceId_githubId: {
          workspaceId: workspace.id,
          githubId: repository.githubId,
        },
      },
      update: {},
      create: {
        ...repository,
        workspaceId: workspace.id,
        defaultBranch: "main",
        isPrivate: false,
      },
    });
  }

  console.log("Database seeded successfully.");
  console.log("User:", user.name);
  console.log("Workspace:", workspace.name);
  console.log("Repositories:", repositories.length);
}

main()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
