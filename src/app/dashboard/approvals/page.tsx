
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  XCircle,
  Clock3,
  ClipboardCheck,
  RefreshCw,
  ArrowLeft,
  Play,
} from "lucide-react";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  doc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import Link from "next/link";

type Task = {
  id: string;
  title: string;
  agentId: string;
  agentName: string;
  status: string;
  createdAt?: {
    toDate?: () => Date;
  } | null;
  createdBy?: string;
  approvedAt?: unknown;
  approvedBy?: string;
  rejectedAt?: unknown;
  rejectedBy?: string;
  rejectionReason?: string;
};

export default function ApprovalsPage() {
  const router = useRouter();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState("");
  const [busyId, setBusyId] = useState("");
  const [executingId, setExecutingId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("Pending");

  useEffect(() => {
    let unsubscribeTasks: (() => void) | undefined;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeTasks?.();
      unsubscribeTasks = undefined;

      if (!user) {
        setLoading(false);
        router.replace("/login");
        return;
      }

      setUserId(user.uid);
      setLoading(true);

      const tasksQuery = query(
        collection(db, "tasks"),
        orderBy("createdAt", "desc")
      );

      unsubscribeTasks = onSnapshot(
        tasksQuery,
        (snapshot) => {
          const records = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          })) as Task[];

          setTasks(records);
          setLoading(false);
          setError("");
        },
        (err) => {
          console.error("Approval task loading failed:", err);
          setError("Unable to load tasks. Check Firestore permissions.");
          setLoading(false);
        }
      );
    });

    return () => {
      unsubscribeTasks?.();
      unsubscribeAuth();
    };
  }, [router]);

  const pendingTasks = tasks.filter(
    (task) => task.status === "Awaiting approval"
  );

  const approvedTasks = tasks.filter(
    (task) => task.status === "Approved"
  );

  const rejectedTasks = tasks.filter(
    (task) => task.status === "Rejected"
  );

  const visibleTasks =
    filter === "Pending"
      ? pendingTasks
      : filter === "Approved"
      ? approvedTasks
      : filter === "Rejected"
      ? rejectedTasks
      : tasks;

  async function approveTask(task: Task) {
    if (task.status !== "Awaiting approval" || busyId) return;

    const confirmed = window.confirm(
      `Approve "${task.title}"?\n\nThis only authorizes the task. It will NOT execute an external action.`
    );

    if (!confirmed) return;

    setBusyId(task.id);
    setNotice("");
    setError("");

    try {
      await updateDoc(doc(db, "tasks", task.id), {
        status: "Approved",
        approvedAt: serverTimestamp(),
        approvedBy: userId,
      });

      setNotice("Task approved. Execution has not started.");
    } catch (err) {
      console.error(err);
      setError("Approval failed. Check your Firestore rules.");
    } finally {
      setBusyId("");
    }
  }

  async function executeTask(task: Task) {
    if (task.status !== "Approved" || executingId) return;
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setError("Please sign in again before executing this task.");
      return;
    }
    setExecutingId(task.id);
    setNotice("");
    setError("");
    try {
      const idToken = await currentUser.getIdToken();
      const response = await fetch("/api/agents/execute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ taskId: task.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Execution request failed.");
      setNotice("Agent work draft created. Open the task record in Firestore for its structured work package.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Agent execution failed.");
    } finally {
      setExecutingId("");
    }
  }

  async function rejectTask(task: Task) {
    if (task.status !== "Awaiting approval" || busyId) return;

    const reason = window.prompt(
      `Reason for rejecting "${task.title}":`
    );

    if (reason === null) return;

    if (!reason.trim()) {
      setError("Please enter a rejection reason.");
      return;
    }

    setBusyId(task.id);
    setNotice("");
    setError("");

    try {
      await updateDoc(doc(db, "tasks", task.id), {
        status: "Rejected",
        rejectedAt: serverTimestamp(),
        rejectedBy: userId,
        rejectionReason: reason.trim(),
      });

      setNotice("Task rejected successfully.");
    } catch (err) {
      console.error(err);
      setError("Rejection failed. Check your Firestore rules.");
    } finally {
      setBusyId("");
    }
  }

  function formatDate(value?: Task["createdAt"]) {
    if (!value?.toDate) return "Date unavailable";

    return value.toDate().toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  return (
    <main className="min-h-screen bg-[#050A07] p-6 text-white md:p-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/dashboard"
            className="mb-5 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-[#00FF7F]"
          >
            <ArrowLeft size={16} />
            Back to Command Center
          </Link>

          <p className="text-xs font-bold tracking-[0.25em] text-[#00FF7F]">
            DEE TECHNOLOGIES
          </p>

          <h1 className="mt-2 text-3xl font-bold">Approval Center</h1>

          <p className="mt-2 text-sm text-gray-400">
            Review and authorize AI workforce tasks.
          </p>
        </div>

        <button
          onClick={() => window.location.reload()}
          className="flex items-center gap-2 rounded-lg border border-white/10 px-4 py-3 text-sm hover:border-[#00FF7F]"
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </header>

      {notice && (
        <div className="mb-5 rounded-lg border border-[#00FF7F]/30 bg-[#00FF7F]/10 p-4 text-sm text-[#00FF7F]">
          {notice}
        </div>
      )}

      {error && (
        <div className="mb-5 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-400">
          {error}
        </div>
      )}

      <section className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total Tasks", value: tasks.length },
          { label: "Pending Approval", value: pendingTasks.length },
          { label: "Approved", value: approvedTasks.length },
          { label: "Rejected", value: rejectedTasks.length },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-white/10 bg-[#0D1811] p-5"
          >
            <p className="text-sm text-gray-400">{item.label}</p>
            <p className="mt-2 text-3xl font-bold">{item.value}</p>
          </div>
        ))}
      </section>

      <div className="mb-5 flex flex-wrap gap-2">
        {["Pending", "Approved", "Rejected", "All"].map((item) => (
          <button
            key={item}
            onClick={() => setFilter(item)}
            className={`rounded-lg px-4 py-2 text-sm ${
              filter === item
                ? "bg-[#00FF7F] font-semibold text-black"
                : "border border-white/10 text-gray-400 hover:border-[#00FF7F]"
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <section>
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
          <ClipboardCheck size={20} className="text-[#00FF7F]" />
          Task Approval Queue
        </h2>

        {loading ? (
          <p className="py-12 text-center text-gray-400">
            Loading tasks...
          </p>
        ) : visibleTasks.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#0D1811] p-10 text-center">
            <ClipboardCheck
              size={32}
              className="mx-auto mb-3 text-gray-500"
            />
            <p className="text-gray-400">No tasks in this section.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleTasks.map((task) => (
              <article
                key={task.id}
                className="rounded-xl border border-white/10 bg-[#0D1811] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words font-semibold">
                      {task.title}
                    </h3>

                    <p className="mt-2 text-sm text-[#00FF7F]">
                      Assigned to: {task.agentName || "Unknown agent"}
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      Created: {formatDate(task.createdAt)}
                    </p>
                  </div>

                  <span className="flex items-center gap-2 rounded-full bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                    <Clock3 size={14} />
                    {task.status}
                  </span>
                </div>

                {task.status === "Rejected" && task.rejectionReason && (
                  <p className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">
                    Rejection reason: {task.rejectionReason}
                  </p>
                )}

                {task.status === "Approved" && (
                  <div className="mt-4 rounded-lg bg-[#00FF7F]/10 p-3 text-sm text-[#00FF7F]">
                    <p>Authorized by owner. Ready to prepare an agent work draft.</p>
                    <button
                      disabled={executingId !== ""}
                      onClick={() => executeTask(task)}
                      className="mt-3 flex items-center gap-2 rounded-lg bg-[#00FF7F] px-4 py-2 font-semibold text-black disabled:opacity-50"
                    >
                      <Play size={15} />
                      {executingId === task.id ? "Preparing draft..." : "Run agent"}
                    </button>
                  </div>
                )}
                {task.status === "Draft ready for owner review" && (
                  <p className="mt-4 rounded-lg bg-sky-500/10 p-3 text-sm text-sky-300">
                    Agent work draft is ready for owner review. No external action was performed.
                  </p>
                )}

                {task.status === "Awaiting approval" && (
                  <div className="mt-5 flex flex-wrap gap-3 border-t border-white/10 pt-4">
                    <button
                      disabled={busyId === task.id || busyId !== ""}
                      onClick={() => approveTask(task)}
                      className="flex items-center gap-2 rounded-lg bg-[#00FF7F] px-4 py-2 text-sm font-semibold text-black hover:bg-[#00D968] disabled:opacity-50"
                    >
                      <CheckCircle2 size={16} />
                      {busyId === task.id ? "Processing..." : "Approve"}
                    </button>

                    <button
                      disabled={busyId === task.id || busyId !== ""}
                      onClick={() => rejectTask(task)}
                      className="flex items-center gap-2 rounded-lg border border-red-500/30 px-4 py-2 text-sm text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                    >
                      <XCircle size={16} />
                      Reject
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className="mt-12 border-t border-white/10 pt-5 text-center text-xs text-gray-500">
        DEE TECHNOLOGIES © 2026
      </footer>
    </main>
  );
}
