import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { AGENT_CATALOG, buildAgentWorkDraft } from "@/lib/agent-catalog";

export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!token) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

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

  let body: { taskId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const taskId = body?.taskId;
  if (typeof taskId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(taskId)) {
    return NextResponse.json({ error: "Invalid task ID" }, { status: 400 });
  }

  try {
    const taskRef = adminDb.collection("tasks").doc(taskId);
    const executionRef = adminDb.collection("agent_executions").doc();

    // Commit the execution record and task state together so tasks cannot be
    // stranded in an intermediate "Executing" state.
    const outcome = await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(taskRef);
      if (!snapshot.exists) {
        return { ok: false as const, status: 404, error: "Task not found" };
      }

      const task = snapshot.data()!;
      if (task.createdBy !== decoded.uid) {
        return { ok: false as const, status: 403, error: "Task does not belong to this owner" };
      }
      if (task.status !== "Approved") {
        return {
          ok: false as const,
          status: 409,
          error: task.status === "Draft ready for owner review"
            ? "A work draft has already been created for this task"
            : "Only owner-approved tasks can be executed",
        };
      }

      const agentId = typeof task.agentId === "string" ? task.agentId : "";
      const agent = AGENT_CATALOG.find((item) => item.id === agentId);
      if (!agent) {
        return { ok: false as const, status: 422, error: "No registered specialist is mapped to this task" };
      }

      const agentSnapshot = await transaction.get(adminDb.collection("agents").doc(agentId));
      if (agentSnapshot.exists && agentSnapshot.data()?.status === "Paused") {
        return { ok: false as const, status: 409, error: "This agent is paused" };
      }

      const result = buildAgentWorkDraft(agent, String(task.title || "Untitled task"));
      transaction.set(executionRef, {
        taskId,
        agentId: agent.id,
        agentName: agent.name,
        ownerUid: decoded.uid,
        status: "DraftReady",
        result,
        createdAt: FieldValue.serverTimestamp(),
      });
      transaction.update(taskRef, {
        status: "Draft ready for owner review",
        executionAgentId: agent.id,
        executionId: executionRef.id,
        executionCompletedAt: FieldValue.serverTimestamp(),
        executionResult: result,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return { ok: true as const, executionId: executionRef.id, result };
    });

    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    return NextResponse.json({
      success: true,
      taskId,
      executionId: outcome.executionId,
      status: "Draft ready for owner review",
      result: outcome.result,
    });
  } catch (error) {
    console.error("Agent execution error:", error);
    return NextResponse.json({ error: "Agent execution failed" }, { status: 500 });
  }
}
