'use server';

import { refresh } from 'next/cache';
import * as admin from '@/lib/review/admin';
import type { ActionResult } from '@/lib/review/admin';

/**
 * Server actions for /review/admin. Each one is a thin wrapper: lib/review/admin.ts checks that the
 * caller is the admin and does the work; on success the page is refreshed so the panels show the
 * new state. Any payload can be POSTed to a server action, so nothing here trusts its arguments.
 */

async function thenRefresh<T extends ActionResult>(result: Promise<T>): Promise<T> {
  const r = await result;
  if (r.ok) refresh();
  return r;
}

export async function addReviewer(input: { name: string; email: string }) {
  return thenRefresh(admin.addReviewer(input));
}

export async function resetPassword(reviewerId: string) {
  return admin.resetPassword(reviewerId);
}

export async function removeReviewer(reviewerId: string) {
  return thenRefresh(admin.removeReviewer(reviewerId));
}

export async function setReviewing(reviewerId: string, on: boolean) {
  return thenRefresh(admin.setReviewing(reviewerId, on));
}

export async function makeAdmin(reviewerId: string) {
  return thenRefresh(admin.makeAdmin(reviewerId));
}

export async function runAssignment() {
  return thenRefresh(admin.runAssignment());
}

export async function moveApplication(applicationId: string, reviewerId: string) {
  return thenRefresh(admin.moveApplication(applicationId, reviewerId));
}

export async function setLocked(locked: boolean) {
  return thenRefresh(admin.setLocked(locked));
}

export async function setDeadline(text: string) {
  return thenRefresh(admin.setDeadline(text));
}
