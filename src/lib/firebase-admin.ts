
import "server-only";

import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function loadServiceAccount(): ServiceAccount {
  const envValue = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

  if (envValue) {
    return JSON.parse(envValue) as ServiceAccount;
  }

  // Local development fallback only
  const localPath = path.join(
    process.cwd(),
    "private",
    "firebase-service-account.json"
  );

  if (existsSync(localPath)) {
    return JSON.parse(
      readFileSync(localPath, "utf8")
    ) as ServiceAccount;
  }

  throw new Error(
    "Firebase Admin credentials missing. Configure FIREBASE_SERVICE_ACCOUNT_KEY."
  );
}

const adminApp =
  getApps().length > 0
    ? getApp()
    : initializeApp({
        credential: cert(loadServiceAccount()),
      });

export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);
