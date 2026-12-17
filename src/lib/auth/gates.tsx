import { Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "./client";

export function RedirectToSignIn() {
  return <Navigate to="/login" />;
}

export function UserButton() {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function leave() {
    setBusy(true);
    try {
      const result = await authClient.signOut();
      if (result.error) setFailed(true);
      else window.location.assign("/");
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="morph-btn border border-line px-3 py-2" disabled={busy} onClick={() => void leave()}>
        Sign out
      </button>
      {failed ? <p role="status">ログアウトできませんでした。もう一度お試しください。</p> : null}
    </>
  );
}
