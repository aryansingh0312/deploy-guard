
import {
  siGithub,
  siGithubactions,
  siDocker,
  siPython,
  siPostgresql,
  siNextdotjs,
} from "simple-icons";

import { FadeIn } from "@/components/animations/fade-in";

const technologies = [
  { name: "GitHub", icon: siGithub },
  { name: "GitHub Actions", icon: siGithubactions },
  { name: "Docker", icon: siDocker },
  { name: "Python", icon: siPython },
  { name: "PostgreSQL", icon: siPostgresql },
  { name: "Next.js", icon: siNextdotjs },
];

export function TechStack() {
  return (
    <section className="border-y bg-muted/10 py-12">
      <FadeIn className="mx-auto max-w-7xl px-6">
        <p className="text-center font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Built for the modern engineering stack
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-12 gap-y-8">
          {technologies.map(({ name, icon }) => (
            <div
              key={name}
              className="group flex items-center gap-3 text-muted-foreground transition-colors duration-300 hover:text-foreground"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="size-7 transition-transform duration-300 group-hover:scale-110 motion-reduce:transform-none"
                aria-hidden="true"
              >
                <path d={icon.path} />
              </svg>

              <span className="font-heading text-lg font-semibold tracking-tight">
                {name}
              </span>
            </div>
          ))}
        </div>

        <p className="mt-8 text-center text-xs text-muted-foreground">
          Our planned technology ecosystem
        </p>
      </FadeIn>
    </section>
  );
}
