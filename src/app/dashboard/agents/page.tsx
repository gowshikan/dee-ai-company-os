
"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { AGENT_CATALOG } from "@/lib/agent-catalog";
import {
  Bot, Plus, Search, Play, Pause, ClipboardList,
  ArrowLeft, X, Clock3, Send,
} from "lucide-react";

type Agent = {
  id: string;
  name: string;
  department: string;
  role: string;
  status: "Active" | "Paused";
};

type Task = {
  id: string;
  title: string;
  agentId: string;
  agentName: string;
  status: string;
};

const defaultAgents: Omit<Agent, "id">[] = [
  { name: "AI Business Manager", department: "Management", role: "Coordinates business operations", status: "Active" },
  { name: "Sales Agent", department: "Sales & CRM", role: "Lead research and follow-ups", status: "Active" },
  { name: "Marketing Agent", department: "Marketing", role: "Campaign planning and content", status: "Active" },
  { name: "Finance Agent", department: "Finance", role: "Expense tracking and reports", status: "Paused" },
  { name: "Project Agent", department: "Operations", role: "Project and task coordination", status: "Active" },
];

export default function AgentsPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [selectedAgent, setSelectedAgent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let unsubscribeAgents: (() => void) | undefined;
    let unsubscribeTasks: (() => void) | undefined;
    let active = true;

    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
      unsubscribeAgents?.();
      unsubscribeTasks?.();
      unsubscribeAgents = undefined;
      unsubscribeTasks = undefined;

      setUser(currentUser);

      if (!currentUser) {
        router.replace("/login");
        return;
      }

      setLoading(true);
      setError("");

      try {
        const agentsRef = collection(db, "agents");
        const existingAgents = await getDocs(agentsRef);

        if (!active) return;

        const batch = writeBatch(db);
        const existingIds = new Set(existingAgents.docs.map((item) => item.id));
        AGENT_CATALOG.forEach((agent) => {
          if (!existingIds.has(agent.id)) {
            batch.set(doc(db, "agents", agent.id), {
              ...agent,
              status: "Active",
              createdAt: serverTimestamp(),
            });
          }
        });
        if (AGENT_CATALOG.some((agent) => !existingIds.has(agent.id))) {
          await batch.commit();
        }

        if (!active) return;

        unsubscribeAgents = onSnapshot(
          agentsRef,
          (snapshot) => {
            setAgents(
              snapshot.docs.map((item) => ({
                id: item.id,
                ...(item.data() as Omit<Agent, "id">),
              }))
            );
          },
          (err) => setError("Agents load failed: " + err.message)
        );

        unsubscribeTasks = onSnapshot(
          collection(db, "tasks"),
          (snapshot) => {
            setTasks(
              snapshot.docs.map((item) => ({
                id: item.id,
                ...(item.data() as Omit<Task, "id">),
              }))
            );
          },
          (err) => setError("Tasks load failed: " + err.message)
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        setError("Firebase connection failed: " + message);
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribeAuth();
      unsubscribeAgents?.();
      unsubscribeTasks?.();
    };
  }, [router]);

  const filteredAgents = agents.filter((agent) =>
    `${agent.name} ${agent.department}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const activeCount = agents.filter(
    (agent) => agent.status === "Active"
  ).length;

  async function toggleAgent(agent: Agent) {
    try {
      await updateDoc(doc(db, "agents", agent.id), {
        status: agent.status === "Active" ? "Paused" : "Active",
        updatedAt: serverTimestamp(),
      });

      setNotice(`${agent.name} status updated.`);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update agent.");
    }
  }

  async function createTask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!taskTitle.trim() || !selectedAgent || !user) return;
    const agent = agents.find((item) => item.id === selectedAgent);
    if (selectedAgent !== "master-agent" && !agent) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const idToken = await user.getIdToken();
      let taskId = "";
      if (selectedAgent === "master-agent") {
        const response = await fetch("/api/agents/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ title: taskTitle.trim() }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Master Agent dispatch failed.");
        taskId = result.taskId;
        setNotice(`Master Agent assigned this task to ${result.assignedAgent.name}. Awaiting approval.`);
      } else {
        const taskRef = await addDoc(collection(db, "tasks"), {
          title: taskTitle.trim(), agentId: agent!.id, agentName: agent!.name,
          status: "Awaiting approval", createdAt: serverTimestamp(), createdBy: user.uid,
        });
        taskId = taskRef.id;
      }
      setTaskTitle(""); setShowForm(false);
      try {
        const response = await fetch("/api/telegram/notify", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ taskId }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Telegram notification failed.");
        setNotice((current) => (current ? current + " " : "") + "Telegram approval notification sent.");
      } catch (notifyError) {
        const message = notifyError instanceof Error ? notifyError.message : "Telegram notification failed.";
        setNotice((current) => (current ? current + " " : "") + "Task saved, but Telegram notification failed: " + message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Task creation failed.");
    } finally { setSaving(false); }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050A07] text-[#00FF7F]">
        Connecting to DEE AI Workforce...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#050A07] p-6 text-white md:p-10">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/dashboard" className="mb-5 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-[#00FF7F]">
            <ArrowLeft size={16} /> Back to Command Center
          </Link>
          <p className="text-xs font-bold tracking-[0.25em] text-[#00FF7F]">DEE TECHNOLOGIES</p>
          <h1 className="mt-2 text-3xl font-bold">AI Workforce</h1>
          <p className="mt-2 text-sm text-gray-400">Manage your digital employees and assign business tasks.</p>
        </div>

        <button
          onClick={() => {
            setSelectedAgent("master-agent");
            setShowForm(true);
          }}
          disabled={agents.length === 0}
          className="flex items-center gap-2 rounded-lg bg-[#00FF7F] px-5 py-3 font-semibold text-black hover:bg-[#00D968] disabled:opacity-40"
        >
          <Plus size={18} /> Assign New Task
        </button>
      </header>

      {error && (
        <div className="mb-5 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {notice && (
        <div className="mb-5 rounded-lg border border-[#00FF7F]/30 bg-[#00FF7F]/10 p-3 text-sm text-[#00FF7F]">
          {notice}
        </div>
      )}

      <section className="mb-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-[#0D1811] p-5">
          <p className="text-sm text-gray-400">Total Agents</p>
          <p className="mt-2 text-3xl font-bold">{agents.length}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0D1811] p-5">
          <p className="text-sm text-gray-400">Active Agents</p>
          <p className="mt-2 text-3xl font-bold text-[#00FF7F]">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0D1811] p-5">
          <p className="text-sm text-gray-400">Tasks Assigned</p>
          <p className="mt-2 text-3xl font-bold">{tasks.length}</p>
        </div>
      </section>

      <div className="mb-5 flex items-center gap-3 rounded-xl border border-white/10 bg-[#0D1811] px-4">
        <Search size={18} className="text-gray-500" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search agents or departments..."
          className="w-full bg-transparent py-3 text-sm text-white outline-none"
        />
      </div>

      <section>
        <h2 className="mb-4 text-lg font-semibold">Registered Agents</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAgents.map((agent) => {
            const agentTaskCount = tasks.filter(
              (task) => task.agentId === agent.id
            ).length;

            return (
              <article key={agent.id} className="rounded-xl border border-white/10 bg-[#0D1811] p-5">
                <div className="flex items-start justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#00FF7F]/10 text-[#00FF7F]">
                    <Bot size={23} />
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs ${
                    agent.status === "Active"
                      ? "bg-[#00FF7F]/10 text-[#00FF7F]"
                      : "bg-white/10 text-gray-400"
                  }`}>
                    {agent.status}
                  </span>
                </div>

                <h3 className="mt-4 font-semibold">{agent.name}</h3>
                <p className="mt-1 text-xs text-[#00FF7F]">{agent.department}</p>
                <p className="mt-3 min-h-10 text-sm text-gray-400">{agent.role}</p>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
                  <span className="text-xs text-gray-500">{agentTaskCount} tasks assigned</span>
                  <button
                    onClick={() => toggleAgent(agent)}
                    className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs hover:border-[#00FF7F]"
                  >
                    {agent.status === "Active"
                      ? <><Pause size={14} /> Pause</>
                      : <><Play size={14} /> Activate</>}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {filteredAgents.length === 0 && (
          <p className="py-10 text-center text-gray-500">No agents found.</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
          <ClipboardList size={19} /> Task Queue
        </h2>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0D1811]">
          {tasks.length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">
              No tasks assigned yet. Create your first task.
            </p>
          ) : (
            tasks.map((task) => (
              <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4 last:border-0">
                <div>
                  <p className="font-medium">{task.title}</p>
                  <p className="mt-1 text-xs text-gray-500">Assigned to: {task.agentName}</p>
                </div>
                <span className="flex items-center gap-2 rounded-full bg-amber-500/10 px-3 py-1 text-xs text-amber-300">
                  <Clock3 size={13} /> {task.status}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form onSubmit={createTask} className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0D1811] p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-semibold">Assign a Task</h2>
              <button type="button" onClick={() => setShowForm(false)} className="text-gray-400 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <label className="mb-2 block text-sm text-gray-300">Task description</label>
            <textarea
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="Describe what the agent should do..."
              className="mb-4 min-h-28 w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm text-white outline-none focus:border-[#00FF7F]"
            />

            <label className="mb-2 block text-sm text-gray-300">Assign to agent</label>
            <select
              required
              value={selectedAgent}
              onChange={(e) =>
              <option value="master-agent">DEE AI Master Agent — Auto Assign</option> setSelectedAgent(e.target.value)}
              className="mb-5 w-full rounded-lg border border-white/10 bg-[#07100B] p-3 text-sm text-white"
            >
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name} ({agent.status})
                </option>
              ))}
            </select>

            <p className="mb-4 flex items-center gap-2 text-xs text-gray-500">
              <Send size={14} />
              Tasks require owner approval. Telegram notification will be attempted.
            </p>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-[#00FF7F] p-3 font-semibold text-black hover:bg-[#00D968] disabled:opacity-50"
            >
              {saving ? "Saving..." : "Create Task"}
            </button>
          </form>
        </div>
      )}

      <footer className="mt-12 border-t border-white/10 pt-5 text-center text-xs text-gray-500">
        DEE TECHNOLOGIES © 2026
      </footer>
    </main>
  );
}
