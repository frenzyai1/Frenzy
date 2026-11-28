import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { getUserJob } from "@/lib/jobs";
import { JobView } from "@/components/video/job-view";

export const metadata: Metadata = { title: "Job" };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const job = await getUserJob(user.id, (await params).id);
  if (!job) notFound();
  return <JobView initial={job} />;
}
