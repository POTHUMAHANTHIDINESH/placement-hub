/** Empty in dev and docker (same origin via proxy). Set VITE_API_URL when the API lives on another domain. */
export const API_BASE: string = import.meta.env.VITE_API_URL ?? '';
const TOKEN_KEY = 'placementhub.token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string | null) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

export async function api<T = void>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token && !path.startsWith('/auth/')) onUnauthorized?.();
    throw new ApiError(res.status, data.error ?? 'Something went wrong. Try again.');
  }
  return data as T;
}

export interface User { id: number; name: string; email: string; role: string }
export interface Paged<T> { items: T[]; total: number; page: number; pages: number }
export interface Stats { students: number; problemsSolved: number; mockInterviews: number; experiences: number }
export type Difficulty = 'easy' | 'medium' | 'hard';
export interface Problem { id: number; title: string; topic: string; difficulty: Difficulty; link: string | null; solvedOn: string }
export interface Summary {
  total: number;
  byDifficulty: Record<Difficulty, number>;
  byTopic: { topic: string; count: number }[];
  streak: { current: number; longest: number };
  activity: { date: string; count: number }[];
}
export interface LeaderRow { rank: number; userId: number; name: string; solved: number; score: number }
export interface Slot {
  id: number; topic: string; startsAt: string; endsAt: string; hostId: number; hostName: string;
  booked: boolean; bookedByMe: boolean;
}
export interface Schedule {
  hosting: { id: number; topic: string; startsAt: string; endsAt: string; bookingId: number | null; studentName: string | null }[];
  booked: { bookingId: number; slotId: number; topic: string; startsAt: string; endsAt: string; hostName: string }[];
}
export interface Experience {
  id: number; company: string; role: string; year: number; difficulty: Difficulty;
  outcome: 'selected' | 'rejected' | 'waiting'; title: string; body: string;
  createdAt: string; authorId: number; authorName: string;
}

export const TOPICS = [
  'Arrays', 'Strings', 'Linked List', 'Stacks & Queues', 'Trees', 'Graphs', 'Dynamic Programming',
  'Greedy', 'Binary Search', 'Recursion & Backtracking', 'Heaps', 'Math', 'Bit Manipulation', 'Other',
];
