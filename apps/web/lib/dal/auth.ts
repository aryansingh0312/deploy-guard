
import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";

import { auth } from "@/auth";

export const getSession = cache(async () => {
  return await auth();
});

export const getCurrentUser = cache(async () => {
  const session = await getSession();

  return session?.user ?? null;
});

export const requireUser = cache(async () => {
  const user = await getCurrentUser();

  if (!user?.id) {
    redirect("/login");
  }

  return user;
});
