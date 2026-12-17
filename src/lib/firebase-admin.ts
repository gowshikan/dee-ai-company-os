import "server-only";

import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

let cachedApp: ReturnType<typeof initializeApp> | undefined;

function loadServiceAccount(): ServiceAccount {
  const envValue = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

  if (envValue) {
    try {
      return JSON.parse(envValue) as ServiceAccount;
    } catch {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY must contain valid service-account JSON.");
    }
  }

  const localPath = path.join(process.cwd(), "private", "firebase-service-account.json");
  if (existsSync(localPath)) {
    return JSON.parse(readFileSync(localPath, "utf8")) as ServiceAccount;
  }

  throw new Error("Firebase Admin credentials missing. Configure FIREBASE_SERVICE_ACCOUNT_KEY for this Vercel environment.");
}

function getAdminApp() {
  if (cachedApp) return cachedApp;
  cachedApp = getApps().length > 0
    ? getApp()
    : initializeApp({ credential: cert(loadServiceAccount()) });
  return cachedApp;
}

// Initialize only when an API route actually uses Admin SDK. This prevents
// Next.js build-time route analysis from requiring production secrets.
function lazyProxy<T extends object>(getTarget: () => T): T {
  return new Proxy({} as T, {
    get(_target, property) {
      const target = getTarget();
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export const adminAuth = lazyProxy<Auth>(() => getAuth(getAdminApp()));
export const adminDb = lazyProxy<Firestore>(() => getFirestore(getAdminApp()));
