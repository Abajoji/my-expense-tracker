"use client";
import Link from "next/link";
import { useState } from "react";
import { MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { emailSchema, passwordSchema, firstError } from "@/lib/validation";
import { siteUrl } from "@/lib/site";
import { Alert, Button, Field, Input } from "@/components/ui";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const em = emailSchema.safeParse(email);
    if (!em.success) return setError(firstError(em.error));
    const pw = passwordSchema.safeParse(password);
    if (!pw.success) return setError(firstError(pw.error));
    if (password !== confirm) return setError("Passwords don't match");
    if (name.trim().length > 80) return setError("Name is too long");
    setLoading(true);
    const { data, error } = await createClient().auth.signUp({
      email: em.data,
      password,
      options: {
        emailRedirectTo: `${siteUrl()}/auth/callback?next=/dashboard`,
        data: { display_name: name.trim() },
      },
    });
    setLoading(false);
    if (error) {
      if (/rate limit/i.test(error.message)) return setError("Our email service is busy right now, so the verification email couldn't be sent. Please try again in about an hour.");
      return setError(error.message);
    }
    // Supabase answers "success" without sending an email when the address already has an account.
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      return setError("This email already has an account, so no new email was sent. Log in instead, or use \u201cForgot password\u201d if you don't remember the password.");
    }
    setSent(true);
  }

  if (sent) {
    return (
      <div className="space-y-3 text-center">
        <MailCheck className="mx-auto size-10 text-accent" />
        <h1 className="text-xl font-semibold">Check your email</h1>
        <p className="text-sm text-muted">We sent a verification link to <b className="text-text">{email}</b>. Open it on any device to activate your account, then log in.</p>
        <Link href="/login" className="inline-block text-sm font-medium text-accent">Back to log in</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <h1 className="text-xl font-semibold">Create your account</h1>
        <p className="text-sm text-muted">Your data is private to you.</p>
      </div>
      <Field label="Display name (optional)">
        <Input autoComplete="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Email">
        <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Password" hint="At least 8 characters, with a letter and a number.">
        <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      </Field>
      <Field label="Confirm password">
        <Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
      </Field>
      {error && <Alert>{error}{/already has an account/.test(error) && <span className="mt-2 flex gap-4"><Link href="/login" className="font-medium underline">Log in</Link><Link href="/forgot-password" className="font-medium underline">Forgot password</Link></span>}</Alert>}
      <Button type="submit" className="w-full" loading={loading}>Create account</Button>
      <p className="text-center text-sm text-muted">
        Already have an account? <Link href="/login" className="font-medium text-accent">Log in</Link>
      </p>
    </form>
  );
}
