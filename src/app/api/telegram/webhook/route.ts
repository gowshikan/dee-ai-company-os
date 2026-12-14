
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";



type TelegramUpdate = {
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: {
      message_id: number;
      chat: { id: number };
    };
  };
};

async function telegramRequest(method: string, body: object) {
  const token = process.env.TELEGRAM_BOT_TOKEN;

  if (!token) {
    throw new Error("Telegram bot token is not configured");
  }

  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    throw new Error(`Telegram API request failed: ${method}`);
  }

  return response.json();
}

export async function POST(request: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const ownerId = Number(process.env.TELEGRAM_OWNER_CHAT_ID);

  if (!secret || !ownerId || !Number.isSafeInteger(ownerId)) {
    return NextResponse.json(
      { error: "Server configuration incomplete" },
      { status: 500 }
    );
  }

  const suppliedSecret = request.headers.get(
    "x-telegram-bot-api-secret-token"
  );

  if (suppliedSecret !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let update: TelegramUpdate;

  try {
    update = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const callback = update.callback_query;

  if (!callback) {
    return NextResponse.json({ ok: true });
  }

  const callbackMessage = callback.message;
  const callbackData = callback.data;

  if (
    callback.from.id !== ownerId ||
    !callbackMessage ||
    callbackMessage.chat.id !== ownerId ||
    !callbackData
  ) {
    await telegramRequest("answerCallbackQuery", {
      callback_query_id: callback.id,
      text: "You are not authorized to approve this task.",
      show_alert: true,
    }).catch(() => undefined);

    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [action, taskId] = callbackData.split(":");

  if (
    !["approve", "reject"].includes(action) ||
    !taskId ||
    taskId.length > 128
  ) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  try {
    const result = await adminDb.runTransaction(async (transaction) => {
      const taskRef = adminDb.collection("tasks").doc(taskId);
      const taskSnapshot = await transaction.get(taskRef);

      if (!taskSnapshot.exists) {
        return { success: false, message: "Task not found." };
      }

      const task = taskSnapshot.data();

      if (task?.status !== "Awaiting approval") {
        return {
          success: false,
          message: `Task already processed. Current status: ${task?.status ?? "Unknown"}.`,
        };
      }

      const approved = action === "approve";

      transaction.update(taskRef, {
        status: approved ? "Approved" : "Rejected",
        ...(approved
          ? { approvedAt: FieldValue.serverTimestamp() }
          : {
              rejectedAt: FieldValue.serverTimestamp(),
              rejectionReason: "Rejected by owner through Telegram",
            }),
        approvedBy: ownerId,
        approvalChannel: "Telegram",
        updatedAt: FieldValue.serverTimestamp(),
      });

      const auditRef = adminDb.collection("approval_audit").doc();

      transaction.set(auditRef, {
        taskId,
        action: approved ? "Approved" : "Rejected",
        actorTelegramId: ownerId,
        channel: "Telegram",
        createdAt: FieldValue.serverTimestamp(),
      });

      return {
        success: true,
        message: approved ? "Task approved." : "Task rejected.",
      };
    });

    await telegramRequest("answerCallbackQuery", {
      callback_query_id: callback.id,
      text: result.message,
      show_alert: !result.success,
    });

    if (result.success) {
      await telegramRequest("sendMessage", {
        chat_id: ownerId,
        text: `DEE TECHNOLOGIES — APPROVAL UPDATE\n\nTask ID: ${taskId}\n${result.message}\n\nExecution has not started.`,
      });
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Telegram approval error:", error);

    await telegramRequest("answerCallbackQuery", {
      callback_query_id: callback.id,
      text: "Approval could not be processed. Please retry.",
      show_alert: true,
    }).catch(() => undefined);

    return NextResponse.json(
      { error: "Approval processing failed" },
      { status: 500 }
    );
  }
}
