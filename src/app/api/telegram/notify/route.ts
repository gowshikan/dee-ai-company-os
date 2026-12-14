
import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!token) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const ownerUid = process.env.FIREBASE_OWNER_UID;

    if (!ownerUid || decoded.uid !== ownerUid) {
      return NextResponse.json({ error: "Owner access required" }, { status: 403 });
    }

    const body = await request.json();
    const taskId = body.taskId;

    if (typeof taskId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(taskId)) {
      return NextResponse.json({ error: "Invalid task ID" }, { status: 400 });
    }

    const taskRef = adminDb.collection("tasks").doc(taskId);
    const taskSnapshot = await taskRef.get();

    if (!taskSnapshot.exists) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const task = taskSnapshot.data();

    if (task?.createdBy !== decoded.uid) {
      return NextResponse.json({ error: "Task ownership check failed" }, { status: 403 });
    }

    if (task?.status !== "Awaiting approval") {
      return NextResponse.json({ error: "Task is not awaiting approval" }, { status: 409 });
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_OWNER_CHAT_ID;

    if (!botToken || !chatId) {
      return NextResponse.json({ error: "Telegram configuration missing" }, { status: 500 });
    }

    const message = [
      "DEE TECHNOLOGIES — OWNER APPROVAL",
      "",
      "A new AI task requires your approval.",
      "",
      `Task: ${task.title}`,
      `Agent: ${task.agentName}`,
      `Task ID: ${taskId}`,
      "",
      "Choose an action below. Approval does not start execution.",
    ].join("\n");

    const telegramResponse = await fetch(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          reply_markup: {
            inline_keyboard: [
              [
                { text: "✅ Approve", callback_data: `approve:${taskId}` },
                { text: "❌ Reject", callback_data: `reject:${taskId}` },
              ],
            ],
          },
        }),
        cache: "no-store",
      }
    );

    const telegramResult = await telegramResponse.json();

    if (!telegramResponse.ok || !telegramResult.ok) {
      console.error("Telegram sendMessage failed:", telegramResult);
      return NextResponse.json({ error: "Telegram message delivery failed" }, { status: 502 });
    }

    return NextResponse.json({
      success: true,
      message: "Telegram approval notification sent",
    });
  } catch (error) {
    console.error("Telegram notification error:", error);
    return NextResponse.json({ error: "Notification request failed" }, { status: 500 });
  }
}
