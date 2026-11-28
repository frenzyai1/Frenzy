import { json, route } from "@/lib/api";
import { capacitySnapshot } from "@/lib/monitoring";
import { getSettings, maxUploadBytes } from "@/lib/settings";

/** Public, transparent capacity & safeguard information. */
export const GET = route(async () => {
  const [capacity, settings] = await Promise.all([capacitySnapshot(), getSettings()]);
  return json({
    capacity,
    maintenance: { enabled: settings.maintenanceMode, message: settings.maintenanceMessage },
    announcement: settings.announcement || null,
    safeguards: {
      maxUploadBytes: maxUploadBytes(settings),
      maxConcurrentUploadsPerUser: settings.maxConcurrentUploadsPerUser,
      maxActiveJobsPerUser: settings.maxActiveJobsPerUser,
      maxVideoDurationSec: settings.maxVideoDurationSec,
      originalRetentionDays: settings.originalRetentionDays,
      processedRetentionDays: settings.processedRetentionDays,
    },
  });
});
