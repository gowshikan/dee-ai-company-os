
import "server-only";

import {
  cert,
  getApp,
  getApps,
  initializeApp,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync } from "node:fs";
import path from "node:path";

function getServiceAccount() {
  const serviceAccountJson =
    process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;

  if (serviceAccountJson) {
    return JSON.parse(serviceAccountJson);
  }

  const localPath = path.join(
    process.cwd(),
    "private",
    "firebase-service-account.json"
  );

  return JSON.parse(readFileSync(localPath, "utf8"));
}

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({
        credential: cert(getServiceAccount()),
      });

export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);
