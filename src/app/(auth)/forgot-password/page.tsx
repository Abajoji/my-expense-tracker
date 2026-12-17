"use client";
import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { emailSchema } from "@/lib/validation";
import { siteUrl } from "@/lib/site";
import { Alert, Button, Field, Input } from "@/components/ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const em = emailSchema.safeParse(email);
    if (!em.success) return setError("Enter a valid email");
    setLoading(true);
    const { error } = await createClient().auth.resetPasswordForEmail(em.data, {
      redirectTo: `${siteUrl()}/auth/callback?next=/reset-password`,
    });
    setLoading(false);
    if (error && !/rate/i.test(error.message)) return setError(error.message);
    if (error) return setError("Our email service is busy right now, so the reset email couldn't be sent. Please try again in about an hour.");
    setSent(true);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Reset your password</h1>
        <p className="text-sm text-muted">We&apos;ll email you a secure reset link.</p>
      </div>
      {sent ? (
        <Alert tone="income">If an account exists for {email}, a reset link is on its way.</Alert>
      ) : (
        <>
          <Field label="Email">
            <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" className="w-full" loading={loading}>Send reset link</Button>
        </>
      )}
      <p className="text-center text-sm"><Link href="/login" className="text-muted hover:text-text">Back to log in</Link></p>
    </form>
  );
}
