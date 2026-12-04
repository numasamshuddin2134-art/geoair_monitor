/**
 * Browser Web Push / Desktop Notification utility for GeoAir Monitor
 */

export type PushPermissionState = NotificationPermission | "unsupported";

export function getPushPermissionStatus(): PushPermissionState {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestPushPermission(): Promise<PushPermissionState> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function triggerBrowserPushNotification(params: {
  title: string;
  body: string;
  tag?: string;
}): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  if (Notification.permission !== "granted") {
    return false;
  }

  try {
    const notification = new Notification(params.title, {
      body: params.body,
      tag: params.tag,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
