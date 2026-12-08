"use client";
import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabaseBrowser } from "@/lib/supabase/client";
import { supabaseConfigured } from "@/lib/supabase/env";

export type SessionState =
  | { status: "loading" }
  | { status: "unconfigured" }
  | { status: "ready"; user: User | null; displayName: string | null };

const nameOf = (u: User | null) => (u?.user_metadata?.display_name as string | undefined)?.trim() || null;

/** Anonymous Supabase session + display name stored in user metadata. */
export function useSession() {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  useEffect(() => {
    if (!supabaseConfigured()) { setState({ status: "unconfigured" }); return; }
    const sb = supabaseBrowser();
    let alive = true;
    sb.auth.getUser().then(({ data }) => {
      if (alive) setState({ status: "ready", user: data.user, displayName: nameOf(data.user) });
    });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => {
      const u = session?.user ?? null;
      setState({ status: "ready", user: u, displayName: nameOf(u) });
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  /** Signs in anonymously if needed and saves the display name. */
  const ensureSignedIn = useCallback(async (displayName: string) => {
    const sb = supabaseBrowser();
    const name = displayName.trim();
    const { data } = await sb.auth.getUser();
    if (!data.user) {
      const { data: d, error } = await sb.auth.signInAnonymously({ options: { data: { display_name: name } } });
      if (error) throw new Error(error.message.includes("Anonymous") ? "Anonymous sign-in is disabled on the server." : error.message);
      setState({ status: "ready", user: d.user, displayName: name });
      return d.user!;
    }
    if (nameOf(data.user) !== name) {
      const { data: d } = await sb.auth.updateUser({ data: { display_name: name } });
      setState({ status: "ready", user: d.user ?? data.user, displayName: name });
    }
    return data.user;
  }, []);

  return { state, ensureSignedIn };
}
