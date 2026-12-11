import { Hero } from "@/components/marketing/hero";
import { ProductPreview } from "@/components/marketing/product-preview";
import { TechStack } from "@/components/marketing/tech-stack";
import { Features } from "@/components/marketing/features";
import { Workflow } from "@/components/marketing/workflow";
import { CTA } from "@/components/marketing/cta";

export default function Home() {
  return (
    <main>
      <Hero />
      <ProductPreview />
      <TechStack />
      <Features />
      <Workflow />
      <CTA />
    </main>
  );
}