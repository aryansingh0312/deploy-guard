import { FileCode, CircleAlert } from "lucide-react";

const lines = [
  {
    number: 41,
    text: "async function processPayment() {",
    type: "neutral",
  },
  {
    number: 42,
    text: "- await validatePayment();",
    type: "removed",
  },
  {
    number: 42,
    text: "+ await validateAsync();",
    type: "added",
  },
  {
    number: 43,
    text: "+ await updateSchema();",
    type: "added",
  },
  {
    number: 44,
    text: "}",
    type: "neutral",
  },
];

export function CodeDiffVisual() {
  return (
    <div className="w-full overflow-hidden rounded-xl border bg-background/60">
      <div className="flex items-center gap-2 border-b px-3 py-3">
        <FileCode className="size-4 text-muted-foreground" />

        <span className="font-mono text-xs">
          payment.ts
        </span>
      </div>

      <div className="overflow-x-auto py-2 font-mono text-[11px]">
        {lines.map((line, index) => (
          <div
            key={index}
            className={`flex min-w-max gap-3 px-3 py-1.5 ${
              line.type === "added"
                ? "bg-success/10 text-success"
                : line.type === "removed"
                  ? "bg-danger/10 text-danger"
                  : "text-muted-foreground"
            }`}
          >
            <span className="w-5 shrink-0 opacity-50">
              {line.number}
            </span>

            <span className="whitespace-pre">
              {line.text}
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-t bg-warning/5 p-3 text-xs text-warning">
        <CircleAlert className="size-4 shrink-0" />

        Schema change detected
      </div>
    </div>
  );
}