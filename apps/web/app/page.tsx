import { Navbar } from "@/components/marketing/navbar";
import { Hero } from "@/components/marketing/hero";
import { ProductPreview } from "@/components/marketing/product-preview";
import { TechStack } from "@/components/marketing/tech-stack";
import { Features } from "@/components/marketing/features";
import { Workflow } from "@/components/marketing/workflow";
import { CTA } from "@/components/marketing/cta";
import { Footer } from "@/components/marketing/footer";

export default function Home() {
  return (
    <>
      <Navbar />

      <main>
        <Hero />
        <ProductPreview />
        <TechStack />
        <Features />
        <Workflow />
        <CTA />
      </main>

      <Footer />
    </>
  );
}