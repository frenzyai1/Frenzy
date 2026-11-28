import { requireUser } from "@/lib/session";
import { SignOutButton } from "@/components/auth/sign-out-button";

export default async function DashboardPage() {
  const user = await requireUser();
  return (
    <main className="p-8">
      <h1 className="text-silver-bright" data-testid="dash-email">{user.email}</h1>
      <SignOutButton />
    </main>
  );
}
