import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getSettings, maxUploadBytes } from "@/lib/settings";
import { BUILT_IN_PROFILES, type ProfileKey } from "@/lib/video/profiles";
import { assetDTO } from "@/lib/serializers";
import { PageHeader } from "@/components/layout/app-shell";
import { Optimizer } from "@/components/video/optimizer";

export const metadata: Metadata = { title: "Optimizer" };

export default async function OptimizerPage() {
  const user = await requireUser();
  const [settings, profile, assets] = await Promise.all([
    getSettings(),
    prisma.userProfile.findUnique({ where: { userId: user.id } }),
    prisma.videoAsset.findMany({
      where: { userId: user.id, kind: "ORIGINAL", status: { notIn: ["DELETED", "PENDING_UPLOAD"] } },
      include: { metadata: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  return (
    <>
      <PageHeader title="Optimizer" description="Upload · Analyze · Choose a profile · Process · Download" />
      <Optimizer
        profiles={BUILT_IN_PROFILES}
        maxUploadBytes={maxUploadBytes(settings)}
        maxConcurrentUploads={settings.maxConcurrentUploadsPerUser}
        defaultProfile={(profile?.defaultProfileKey as ProfileKey | null) ?? null}
        initialAssets={assets.map(assetDTO)}
      />
    </>
  );
}
