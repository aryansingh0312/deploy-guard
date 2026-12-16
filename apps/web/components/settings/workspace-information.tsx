
import {
    Building2,
    ShieldCheck,
    Fingerprint,
    Lock,
} from "lucide-react";

import type {
    WorkspaceSummary,
} from "@/types/workspace";

export function WorkspaceInformation({
    workspace,
}: {
    workspace: WorkspaceSummary;
}) {
    const information = [
        {
            label: "Workspace type",
            value: "Personal",
            icon: Building2,
        },
        {
            label: "Your role",
            value: workspace.role,
            icon: ShieldCheck,
        },
        {
            label: "Workspace ID",
            value: workspace.id,
            icon: Fingerprint,
        },
        {
            label: "Visibility",
            value: "Private",
            icon: Lock,
        },
    ];

    return (
        <section className="rounded-xl border bg-card">
            <div className="border-b p-6">
                <h2 className="font-heading text-lg font-semibold">
                    Workspace information
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                    Details about your current engineering workspace.
                </p>
            </div>

            <div className="divide-y px-6">
                {information.map((item) => (
                    <div
                        key={item.label}
                        className="flex flex-wrap items-center justify-between gap-3 py-4"
                    >
                        <div className="flex items-center gap-3">
                            <item.icon className="size-4 text-muted-foreground" />

                            <span className="text-sm text-muted-foreground">
                                {item.label}
                            </span>
                        </div>

                        <span className="break-all font-mono text-xs font-medium">
                            {item.value}
                        </span>
                    </div>
                ))}
            </div>
        </section>
    );
}
