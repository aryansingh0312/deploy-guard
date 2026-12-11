import { Navbar } from "@/components/marketing/navbar";
import { Hero } from "@/components/marketing/hero";
import { ProductPreview } from "@/components/marketing/product-preview";
import { TechStack } from "@/components/marketing/tech-stack";
import { Features } from "@/components/marketing/features";

export default function Home() {
  return (
    <>
      <Navbar />

      <main>
        <Hero />

        <ProductPreview />

        <TechStack />

        <Features />

        <section
          id="how-it-works"
          className="scroll-mt-24"
        />
      </main>
    </>
  );
}