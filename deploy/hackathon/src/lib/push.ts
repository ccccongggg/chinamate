import { requestJson } from './fetcher';

/** 浏览器推送能力状态——UI 必须展示真实状态，不做假开关。 */
export type PushSupport =
  | 'unsupported'
  | 'blocked'
  | 'granted'
  | 'default';

export interface PushSubscriptionResult {
  ok: boolean;
  /** `not_configured` 表示服务端没给 VAPID 公钥，属于真实未上线能力。 */
  reason?: 'not_configured' | 'permission_denied' | 'unsupported' | 'subscribe_failed';
  endpoint?: string;
}

export function getPushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return 'unsupported';
  }
  switch (Notification.permission) {
    case 'granted':
      return 'granted';
    case 'denied':
      return 'blocked';
    default:
      return 'default';
  }
}

/** 请求浏览器授权，返回请求后的真实状态。 */
export async function requestPushPermission(): Promise<PushSupport> {
  if (getPushSupport() === 'unsupported') return 'unsupported';
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') return 'granted';
    if (permission === 'denied') return 'blocked';
    return 'default';
  } catch {
    return 'default';
  }
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return buffer;
}

/**
 * 真正尝试注册 Service Worker + Push 订阅，并把订阅上报给后端。
 *
 * 没有 `NEXT_PUBLIC_VAPID_PUBLIC_KEY` 时不会伪造成功，而是返回 `not_configured`，
 * 由 UI 明确告知「授权已拿到，但服务端还没开推送」。
 */
export async function subscribeToPush(): Promise<PushSubscriptionResult> {
  const support = getPushSupport();
  if (support === 'unsupported') return { ok: false, reason: 'unsupported' };
  if (support === 'blocked') return { ok: false, reason: 'permission_denied' };

  const permission = support === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: 'permission_denied' };

  const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapidKey) return { ok: false, reason: 'not_configured' };

  try {
    const registration = await navigator.serviceWorker.register('/sw.js');
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      }));

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
      return { ok: false, reason: 'subscribe_failed' };
    }

    await requestJson('/push/subscriptions', {
      method: 'POST',
      body: {
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        user_agent: navigator.userAgent.slice(0, 512),
        browser: 'web',
      },
    });

    return { ok: true, endpoint: json.endpoint };
  } catch {
    return { ok: false, reason: 'subscribe_failed' };
  }
}
