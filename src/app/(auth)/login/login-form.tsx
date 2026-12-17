"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { emailSchema } from "@/lib/validation";
import { safeNext } from "@/lib/site";
import { Alert, Button, Field, Input } from "@/components/ui";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(params.get("error") ?? "");
  const [loading, setLoading] = useState(false);
  const notice = params.get("notice");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const em = emailSchema.safeParse(email);
    if (!em.success) return setError("Enter a valid email");
    if (!password) return setError("Enter your password");
    setLoading(true);
    const { error } = await createClient().auth.signInWithPassword({ email: em.data, password });
    setLoading(false);
    if (error) {
      return setError(
        /confirm/i.test(error.message) ? "Please verify your email first. Check your inbox for the link." : "Incorrect email or password.",
      );
    }
    router.replace(safeNext(params.get("next")));
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Welcome back</h1>
        <p className="text-sm text-muted">Log in to your expense tracker.</p>
      </div>
      {notice && <Alert tone="income">{notice}</Alert>}
      <Field label="Email">
        <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Password">
        <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" className="w-full" loading={loading}>Log in</Button>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-muted hover:text-text">Forgot password?</Link>
        <Link href="/signup" className="font-medium text-accent">Create account</Link>
      </div>
    </form>
  );
}
