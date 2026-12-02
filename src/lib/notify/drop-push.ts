import { removePushSubscription } from "./actions";

/**
 * Turns push off for this browser before the session ends, so a shared computer stops showing this user's
 * notifications to whoever sits down next. Best effort: the server also drops a subscription when its session
 * ends, so a failure here must not block signing out. Only looks at a worker that is already registered.
 */
export async function dropPush(): Promise<void> {
  try {
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    if (!sub) return;
    await removePushSubscription(sub.endpoint);
    await sub.unsubscribe();
  } catch {}
}
