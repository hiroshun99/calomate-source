import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { authClient, authEnabled } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Btn, Field, controlClass } from "@/components/shokucho/ui";

export const Route = createFileRoute("/login")({ component: LoginPage });

function Splash() {
  return (
    <main className="min-h-dvh bg-bg px-5 pt-16 text-ink">
      <p className="font-display text-3xl">カロメイト</p>
      <p className="mt-2 text-muted">食事とカロリーを記録</p>
    </main>
  );
}

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <Splash />;
  if (user) return <Navigate to="/" />;
  return <LoginForm />;
}

function messageOf(raw: string, mode: "in" | "up") {
  const text = raw.toLowerCase();
  if (text.includes("already") || text.includes("exist")) {
    return "このメールアドレスは登録済みです。ログインしてください";
  }
  if (
    text.includes("password") &&
    (text.includes("short") || text.includes("8") || text.includes("length") || text.includes("least"))
  ) {
    return "パスワードは8文字以上にしてください";
  }
  if (text.includes("invalid") && text.includes("email")) return "メールアドレスの形式を確認してください";
  if (mode === "up") return "登録できませんでした。しばらくしてからもう一度試してください";
  if (text.includes("invalid") || text.includes("credential") || text.includes("password")) {
    return "メールアドレスかパスワードが違います";
  }
  return "ログインできませんでした。しばらくしてからもう一度試してください";
}

function LoginForm() {
  const [mode, setMode] = useState<"in" | "up">("up");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!authEnabled) return;
    setBusy(true);
    setError("");
    try {
      if (password.length < 8) {
        setError("パスワードは8文字以上にしてください");
        return;
      }
      const result =
        mode === "up"
          ? await authClient.signUp.email({
              name: name.trim() || "カロメイト",
              email: email.trim(),
              password,
            })
          : await authClient.signIn.email({
              email: email.trim(),
              password,
              rememberMe: true,
            });
      if (result.error) {
        setError(messageOf(result.error.message || result.error.statusText || "", mode));
        return;
      }
      await authClient.getSession();
      window.location.assign("/");
    } catch (err) {
      setError(messageOf(err instanceof Error ? err.message : "", mode));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg px-5 py-12 text-ink">
      <p className="text-xs tracking-wide text-muted">カロメイト</p>
      <h1 className="mt-3 font-display text-3xl">{mode === "up" ? "アカウント登録" : "ログイン"}</h1>
      <p className="mt-2 text-sm text-muted">このデモの記録は、このアプリを起動している間だけ保存されます。</p>
      <form className="mt-8 flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
        {mode === "up" ? (
          <Field label="名前">
            <input className={controlClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
        ) : null}
        <Field label="メールアドレス">
          <input
            className={controlClass}
            type="email"
            required
            value={email}
            autoComplete="email"
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="パスワード">
          <input
            className={controlClass}
            type="password"
            required
            minLength={8}
            value={password}
            autoComplete={mode === "up" ? "new-password" : "current-password"}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {error ? <p className="text-sm text-warn">{error}</p> : null}
        <Btn type="submit" variant="primary" disabled={busy || !authEnabled}>
          {busy ? "送信中" : mode === "up" ? "登録してはじめる" : "ログイン"}
        </Btn>
        <button
          type="button"
          className="text-sm text-muted"
          onClick={() => {
            setMode(mode === "up" ? "in" : "up");
            setError("");
          }}
        >
          {mode === "up" ? "登録済みの方はログイン" : "はじめての方はアカウント登録"}
        </button>
      </form>
      <p className="mt-8 text-sm text-muted">公開デモです。実際のメールアドレスやパスワードを登録しないでください。</p>
    </main>
  );
}
