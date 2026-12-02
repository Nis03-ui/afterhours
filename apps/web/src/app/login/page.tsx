import type { Metadata } from "next";
import { AuthForm } from "@/features/auth/auth-form";

export const metadata: Metadata = {
  title: "Sign in | After Hours",
};

export default function LoginPage() {
  return <AuthForm mode="login" />;
}
