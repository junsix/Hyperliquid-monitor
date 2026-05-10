import mappingJson from "./symbol-mapping.json";

export type SpotMap =
  | {
      source: "naver-foreign";
      code: string;
      currency: "USD";
      name?: string;
      exchange?: string;
    }
  | {
      source: "naver-domestic";
      code: string;
      currency: "KRW";
      name?: string;
    }
  | {
      source: "unsupported";
      reason: string;
    };

export const MAPPING = mappingJson as Record<string, SpotMap>;

export type SupportedMap = Exclude<SpotMap, { source: "unsupported" }>;

export function listSupported(): { hlSymbol: string; map: SupportedMap }[] {
  const out: { hlSymbol: string; map: SupportedMap }[] = [];
  for (const [hlSymbol, map] of Object.entries(MAPPING)) {
    if (map.source !== "unsupported") out.push({ hlSymbol, map });
  }
  return out;
}
