import { useMemo } from "react";
import { authClient } from "./client";

export type AppUser = {
  id: string;
  displayName: string | null;
  primaryEmail: string | null;
  profileImageUrl: string | null;
  /** True when this is the sandbox/dev fallback (auth not configured). */
  isDevFallback: boolean;
};

export function useCurrentUserState() {
  const { data, isPending } = authClient.useSession();
  const session = data?.user;
  const user = useMemo<AppUser | null>(() => session ? ({
    id: session.id,
    displayName: session.name ?? null,
    primaryEmail: session.email ?? null,
    profileImageUrl: session.image ?? null,
    isDevFallback: false,
  }) : null, [session]);
  return { user, isPending };
}

/**
 * Convenience view of `useCurrentUserState().user` for display (e.g.
 * `user?.displayName ?? "Guest"`). NOTE: `null` means *loading OR signed out* —
 * for redirects/guards use `useCurrentUserState()` and check `isPending`.
 */
export function useCurrentUser(): AppUser | null {
  return useCurrentUserState().user;
}
