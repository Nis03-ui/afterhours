"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api-client";
import { useSession } from "./session-provider";

type AuthFormMode = "login" | "register";

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.name === "SessionConfirmationError") {
    return error.message;
  }
  if (
    error instanceof Error &&
    error.name === "SessionOperationSupersededError"
  ) {
    return error.message;
  }
  return "We couldn't reach After Hours. Check your connection and try again.";
}

export function AuthForm({ mode }: { mode: AuthFormMode }) {
  const router = useRouter();
  const session = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const isRegistration = mode === "register";

  useEffect(() => {
    if (session.state.status === "authenticated") {
      router.replace("/notebook");
    }
  }, [router, session.state.status]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const credentials = { email: email.trim(), password };
      if (isRegistration) {
        const response = await session.register(credentials);
        setSuccessMessage(response.message);
        setPassword("");
      } else {
        await session.login(credentials);
        router.replace("/notebook");
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-12 text-foreground">
      <div className="w-full max-w-[440px]">
        <Link href="/" className="mb-9 inline-flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full border border-accent/50 font-serif text-xl text-accent">
            a
          </span>
          <span>
            <span className="block text-xs font-medium tracking-[0.18em]">
              AFTER HOURS
            </span>
            <span className="mt-1 block text-[10px] tracking-[0.08em] text-white/45">
              A life, considered.
            </span>
          </span>
        </Link>

        <section className="rounded-2xl border border-white/[0.08] bg-surface p-6 shadow-2xl shadow-black/20 sm:p-9">
          <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-accent">
            Your personal space
          </p>
          <h1 className="mt-3 font-serif text-3xl font-normal tracking-tight">
            {isRegistration ? "Begin, thoughtfully." : "Welcome back."}
          </h1>
          <p className="mt-2 text-sm leading-6 text-white/55">
            {isRegistration
              ? "Create an account to make room for what matters."
              : "Sign in to return to your space."}
          </p>

          {session.state.status === "error" && (
            <div
              className="mt-6 rounded-lg border border-amber-200/15 bg-amber-100/[0.04] p-3 text-xs leading-5 text-[#D8C6A7]"
              role="status"
            >
              {session.state.message}{" "}
              <button
                type="button"
                className="underline underline-offset-2"
                onClick={() => void session.refreshSession()}
              >
                Try again
              </button>
            </div>
          )}

          <form className="mt-7 space-y-5" onSubmit={handleSubmit}>
            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-xs text-white/70"
              >
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-11 w-full rounded-lg border border-white/[0.1] bg-[#1D1F23] px-3 text-sm text-foreground outline-none transition-colors placeholder:text-white/30 focus:border-accent/60"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-xs text-white/70"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={passwordVisible ? "text" : "password"}
                  autoComplete={
                    isRegistration ? "new-password" : "current-password"
                  }
                  required
                  minLength={isRegistration ? 12 : 1}
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-11 w-full rounded-lg border border-white/[0.1] bg-[#1D1F23] px-3 pr-16 text-sm text-foreground outline-none transition-colors placeholder:text-white/30 focus:border-accent/60"
                  placeholder={
                    isRegistration
                      ? "At least 12 characters"
                      : "Your password"
                  }
                />
                <button
                  type="button"
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  aria-pressed={passwordVisible}
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  className="absolute inset-y-0 right-3 text-xs text-accent hover:text-[#D2B58B]"
                >
                  {passwordVisible ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {errorMessage && (
              <p
                className="rounded-lg border border-red-300/15 bg-red-200/[0.04] p-3 text-xs leading-5 text-[#E1B7AE]"
                role="alert"
              >
                {errorMessage}
              </p>
            )}
            {successMessage && (
              <p
                className="rounded-lg border border-accent/20 bg-accent/[0.06] p-3 text-xs leading-5 text-[#D2B58B]"
                role="status"
              >
                {successMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={pending}
              className="flex h-11 w-full items-center justify-center rounded-lg bg-accent px-4 text-sm font-medium text-[#1B1B1A] transition-colors hover:bg-[#C8AA7E] disabled:cursor-wait disabled:opacity-60"
            >
              {pending
                ? isRegistration
                  ? "Creating your account..."
                  : "Signing in..."
                : isRegistration
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-white/50">
            {isRegistration ? "Already have an account?" : "New to After Hours?"}{" "}
            <Link
              href={isRegistration ? "/login" : "/register"}
              className="text-accent underline-offset-4 hover:underline"
            >
              {isRegistration ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </section>

        <p className="mt-6 text-center text-[10px] tracking-wide text-white/30">
          A quieter place for your thoughts.
        </p>
      </div>
    </main>
  );
}
