import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { App } from "@/components/shokucho/app";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const [ready, setReady] = useState(false);
  const { user, isPending } = useCurrentUserState();
  useEffect(() => setReady(true), []);
  if (!ready || isPending) {
    return (
      <main className="min-h-dvh bg-bg px-5 pt-16 text-ink">
        <p className="font-display text-3xl">カロメイト</p>
        <p className="mt-2 text-muted">食事とカロリーを記録</p>
      </main>
    );
  }
  if (!user) return <RedirectToSignIn />;
  return <App />;
}
