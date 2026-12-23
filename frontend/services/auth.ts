import axios from "axios";

import api from "./api";
import { AuthResponse, User } from "@/types/auth";

const TOKEN_KEY = "ia_token";
const USER_KEY = "ia_user";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function saveSession({ token, user }: AuthResponse) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function logout() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (data?.error?.message) return data.error.message;
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
      return String(data.detail[0].msg).replace(/^Value error, /, "");
    }
    if (!error.response) return "Cannot reach the server. Is the API running?";
  }
  return "Something went wrong. Please try again.";
}

export async function login(email: string, password: string): Promise<User> {
  const response = await api.post("/auth/login", { email, password });
  saveSession(response.data.data);
  return response.data.data.user;
}

export async function signup(
  name: string,
  email: string,
  password: string
): Promise<User> {
  const response = await api.post("/auth/signup", { name, email, password });
  saveSession(response.data.data);
  return response.data.data.user;
}

export async function fetchCurrentUser(): Promise<User> {
  const response = await api.get("/auth/me");
  return response.data.data;
}
