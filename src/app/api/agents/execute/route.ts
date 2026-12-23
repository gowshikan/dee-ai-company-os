import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { AGENT_CATALOG } from "@/lib/agent-catalog";

type TaskRecord = {
  title?: string;
  description?: string;
  agentId?: string;
  agentName?: string;
  status?: string;
  createdBy?: string;
};

function parseModelJson(text: string) {
  const cleaned = text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, "");
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    return { summary: text.trim(), deliverable: text.trim() };
  }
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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Gemini is not configured. Add GEMINI_API_KEY as a Vercel Secret." }, { status: 503 });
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

  const taskRef = adminDb.collection("tasks").doc(taskId);
  const executionRef = adminDb.collection("agent_executions").doc();

  try {
    const claim = await adminDb.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(taskRef);
      if (!snapshot.exists) return { ok: false as const, status: 404, error: "Task not found" };

      const task = snapshot.data() as TaskRecord;
      if (task.createdBy !== decoded.uid) return { ok: false as const, status: 403, error: "Task does not belong to this owner" };
      if (task.status !== "Approved") {
        return { ok: false as const, status: 409, error: "Only owner-approved tasks can be run, and each task can only be run once." };
      }

      const agent = AGENT_CATALOG.find((item) => item.id === task.agentId);
      if (!agent) return { ok: false as const, status: 422, error: "No registered specialist is mapped to this task" };

      const agentSnapshot = await transaction.get(adminDb.collection("agents").doc(agent.id));
      if (agentSnapshot.exists && agentSnapshot.data()?.status === "Paused") {
        return { ok: false as const, status: 409, error: "This agent is paused" };
      }

      transaction.update(taskRef, {
        status: "Executing",
        executionId: executionRef.id,
        executionStartedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.create(executionRef, {
        taskId,
        agentId: agent.id,
        agentName: agent.name,
        ownerUid: decoded.uid,
        status: "Executing",
        provider: "Google Gemini",
        model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
        createdAt: FieldValue.serverTimestamp(),
      });
      return { ok: true as const, task: { title: task.title || "Untitled task", description: task.description || "" }, agent };
    });

    if (!claim.ok) return NextResponse.json({ error: claim.error }, { status: claim.status });

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const prompt = [
      "You are a specialist employee inside DEE Technologies' owner-controlled business operating system.",
      "Prepare a useful, detailed work product for the task. Use the specialist role and capabilities below.",
      "Return valid JSON only with keys: summary (string), objective (string), recommendedSteps (array of strings), deliverable (string), assumptions (array of strings), risks (array of strings), ownerReviewChecklist (array of strings).",
      "Do not claim to have contacted people, accessed external systems, published content, sent messages, spent money, or changed records.",
      "Do not invent business facts, metrics, customer details, prices, or research findings. Mark missing inputs as assumptions or questions.",
      "",
      "Specialist:",
      JSON.stringify({ name: claim.agent.name, department: claim.agent.department, role: claim.agent.role, capabilities: claim.agent.capabilities }),
      "",
      "Task:",
      claim.task.title,
      "",
      "Additional details:",
      claim.task.description || "None supplied.",
    ].join("\n");

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: { responseMimeType: "application/json" },
    });
    const result = parseModelJson(response.text || "");

    await adminDb.runTransaction(async (transaction) => {
      transaction.update(executionRef, {
        status: "DraftReady",
        result,
        completedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(taskRef, {
        status: "Draft ready for owner review",
        executionResult: result,
        executionCompletedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({
      success: true,
      taskId,
      executionId: executionRef.id,
      provider: "Google Gemini",
      model,
      status: "Draft ready for owner review",
      result,
      externalActionsPerformed: false,
    });
  } catch (error) {
    console.error("Gemini agent execution failed:", error);
    try {
      await adminDb.runTransaction(async (transaction) => {
        transaction.update(executionRef, { status: "Failed", failedAt: FieldValue.serverTimestamp() });
        transaction.update(taskRef, { status: "Execution failed", updatedAt: FieldValue.serverTimestamp() });
      });
    } catch (recoveryError) {
      console.error("Could not record Gemini execution failure:", recoveryError);
    }
    return NextResponse.json({ error: "Gemini could not prepare the agent work draft. Check server logs and try a new approved task." }, { status: 502 });
  }
}