
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth } from "@/lib/firebase";
import {
  Bot,
  Users,
  Megaphone,
  Wallet,
  FolderKanban,
  ShieldCheck,
  LogOut,
  ArrowUpRight,
} from "lucide-react";

const modules = [
  {
    name: "AI Workforce",
    description: "Manage autonomous AI agents",
    icon: Bot,
    href: "/dashboard/agents",
  },
  {
    name: "Sales & CRM",
    description: "Leads, clients and follow-ups",
    icon: Users,
    href: "#",
  },
  {
    name: "Marketing",
    description: "Campaigns and social media",
    icon: Megaphone,
    href: "#",
  },
  {
    name: "Finance",
    description: "Income, expenses and reports",
    icon: Wallet,
    href: "#",
  },
  {
    name: "Projects",
    description: "Tasks and project operations",
    icon: FolderKanban,
    href: "#",
  },
  {
    name: "Approvals",
    description: "Review actions before execution",
    icon: ShieldCheck,
    href: "/dashboard/approvals",
  },
];

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
      } else {
        router.replace("/login");
      }

      setChecking(false);
    });

    return () => unsubscribe();
  }, [router]);

  async function handleLogout() {
    await signOut(auth);
    router.replace("/login");
  }

  if (checking || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050A07] text-[#00FF7F]">
        Checking authentication...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#050A07] p-6 text-white md:p-10">
      <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-[0.25em] text-[#00FF7F]">
            DEE TECHNOLOGIES
          </p>
          <h1 className="mt-2 text-3xl font-bold">Command Center</h1>
          <p className="mt-2 text-sm text-gray-400">
            Autonomous Business OS
          </p>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm hover:border-[#00FF7F] hover:text-[#00FF7F]"
        >
          <LogOut size={17} />
          Logout
        </button>
      </header>

      <section className="mb-8 rounded-2xl border border-[#00FF7F]/20 bg-[#0D1811] p-6">
        <p className="text-sm text-gray-400">Welcome back, Owner</p>
        <h2 className="mt-2 text-xl font-semibold">DEE AI Business OS</h2>
        <p className="mt-2 text-sm text-gray-400">{user.email}</p>
        <p className="mt-4 text-sm text-[#00FF7F]">
          Your business command center is ready.
        </p>
      </section>

      <section>
        <h2 className="mb-5 text-xl font-semibold">Business Modules</h2>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((module) => {
            const Icon = module.icon;

            const content = (
              <div className="h-full rounded-2xl border border-white/10 bg-[#0D1811] p-6 transition hover:border-[#00FF7F]/50">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#00FF7F]/10 text-[#00FF7F]">
                  <Icon size={24} />
                </div>

                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{module.name}</h3>
                  {module.href !== "#" && (
                    <ArrowUpRight size={17} className="text-[#00FF7F]" />
                  )}
                </div>

                <p className="mt-2 text-sm text-gray-400">
                  {module.description}
                </p>

                <p className="mt-5 text-xs text-gray-500">
                  {module.href === "#" ? "Module setup pending" : "Open module"}
                </p>
              </div>
            );

            return module.href === "#" ? (
              <div key={module.name}>{content}</div>
            ) : (
              <Link key={module.name} href={module.href}>
                {content}
              </Link>
            );
          })}
        </div>
      </section>

      <footer className="mt-12 border-t border-white/10 pt-5 text-center text-xs text-gray-500">
        DEE TECHNOLOGIES © 2026
      </footer>
    </main>
  );
}
