import type { ReactNode } from "react";
import { Suspense } from "react";

import { Navbar } from "@/components/marketing/navbar";
import { Footer } from "@/components/marketing/footer";
import { getCurrentUser } from "@/lib/dal/auth";

async function AuthenticatedNavbar() {
  const user = await getCurrentUser();

  return (
    <Navbar
      user={
        user?.id
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              image: user.image,
            }
          : null
      }
    />
  );
}

export default function MarketingLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <>
      <Suspense fallback={<Navbar user={null} />}>
        <AuthenticatedNavbar />
      </Suspense>

      {children}

      <Footer />
    </>
  );
}