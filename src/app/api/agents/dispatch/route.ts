import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { AGENT_CATALOG } from "@/lib/agent-catalog";

const ROUTES: Array<{ agentId: string; terms: string[] }> = [
  { agentId: "sales-agent", terms: ["lead", "sales", "client", "prospect", "follow up", "quotation", "proposal", "crm"] },
  { agentId: "marketing-agent", terms: ["marketing", "campaign", "ads", "promotion", "seo", "social media"] },
  { agentId: "content-creator", terms: ["content", "caption", "reel", "video", "poster", "copywriting", "blog"] },
  { agentId: "customer-support", terms: ["support", "complaint", "ticket", "customer issue", "refund"] },
  { agentId: "client-success", terms: ["onboarding", "client success", "retention", "client review"] },
  { agentId: "project-agent", terms: ["project", "milestone", "deadline", "task plan", "delivery"] },
  { agentId: "developer-agent", terms: ["website", "app", "code", "bug", "development", "software", "api"] },
  { agentId: "qa-engineer", terms: ["test", "qa", "quality", "bug verification", "regression"] },
  { agentId: "finance-agent", terms: ["finance", "expense", "income", "invoice", "gst", "profit", "account", "payment"] },
  { agentId: "business-analyst", terms: ["analysis", "report", "kpi", "performance", "data", "dashboard"] },
  { agentId: "market-researcher", terms: ["research", "competitor", "market", "survey", "industry"] },
  { agentId: "hr-recruitment", terms: ["hr", "recruit", "hiring", "employee", "interview", "job description"] },
  { agentId: "automation-engineer", terms: ["automation", "workflow", "integration", "webhook", "scheduled"] },
  { agentId: "operations-manager", terms: ["operations", "sop", "process", "checklist", "vendor"] },
  { agentId: "ceo-assistant", terms: ["ceo", "priority", "decision", "daily brief", "strategy"] },
];

function chooseAgent(title: string) {
  const normalized = title.toLowerCase();
  let winner = AGENT_CATALOG.find((agent) => agent.id === "master-agent")!;
  let bestScore = 0;
  for (const route of ROUTES) {
    const score = route.terms.reduce((total, term) => total + (normalized.includes(term) ? term.length : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      winner = AGENT_CATALOG.find((agent) => agent.id === route.agentId) ?? winner;
    }
  }
  return winner;
}

export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch {
    return NextResponse.json({ error: "Invalid or expired authentication token" }, { status: 401 });
  }

  const ownerUid = process.env.FIREBASE_OWNER_UID;
  if (!ownerUid || decoded.uid !== ownerUid) {
    return NextResponse.json({ error: "Owner access required" }, { status: 403 });
  }

  let body: { title?: unknown; description?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const rawTitle = body.title;
  const rawDescription = body.description;
  if (typeof rawTitle !== "string" || !rawTitle.trim() || rawTitle.length > 1000) {
    return NextResponse.json({ error: "Task title must contain 1–1000 characters" }, { status: 400 });
  }
  if (rawDescription !== undefined && (typeof rawDescription !== "string" || rawDescription.length > 5000)) {
    return NextResponse.json({ error: "Description must be text up to 5000 characters" }, { status: 400 });
  }

  const title = rawTitle.trim();
  const description = typeof rawDescription === "string" ? rawDescription.trim() : "";
  const agent = chooseAgent(title);
  try {
    const taskRef = adminDb.collection("tasks").doc();
    const dispatchRef = adminDb.collection("agent_dispatches").doc();
    await adminDb.runTransaction(async (transaction) => {
      transaction.create(taskRef, {
        title,
        description,
        agentId: agent.id,
        agentName: agent.name,
        assignedBy: "master-agent",
        status: "Awaiting approval",
        createdBy: decoded.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.create(dispatchRef, {
        taskId: taskRef.id,
        ownerUid: decoded.uid,
        masterAgentId: "master-agent",
        specialistAgentId: agent.id,
        specialistAgentName: agent.name,
        routingMethod: "keyword-rules",
        status: "Awaiting approval",
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return NextResponse.json({
      success: true,
      taskId: taskRef.id,
      assignedAgent: { id: agent.id, name: agent.name },
      status: "Awaiting approval",
      routingMethod: "keyword-rules",
      message: "Master Agent routed the task. Owner approval is required before the specialist can prepare its work draft.",
    });
  } catch (error) {
    console.error("Master Agent dispatch failed:", error);
    return NextResponse.json({ error: "Could not dispatch task" }, { status: 500 });
  }
}