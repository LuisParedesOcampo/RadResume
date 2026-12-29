/** Suggested parameters for each site, exported from presets.py by scripts/export_reference.py. */
import data from "./data/presets.json";
import review from "./data/presets-review.json";

export interface Preset {
  category: number;
  tumourAb: number;
  kFactor: number; // BED, Gy/day
  tDelay: number; // days
  evidence: string;
  basis: string;
  sources: { label: string; url: string }[];
}

export const PRESETS = data.presets as Record<string, Preset>;
/** Evidence level of the presets whose K is an assumption, not a published value. */
export const ASSUMED = data.assumed;
/** Date (YYYY-MM-DD) of the last literature review of the presets. Change it only after a real review. */
export const LAST_REVIEWED = review.lastReviewed;
