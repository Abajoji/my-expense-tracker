import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AppProvider } from "@/components/app-context";
import { AppShell } from "@/components/app-shell";
import { ToastProvider } from "@/components/toast";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  // getUser() validates the session with Supabase Auth (not just the cookie).
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <ToastProvider>
      <AppProvider userId={user.id} email={user.email ?? ""}>
        <AppShell>{children}</AppShell>
      </AppProvider>
    </ToastProvider>
  );
}
