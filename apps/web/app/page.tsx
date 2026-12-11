import { Navbar } from "@/components/marketing/navbar";
import { Hero } from "@/components/marketing/hero";
import { ProductPreview } from "@/components/marketing/product-preview";

export default function Home() {
  return (
    <>
      <Navbar />

      <main>
        <Hero />

        <ProductPreview />

        <section
          id="features"
          className="scroll-mt-24"
        />

        <section
          id="how-it-works"
          className="scroll-mt-24"
        />
      </main>
    </>
  );
}