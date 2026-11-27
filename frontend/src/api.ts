import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export const API_URL = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;

const TOKEN_KEY = "doggo_token";

let inMemoryToken: string | null = null;

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const legacyMessages: Record<string, string> = {
  "Missing token": "Connecte-toi pour continuer.",
  "Invalid session": "Session invalide. Reconnecte-toi.",
  "Session expired": "Ta session a expiré. Reconnecte-toi.",
  "User not found": "Compte introuvable.",
  "Email already registered": "Cette adresse e-mail est déjà utilisée.",
  "Invalid credentials": "Adresse e-mail ou mot de passe incorrect.",
  "Walk not found": "Balade introuvable.",
  "Not Found": "Service introuvable.",
  "Not found": "Élément introuvable.",
  "Invalid stars": "La note doit être comprise entre 1 et 5 étoiles.",
  "Empty comment": "Écris un commentaire avant de le publier.",
};

export async function getToken(): Promise<string | null> {
  if (inMemoryToken) return inMemoryToken;
  try {
    if (Platform.OS === "web") {
      const t = typeof window !== "undefined" ? window.localStorage.getItem(TOKEN_KEY) : null;
      inMemoryToken = t;
      return t;
    }
    const t = await SecureStore.getItemAsync(TOKEN_KEY);
    inMemoryToken = t;
    return t;
  } catch {
    return null;
  }
}

export async function setToken(t: string | null) {
  inMemoryToken = t;
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        if (t) window.localStorage.setItem(TOKEN_KEY, t);
        else window.localStorage.removeItem(TOKEN_KEY);
      }
      return;
    }
    if (t) await SecureStore.setItemAsync(TOKEN_KEY, t);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {}
}

export async function api(path: string, opts: RequestInit = {}) {
  const token = await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as any),
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${path}`, { ...opts, headers }).catch(error => {
    if (opts.signal?.aborted) throw error;
    throw new ApiError(0, "Connexion au serveur impossible. Vérifie ta connexion et réessaie.");
  });
  if (res.status === 401) {
    await setToken(null);
  }
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; }
  catch {
    if (res.ok) throw new ApiError(res.status, "Le serveur a renvoyé une réponse illisible.");
  }
  if (!res.ok) {
    const detail = typeof data?.detail === "string" ? data.detail : "";
    const fallback = res.status === 422 ? "Certaines informations sont invalides. Vérifie les champs et réessaie."
      : `Le serveur n’a pas pu traiter la demande (code ${res.status}).`;
    throw new ApiError(res.status, legacyMessages[detail] || detail || fallback);
  }
  return data;
}
