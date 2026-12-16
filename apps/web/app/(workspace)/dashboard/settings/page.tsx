
import type { Metadata } from "next";
import { Suspense } from "react";

import {
    WorkspaceProfileForm,
} from "@/components/settings/workspace-profile-form";

import {
    WorkspaceInformation,
} from "@/components/settings/workspace-information";

import {
    getCurrentWorkspace,
} from "@/lib/dal/workspaces";

import { hasPermission } from "@/lib/permissions";

import SettingsLoading from "./loading";

export const metadata: Metadata = {
    title: "Settings",
};

async function SettingsContent() {
    const workspace = await getCurrentWorkspace();

    const canEdit = hasPermission(
        workspace.role,
        "workspace:update"
    );

    return (
        <div className="space-y-6">
            <WorkspaceProfileForm
                key={workspace.id}
                workspace={workspace}
                canEdit={canEdit}
            />

            <WorkspaceInformation
                workspace={workspace}
            />
        </div>
    );
}

export default function SettingsPage() {
    return (
        <Suspense fallback={<SettingsLoading />}>
            <SettingsContent />
        </Suspense>
    );
}
