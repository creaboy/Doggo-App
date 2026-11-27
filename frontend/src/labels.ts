import { colors } from "./theme";
import { dangerOptions, featureOptions, interestOptions } from "./create/routeMetadata";

export const environmentLabels: Record<string, string> = {
  forest: "Forêt", fields: "Campagne", city: "Ville", beach: "Plage", mountain: "Montagne", mixed: "Mixte",
};
export const difficultyLabels: Record<string, string> = { easy: "Facile", moderate: "Modérée", sporty: "Sportive" };
export const freedomLabels: Record<string, string> = { free: "Sans laisse", partial: "Selon les portions", leash: "En laisse" };
export const featureLabels = featureOptions;

export const poiTypeLabels = interestOptions;

export const hazardTypeLabels: Record<string, string> = {
  ...dangerOptions, event: "Événement sur le parcours",
};

export const freedomColor = { free: colors.success, caution: colors.warning, leash: colors.error };
export const walkFreedomColor: Record<string, string> = { free: colors.success, partial: colors.warning, leash: colors.error };
export const walkColor = (walk: { environment: string; dog_freedom: string }) =>
  walk.environment === 'city' ? '#60A5FA' : walkFreedomColor[walk.dog_freedom] || colors.brandPrimary;

export function timeAgo(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso).getTime();
  const diff = Date.now() - d;
  const day = 86400000;
  if (!Number.isFinite(diff)) return "";
  if (diff < 60000) return "à l’instant";
  if (diff < 3600000) return `il y a ${Math.floor(diff / 60000)} min`;
  if (diff < day) return `il y a ${Math.floor(diff / 3600000)} h`;
  const days = Math.floor(diff / day);
  if (days < 30) return `il y a ${days} jour${days > 1 ? "s" : ""}`;
  return `il y a ${Math.floor(days / 30)} mois`;
}

export function formatDuration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function formatNumber(value: number, maximumFractionDigits = 2) {
  return value.toLocaleString("fr-FR", { maximumFractionDigits });
}
