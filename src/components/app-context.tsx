"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTheme } from "next-themes";
import { createClient } from "@/lib/supabase/client";
import type { Category, Profile, UserSettings } from "@/lib/types";
import { formatDate, formatMoney } from "@/lib/format";

interface AppCtx {
  userId: string;
  email: string;
  profile: Profile | null;
  settings: UserSettings;
  categories: Category[];
  loading: boolean;
  money: (n: number, opts?: { compact?: boolean; sign?: boolean }) => string;
  date: (iso: string | null | undefined) => string;
  refreshCategories: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setSettings: (s: UserSettings) => void;
  /** Bumped whenever financial data changes so pages can reload. */
  version: number;
  notifyChange: () => void;
  openAdd: (type?: "expense" | "income") => void;
  closeAdd: () => void;
  addState: { open: boolean; type: "expense" | "income" };
}

const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ userId, email, children }: { userId: string; email: string; children: ReactNode }) {
  const supabase = createClient();
  const { setTheme } = useTheme();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettingsState] = useState<UserSettings>({ user_id: userId, currency: "USD", date_format: "MM/dd/yyyy", theme: "system" });
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [addState, setAddState] = useState<{ open: boolean; type: "expense" | "income" }>({ open: false, type: "expense" });

  const refreshCategories = useCallback(async () => {
    const { data } = await supabase.from("categories").select("*").order("name");
    setCategories((data ?? []) as Category[]);
  }, [supabase]);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.from("profiles").select("id,email,display_name").eq("id", userId).maybeSingle();
    setProfile(data as Profile | null);
  }, [supabase, userId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: s }] = await Promise.all([
        supabase.from("user_settings").select("*").eq("user_id", userId).maybeSingle(),
        refreshCategories(),
        refreshProfile(),
      ]);
      if (cancelled) return;
      if (s) {
        setSettingsState(s as UserSettings);
        setTheme((s as UserSettings).theme);
      } else {
        // Settings row is normally created at signup; create defaults if missing.
        await supabase.from("user_settings").insert({ user_id: userId });
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Multi-device sync: refetch when the app regains focus or comes back online.
  useEffect(() => {
    const bump = () => {
      if (document.visibilityState === "visible") {
        setVersion((v) => v + 1);
        refreshCategories();
      }
    };
    document.addEventListener("visibilitychange", bump);
    window.addEventListener("online", bump);
    return () => {
      document.removeEventListener("visibilitychange", bump);
      window.removeEventListener("online", bump);
    };
  }, [refreshCategories]);

  const value = useMemo<AppCtx>(
    () => ({
      userId,
      email,
      profile,
      settings,
      categories,
      loading,
      money: (n, opts) => formatMoney(n, settings.currency, opts),
      date: (d) => formatDate(d, settings.date_format),
      refreshCategories,
      refreshProfile,
      setSettings: setSettingsState,
      version,
      notifyChange: () => setVersion((v) => v + 1),
      openAdd: (type = "expense") => setAddState({ open: true, type }),
      closeAdd: () => setAddState((s) => ({ ...s, open: false })),
      addState,
    }),
    [userId, email, profile, settings, categories, loading, refreshCategories, refreshProfile, version, addState],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp must be used inside AppProvider");
  return c;
}
