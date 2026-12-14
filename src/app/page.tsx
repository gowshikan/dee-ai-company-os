
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      router.replace("/dashboard");
    } catch (err: unknown) {
      const firebaseError = err as { code?: string; message?: string };
      setError(
        `${firebaseError.code || "Login failed"}: ${
          firebaseError.message || "Please check your credentials."
        }`
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050A07] p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#00FF7F]/20 bg-[#0D1811] p-8">
        <div className="mb-8">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#00FF7F] text-xl font-bold text-black">
            D
          </div>
          <h1 className="text-3xl font-bold text-white">DEE AI</h1>
          <p className="mt-2 text-sm text-gray-400">
            Autonomous Business OS
          </p>
        </div>

        <h2 className="mb-2 text-xl font-semibold text-white">
          Owner Login
        </h2>
        <p className="mb-6 text-sm text-gray-400">
          Sign in to your Business Command Center.
        </p>

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="mb-2 block text-sm text-gray-300">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              className="w-full rounded-lg border border-white/10 bg-black/30 p-3 text-white outline-none focus:border-[#00FF7F]"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm text-gray-300">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-lg border border-white/10 bg-black/30 p-3 text-white outline-none focus:border-[#00FF7F]"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#00FF7F] p-3 font-bold text-black transition hover:bg-[#00D968] disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <p className="mt-8 text-center text-xs text-gray-500">
          © 2026 DEE TECHNOLOGIES
        </p>
      </div>
    </main>
  );
}
