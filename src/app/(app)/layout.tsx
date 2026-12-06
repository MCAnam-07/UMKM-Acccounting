import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getSessionUser } from "@/lib/auth/session";
import { getRuntimeBackendInfo } from "@/lib/env";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  const backend = getRuntimeBackendInfo();

  return (
    <AppShell user={user} backend={backend}>
      {children}
    </AppShell>
  );
}
