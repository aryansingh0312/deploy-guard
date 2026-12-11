export function DependencyVisual() {
  const nodes = [
    { x: 150, y: 30, label: "API", color: "var(--primary)" },
    { x: 55, y: 105, label: "Auth", color: "var(--info)" },
    { x: 245, y: 105, label: "Payment", color: "var(--warning)" },
    { x: 150, y: 180, label: "Database", color: "var(--primary)" },
  ];

  return (
    <div className="w-full rounded-xl border bg-background/60 p-3">
      <svg
        viewBox="0 0 300 220"
        className="w-full"
        role="img"
        aria-label="Example service dependency graph"
      >
        <g
          stroke="var(--muted-foreground)"
          strokeOpacity="0.4"
          strokeWidth="1.5"
          strokeDasharray="5 5"
          fill="none"
        >
          <path d="M150 30 L55 105" />
          <path d="M150 30 L245 105" />
          <path d="M55 105 L150 180" />
          <path d="M245 105 L150 180" />
        </g>

        {nodes.map((node) => (
          <g key={node.label}>
            <rect
              x={node.x - 40}
              y={node.y - 17}
              width="80"
              height="34"
              rx="8"
              fill="var(--card)"
              stroke={node.color}
              strokeOpacity="0.6"
            />

            <text
              x={node.x}
              y={node.y + 4}
              textAnchor="middle"
              fontSize="11"
              fill={node.color}
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>

      <p className="text-center font-mono text-[10px] text-muted-foreground">
        Example service relationships
      </p>
    </div>
  );
}