import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { AGENT_CATALOG, buildAgentWorkDraft } from "@/lib/agent-catalog";

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const decoded = await adminAuth.verifyIdToken(token);
    const ownerUid = process.env.FIREBASE_OWNER_UID;
    if (!ownerUid || decoded.uid !== ownerUid) {
      return NextResponse.json({ error: "Owner access required" }, { status: 403 });
    }

    const body = await request.json();
    const taskId = body?.taskId;
    if (typeof taskId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(taskId)) {
      return NextResponse.json({ error: "Invalid task ID" }, { status: 400 });
    }

    const taskRef = adminDb.collection("tasks").doc(taskId);
    const claim = await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(taskRef);
      if (!snapshot.exists) return { ok: false as const, status: 404, error: "Task not found" };
      const task = snapshot.data()!;
      if (task.status !== "Approved") return { ok: false as const, status: 409, error: "Only owner-approved tasks can be executed" };
      const agentId = typeof task.agentId === "string" ? task.agentId : "";
      const agent = AGENT_CATALOG.find((item) => item.id === agentId);
      if (!agent) return { ok: false as const, status: 422, error: "No registered specialist is mapped to this task" };
      const agentSnapshot = await transaction.get(adminDb.collection("agents").doc(agentId));
      if (agentSnapshot.exists && agentSnapshot.data()?.status === "Paused") {
        return { ok: false as const, status: 409, error: "This agent is paused" };
      }
      transaction.update(taskRef, {
        status: "Executing",
        executionStartedAt: FieldValue.serverTimestamp(),
        executionAgentId: agentId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { ok: true as const, task, agent };
    });

    if (!claim.ok) return NextResponse.json({ error: claim.error }, { status: claim.status });

    const result = buildAgentWorkDraft(claim.agent, String(claim.task.title || "Untitled task"));
    const executionRef = adminDb.collection("agent_executions").doc();
    await adminDb.runTransaction(async (transaction) => {
      transaction.set(executionRef, {
        taskId,
        agentId: claim.agent.id,
        agentName: claim.agent.name,
        ownerUid: decoded.uid,
        status: "DraftReady",
        result,
        createdAt: FieldValue.serverTimestamp(),
      });
      transaction.update(taskRef, {
        status: "Draft ready for owner review",
        executionId: executionRef.id,
        executionCompletedAt: FieldValue.serverTimestamp(),
        executionResult: result,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({ success: true, taskId, executionId: executionRef.id, status: "Draft ready for owner review", result });
  } catch (error) {
    console.error("Agent execution error:", error);
    return NextResponse.json({ error: "Agent execution failed" }, { status: 500 });
  }
}
