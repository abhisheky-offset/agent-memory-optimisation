export interface ITokenBudget {
  total: number;
  stm_ratio: number;
  summary_ratio: number;
  vector_ratio: number;
  system_ratio: number;
}

export interface ITokenAllocation {
  stm: number;
  summary: number;
  vector: number;
  system: number;
  total: number;
}
