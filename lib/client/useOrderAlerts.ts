"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { AdminOrderDTO } from "@/lib/server/services/admin-orders";
import { summarizeItems } from "./live";

const KEY = "admin:alerts:v1";
type Prefs = { sound: boolean; notify: boolean; loaded: boolean; supported: boolean };
type Action = { type: "load"; sound: boolean; notify: boolean; supported: boolean } | { type: "sound"; on: boolean } | { type: "notify"; on: boolean };

function reducer(s: Prefs, a: Action): Prefs {
  switch (a.type) {
    case "load": return { sound: a.sound, notify: a.notify, supported: a.supported, loaded: true };
    case "sound": return { ...s, sound: a.on };
    case "notify": return { ...s, notify: a.on };
  }
}

/**
 * Opt-in attention helpers. Browsers only allow audio/notifications after a user gesture,
 * so both are toggles that the staff member taps once (and the choice is remembered).
 */
export function useOrderAlerts() {
  const [prefs, dispatch] = useReducer(reducer, { sound: false, notify: false, loaded: false, supported: false });
  const ctxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    let sound = false, notify = false;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      sound = saved.sound === true;
      // permission may have been revoked since: only honour "on" if still granted
      notify = saved.notify === true && "Notification" in window && Notification.permission === "granted";
    } catch { /* ignore */ }
    // `supported` is resolved here, not during render, so server and first client render match
    dispatch({ type: "load", sound, notify, supported: "Notification" in window });
  }, []);

  useEffect(() => {
    if (!prefs.loaded) return;
    try { localStorage.setItem(KEY, JSON.stringify({ sound: prefs.sound, notify: prefs.notify })); } catch { /* ignore */ }
  }, [prefs]);

  // A page reload leaves the AudioContext suspended until the next tap: resume on any interaction
  useEffect(() => {
    const resume = () => { void ctxRef.current?.resume(); };
    window.addEventListener("pointerdown", resume);
    return () => window.removeEventListener("pointerdown", resume);
  }, []);

  const beep = useCallback(() => {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = (ctxRef.current ??= new Ctor());
      void ctx.resume();
      [0, 0.28].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.22);
      });
    } catch { /* audio unavailable: visual alert still works */ }
  }, []);

  const toggleSound = useCallback(() => {
    const on = !prefs.sound;
    dispatch({ type: "sound", on });
    if (on) beep(); // inside the tap: unlocks audio and confirms the volume
  }, [prefs.sound, beep]);

  const toggleNotify = useCallback(async (): Promise<string | null> => {
    if (prefs.notify) { dispatch({ type: "notify", on: false }); return null; }
    if (!("Notification" in window)) return "This browser doesn't support notifications.";
    const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (perm !== "granted") return "Notifications are blocked. Allow them in the browser's site settings.";
    dispatch({ type: "notify", on: true });
    return null;
  }, [prefs.notify]);

  /** Called for each genuinely new order. */
  const alertNewOrder = useCallback((order: AdminOrderDTO) => {
    if (prefs.sound) beep();
    if (prefs.notify && "Notification" in window && Notification.permission === "granted" && document.hidden) {
      new Notification(`New order #${order.orderNumber}`, { body: summarizeItems(order), tag: order.id });
    }
  }, [prefs.sound, prefs.notify, beep]);

  return { sound: prefs.sound, notify: prefs.notify, notifySupported: prefs.supported, toggleSound, toggleNotify, alertNewOrder };
}
