"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query,
  serverTimestamp, updateDoc, where,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { ArrowLeft, Plus, Search, Trash2, Pencil, X } from "lucide-react";

type Lead = {
  id: string;
  name: string;
  phone: string;
  email: string;
  company: string;
  service: string;
  source: string;
  status: "New" | "Contacted" | "Qualified" | "Proposal" | "Won" | "Lost";
  notes: string;
  ownerUid: string;
};

const statuses: Lead["status"][] = ["New", "Contacted", "Qualified", "Proposal", "Won", "Lost"];
const emptyForm = { name: "", phone: "", email: "", company: "", service: "", source: "Website", status: "New" as Lead["status"], notes: "" };

export default function CRMPage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stop: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(auth, (current) => {
      stop?.();
      setUser(current);
      if (!current) { router.replace("/login"); return; }
      const q = query(collection(db, "leads"), where("ownerUid", "==", current.uid), orderBy("createdAt", "desc"));
      stop = onSnapshot(q, snap => {
        setLeads(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Lead, "id">) })));
        setError("");
      }, err => setError("CRM load failed: " + err.message));
    });
    return () => { stop?.(); stopAuth(); };
  }, [router]);

  const visible = useMemo(() => leads.filter(l =>
    (filter === "All" || l.status === filter) &&
    [l.name, l.phone, l.email, l.company, l.service].join(" ").toLowerCase().includes(search.toLowerCase())
  ), [leads, filter, search]);

  function startEdit(lead: Lead) {
    setEditing(lead.id);
    setForm({ name: lead.name, phone: lead.phone, email: lead.email, company: lead.company, service: lead.service, source: lead.source, status: lead.status, notes: lead.notes });
    setShowForm(true);
  }

  async function saveLead(e: FormEvent) {
    e.preventDefault();
    if (!user || !form.name.trim()) return;
    setBusy(true); setError("");
    try {
      const payload = { ...form, name: form.name.trim(), ownerUid: user.uid, updatedAt: serverTimestamp() };
      if (editing) await updateDoc(doc(db, "leads", editing), payload);
      else await addDoc(collection(db, "leads"), { ...payload, createdAt: serverTimestamp() });
      setForm(emptyForm); setEditing(""); setShowForm(false);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save lead."); }
    finally { setBusy(false); }
  }

  async function removeLead(id: string) {
    if (!window.confirm("Delete this lead permanently?")) return;
    try { await deleteDoc(doc(db, "leads", id)); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not delete lead."); }
  }

  const count = (s: string) => s === "All" ? leads.length : leads.filter(l => l.status === s).length;

  return <main className="min-h-screen bg-[#050A07] p-5 text-white md:p-9">
    <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <div><Link href="/dashboard" className="mb-4 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-[#00FF7F]"><ArrowLeft size={16}/> Command Center</Link>
        <p className="text-xs font-bold tracking-[.25em] text-[#00FF7F]">DEE TECHNOLOGIES</p><h1 className="mt-2 text-3xl font-bold">Sales & CRM</h1><p className="mt-2 text-sm text-gray-400">Manage leads, prospects and follow-up pipeline.</p></div>
      <button onClick={() => { setEditing(""); setForm(emptyForm); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-lg bg-[#00FF7F] px-4 py-3 font-semibold text-black"><Plus size={17}/> Add Lead</button>
    </header>
    {error && <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
    <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
      {["All", "New", "Qualified", "Won"].map(s => <button key={s} onClick={() => setFilter(s)} className={`rounded-xl border p-4 text-left ${filter===s ? "border-[#00FF7F] bg-[#00FF7F]/10" : "border-white/10 bg-[#0D1811]"}`}><p className="text-sm text-gray-400">{s === "All" ? "Total Leads" : s}</p><p className="mt-1 text-2xl font-bold">{count(s)}</p></button>)}
    </section>
    <div className="mb-4 flex flex-wrap gap-3">
      <div className="flex min-w-[240px] flex-1 items-center gap-2 rounded-lg border border-white/10 bg-[#0D1811] px-3"><Search size={17} className="text-gray-500"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, phone, company..." className="w-full bg-transparent py-3 text-sm outline-none"/></div>
      <select value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border border-white/10 bg-[#0D1811] px-3 text-sm">{["All",...statuses].map(s=><option key={s}>{s}</option>)}</select>
    </div>
    {showForm && <form onSubmit={saveLead} className="mb-6 rounded-xl border border-[#00FF7F]/30 bg-[#0D1811] p-5">
      <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{editing ? "Edit Lead" : "Create Lead"}</h2><button type="button" onClick={()=>setShowForm(false)}><X/></button></div>
      <div className="grid gap-3 md:grid-cols-2">
        {(["name","phone","email","company","service","source"] as const).map(k=><label key={k} className="text-xs text-gray-400">{k[0].toUpperCase()+k.slice(1)}{k==="name"?" *":""}<input required={k==="name"} value={form[k]} onChange={e=>setForm({...form,[k]:e.target.value})} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050A07] p-3 text-sm text-white outline-none focus:border-[#00FF7F]"/></label>)}
        <label className="text-xs text-gray-400">Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value as Lead["status"]})} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050A07] p-3 text-sm">{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
        <label className="text-xs text-gray-400 md:col-span-2">Notes<textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} rows={3} className="mt-1 w-full rounded-lg border border-white/10 bg-[#050A07] p-3 text-sm"/></label>
      </div>
      <button disabled={busy} className="mt-4 rounded-lg bg-[#00FF7F] px-5 py-3 font-semibold text-black disabled:opacity-50">{busy ? "Saving..." : editing ? "Update Lead" : "Save Lead"}</button>
    </form>}
    {visible.length===0 ? <div className="rounded-xl border border-white/10 bg-[#0D1811] p-12 text-center text-gray-400">No leads found. Add your first lead to start the pipeline.</div> :
      <div className="grid gap-3">{visible.map(l=><article key={l.id} className="rounded-xl border border-white/10 bg-[#0D1811] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{l.name}</h3><p className="mt-1 text-sm text-gray-400">{l.company || "Individual"} · {l.service || "Service not specified"}</p><p className="mt-2 text-sm text-gray-300">{l.phone} {l.email ? "· "+l.email : ""}</p>{l.notes && <p className="mt-2 text-sm text-gray-500">{l.notes}</p>}</div>
          <div className="flex items-center gap-2"><span className="rounded-full bg-[#00FF7F]/10 px-3 py-1 text-xs text-[#00FF7F]">{l.status}</span><button title="Edit" onClick={()=>startEdit(l)} className="rounded-lg border border-white/10 p-2"><Pencil size={15}/></button><button title="Delete" onClick={()=>removeLead(l.id)} className="rounded-lg border border-red-500/20 p-2 text-red-400"><Trash2 size={15}/></button></div></div>
      </article>)}</div>}
  </main>;
}
