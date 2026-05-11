// Shared type definitions for Transit Pulse.
// Populated as features are built; kept here so future modules have a single import target.

export type CtaRouteCode = "Red" | "Blue" | "Brn" | "G" | "Org" | "P" | "Pink" | "Y";

export interface RawCtaTrain {
  rn: string;
  destSt?: string;
  destNm?: string;
  trDr?: string;
  nextStaId?: string;
  nextStpId?: string;
  nextStaNm?: string;
  prdt?: string;
  arrT?: string;
  isApp: "0" | "1";
  isDly: "0" | "1";
  flagStop?: string;
  lat: string;
  lon: string;
  heading: string;
}

export interface RawCtaRoute {
  "@name": CtaRouteCode;
  train: RawCtaTrain | RawCtaTrain[];
}

export interface RawCtaPositionsResponse {
  ctatt: {
    tmst: string;
    errCd: string;
    errNm: string | null;
    route?: RawCtaRoute | RawCtaRoute[];
  };
}
