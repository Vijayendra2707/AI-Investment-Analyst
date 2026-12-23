// Mirrors api/routers/ml.py and ML/src/predict.py

export type HorizonKey = "1M" | "3M" | "6M" | "12M";
export type SignalStatus = "validated" | "promising" | "weak_evidence" | "no_edge";

export const HORIZON_LABELS: Record<HorizonKey, string> = {
  "1M": "1 month",
  "3M": "3 months",
  "6M": "6 months",
  "12M": "12 months",
};

export const HORIZON_GROUPS: { key: "short_term" | "long_term"; label: string; horizons: HorizonKey[] }[] = [
  { key: "short_term", label: "Short term", horizons: ["1M", "3M", "6M"] },
  { key: "long_term", label: "Long term", horizons: ["12M"] },
];

export interface MarketAcceptance {
  walk_forward_mean_ic: number | null;
  holdout_mean_ic: number | null;
  mean_ic_above_minimum: boolean;
  positive_ic_in_most_folds: boolean;
  beats_momentum_baseline: boolean;
  holdout_ic_positive: boolean;
  holdout_net_active_return_positive: boolean;
  passes_all: boolean;
  holdout_independent_periods: number;
  status: SignalStatus;
}

export interface MarketEvaluation {
  holdout_mean_ic: number | null;
  holdout_ic_95ci: [number, number] | null;
  walk_forward_ics: (number | null)[];
  momentum_baseline_holdout_ic: number | null;
}

export interface HorizonInfo {
  horizon_trading_days: number;
  selected_model: string;
  train_period: [string, string];
  holdout_period: [string, string] | null;
  status: Record<string, SignalStatus>;
  acceptance: Record<string, MarketAcceptance>;
  evaluation: Record<string, MarketEvaluation>;
}

export interface MlModelInfo {
  model_name: string;
  model_version: string;
  trained_at: string;
  target: string;
  status_note: string;
  horizons: Partial<Record<HorizonKey, HorizonInfo>>;
  as_of: Record<string, string>;
  generated_at: string;
  stale: boolean;
}

export interface MlDriver {
  feature: string;
  /** 0-1 percentile of this feature among same-market stocks on the date */
  cross_sectional_rank: number | null;
  contribution: number;
}

export interface HorizonPrediction {
  score: number;
  percentile: number;
  rank: number;
  universe_size: number;
  drivers?: MlDriver[];
}

export interface MlPrediction {
  ticker: string;
  market: string;
  sector: string | null;
  as_of: string;
  horizons: Partial<Record<HorizonKey, HorizonPrediction>>;
}

export interface MlSignal {
  model: MlModelInfo;
  prediction: MlPrediction;
}

export interface MlRankingRow extends Omit<HorizonPrediction, "drivers"> {
  ticker: string;
  market: string;
  sector: string | null;
  as_of: string;
}

export interface MlRankings {
  model: MlModelInfo;
  horizon: HorizonKey;
  rankings: MlRankingRow[];
}
