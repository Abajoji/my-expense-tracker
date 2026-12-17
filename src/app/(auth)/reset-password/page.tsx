"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { passwordSchema, firstError } from "@/lib/validation";
import { Alert, Button, Field, Input, Spinner } from "@/components/ui";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<"checking" | "ok" | "no">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setReady(data.user ? "ok" : "no"));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const pw = passwordSchema.safeParse(password);
    if (!pw.success) return setError(firstError(pw.error));
    if (password !== confirm) return setError("Passwords don't match");
    setLoading(true);
    const { error } = await createClient().auth.updateUser({ password });
    setLoading(false);
    if (error) return setError(error.message);
    router.replace("/dashboard");
    router.refresh();
  }

  if (ready === "checking") return <div className="flex justify-center py-8"><Spinner /></div>;
  if (ready === "no")
    return (
      <div className="space-y-3">
        <h1 className="text-xl font-semibold">Link expired</h1>
        <p className="text-sm text-muted">This reset link is invalid or has expired. Request a new one.</p>
        <Button onClick={() => router.push("/forgot-password")} className="w-full">Request new link</Button>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Choose a new password</h1>
      </div>
      <Field label="New password" hint="At least 8 characters, with a letter and a number.">
        <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="Confirm new password">
        <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" className="w-full" loading={loading}>Update password</Button>
    </form>
  );
}
