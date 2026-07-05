export type TeixiptlaState =
  | "rupture"
  | "imminent_rupture"
  | "pressure_building"
  | "range_bound"
  | "cooldown"
  | "no_data";

export interface TickerState {
  symbol: string;
  label: string;
  state: TeixiptlaState;
  spot: number | null;
  iv: number | null;
  hv: number | null;
  iv_rank: number | null;
  iv_percentile: number | null;
  put_wall: number | null;
  call_wall: number | null;
  meta: Record<string, unknown>;
}

export interface TickerUniverseResponse {
  universe_name: string;
  updated_at: string;
  tickers: TickerState[];
}
