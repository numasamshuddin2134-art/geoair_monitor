import { initializeApp, getApps, getApp } from "firebase/app";
import { getDatabase, ref, get, set, remove } from "firebase/database";
import { AlertSubscription } from "../types/alerts";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "geoair-monitor.firebaseapp.com",
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL || "https://geoair-monitor-default-rtdb.firebaseio.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "geoair-monitor",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "geoair-monitor.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "331339670214",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "",
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const database = getDatabase(app);

let localSubscriptions: AlertSubscription[] = [];

function sanitizeKey(key: string): string {
  return key.replace(/[.#$\[\]]/g, "_");
}

function withTimeout<T>(promise: Promise<T>, fallback: T, ms: number = 2000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export class AlertSubscriptionsService {
  async getSubscriptions(): Promise<AlertSubscription[]> {
    try {
      const dbResult = await withTimeout(
        (async () => {
          const snapshot = await get(ref(database, "alert_subscriptions"));
          if (snapshot.exists()) {
            const val = snapshot.val() as Record<string, AlertSubscription>;
            const list = Object.values(val).sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
            localSubscriptions = list;
            return list;
          }
          return localSubscriptions;
        })(),
        localSubscriptions
      );
      return dbResult;
    } catch {
      return localSubscriptions;
    }
  }

  async addSubscription(
    input: Omit<AlertSubscription, "id" | "createdAt">
  ): Promise<AlertSubscription> {
    const id = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record: AlertSubscription = {
      ...input,
      id,
      createdAt: new Date().toISOString(),
    };

    localSubscriptions = [record, ...localSubscriptions];

    try {
      const safeId = sanitizeKey(id);
      await withTimeout(set(ref(database, `alert_subscriptions/${safeId}`), record), undefined);
    } catch (e) {
      console.warn("[AlertSubscriptions] Error saving subscription:", e);
    }

    return record;
  }

  async updateSubscription(
    id: string,
    patch: Partial<AlertSubscription>
  ): Promise<AlertSubscription | null> {
    const list = await this.getSubscriptions();
    const existing = list.find((s) => s.id === id);
    if (!existing) return null;

    const updated: AlertSubscription = { ...existing, ...patch, id };
    localSubscriptions = list.map((s) => (s.id === id ? updated : s));

    try {
      const safeId = sanitizeKey(id);
      await withTimeout(set(ref(database, `alert_subscriptions/${safeId}`), updated), undefined);
    } catch (e) {
      console.warn("[AlertSubscriptions] Error updating subscription:", e);
    }

    return updated;
  }

  async deleteSubscription(id: string): Promise<void> {
    localSubscriptions = localSubscriptions.filter((s) => s.id !== id);
    try {
      const safeId = sanitizeKey(id);
      await withTimeout(remove(ref(database, `alert_subscriptions/${safeId}`)), undefined);
    } catch (e) {
      console.warn("[AlertSubscriptions] Error deleting subscription:", e);
    }
  }
}

export const alertSubscriptionsService = new AlertSubscriptionsService();
