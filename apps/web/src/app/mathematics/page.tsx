"use client";

import "katex/dist/katex.min.css";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { getProtectedRouteDecision } from "@/features/auth/protected-route";
import { useSession } from "@/features/auth/session-provider";
import { MathematicsWorkspace } from "@/features/mathematics/mathematics-workspace";

export default function MathematicsPage() {
  const router = useRouter();
  const session = useSession();
  const decision = getProtectedRouteDecision(session.state);

  useEffect(() => {
    if (decision === "redirect") {
      router.replace("/login");
    }
  }, [decision, router]);

  if (decision === "allow" && session.state.status === "authenticated") {
    return <MathematicsWorkspace userEmail={session.state.user.email} />;
  }

  if (decision === "error" && session.state.status === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-5 text-foreground">
        <section className="max-w-md rounded-xl border border-white/[0.08] bg-surface p-7 text-center">
          <h1 className="font-serif text-2xl">Your mathematics space is not available yet.</h1>
          <p className="mt-3 text-sm leading-6 text-white/55">
            {session.state.message}
          </p>
          <button
            type="button"
            onClick={() => void session.refreshSession()}
            className="mt-6 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-[#1B1B1A]"
          >
            Try again
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 text-foreground">
      <p className="text-sm text-white/55" role="status">
        {decision === "redirect"
          ? "Taking you to sign in..."
          : "Opening your mathematics workspace..."}
      </p>
    </main>
  );
}
