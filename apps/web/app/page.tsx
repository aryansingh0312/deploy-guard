import { Navbar } from "@/components/marketing/navbar";
import { Hero } from "@/components/marketing/hero";

export default function Home() {
  return (
    <>
      <Navbar />

      <main>
        <Hero />

        <section
          id="platform"
          className="scroll-mt-24"
        />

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