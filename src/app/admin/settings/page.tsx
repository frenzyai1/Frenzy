import type { Metadata } from "next";
import { getSettings, SETTING_DESCRIPTIONS } from "@/lib/settings";
import { PageHeader } from "@/components/layout/app-shell";
import { Alert } from "@/components/ui/alert";
import { SettingsForm } from "@/components/admin/settings-form";

export const metadata: Metadata = { title: "Limits & maintenance · Admin" };

export default async function AdminSettingsPage() {
  const settings = await getSettings({ fresh: true });
  return (
    <div className="max-w-4xl">
      <PageHeader title="Limits & maintenance" description="Infrastructure safeguards. Every change is audited and applied within seconds." />
      <Alert tone="info" className="mb-6">
        FRENZY METHOD is free and unlimited: there are no plans, credits or per-account video quotas to configure. These settings only protect infrastructure (bandwidth, disk, CPU) and apply equally to everyone. They are published on the public status page.
      </Alert>
      <SettingsForm initial={settings} descriptions={SETTING_DESCRIPTIONS} />
    </div>
  );
}
