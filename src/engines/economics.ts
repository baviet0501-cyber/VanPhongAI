export interface UnitEconomicsInput {
  sellingPriceVnd: number;
  cogsVnd: number;
  platformFeeVnd: number;
  taxVnd: number;
  packagingCostVnd: number;
  codReturnRate: number;
  returnShippingFeeVnd: number;
  boxDamageCostVnd: number;
}

export interface UnitEconomicsResult {
  netMarginOnDeliveredVnd: number;
  lossPerReturnedOrderVnd: number;
  expectedGrossMarginPerPlacedOrderVnd: number;
  effectiveMarginRatio: number;
}

export interface CohortMonthPoint {
  arpu: number;
  grossMarginRatio: number;
  retainedFraction: number;
}

export interface PaybackInput {
  cacAllIn: number;
  runwayMonths: number;
  monthlyArpu?: number;
  grossMarginRatio?: number;
  cohortMonthlySeries?: CohortMonthPoint[];
}

export interface PaybackResult {
  months: number | null;
  status: "RECOVERED" | "UNRECOVERED" | "EXCEEDS_RUNWAY";
  cumulativeRecovered: number;
}

export function calcOrderUnitEconomics(input: UnitEconomicsInput): UnitEconomicsResult {
  const netMarginOnDeliveredVnd =
    input.sellingPriceVnd -
    input.cogsVnd -
    input.platformFeeVnd -
    input.taxVnd -
    input.packagingCostVnd;

  const lossPerReturnedOrderVnd = input.returnShippingFeeVnd + input.boxDamageCostVnd;

  const expectedGrossMarginPerPlacedOrderVnd =
    (1 - input.codReturnRate) * netMarginOnDeliveredVnd -
    input.codReturnRate * lossPerReturnedOrderVnd;

  const effectiveMarginRatio =
    input.sellingPriceVnd > 0 ? expectedGrossMarginPerPlacedOrderVnd / input.sellingPriceVnd : 0;

  return {
    netMarginOnDeliveredVnd,
    lossPerReturnedOrderVnd,
    expectedGrossMarginPerPlacedOrderVnd,
    effectiveMarginRatio
  };
}

export function calcGrossMarginPayback(input: PaybackInput): PaybackResult {
  if (input.cacAllIn <= 0) {
    return { months: 0, status: "RECOVERED", cumulativeRecovered: 0 };
  }

  // Cohort recovery mode: never extrapolate if cohort series has not actually recovered CAC
  if (input.cohortMonthlySeries && input.cohortMonthlySeries.length > 0) {
    let cumulative = 0;
    for (let idx = 0; idx < input.cohortMonthlySeries.length; idx++) {
      const point = input.cohortMonthlySeries[idx]!;
      cumulative += point.arpu * point.grossMarginRatio * point.retainedFraction;
      if (cumulative >= input.cacAllIn) {
        const monthNumber = idx + 1;
        return {
          months: monthNumber,
          status: monthNumber > input.runwayMonths ? "EXCEEDS_RUNWAY" : "RECOVERED",
          cumulativeRecovered: cumulative
        };
      }
    }
    return {
      months: null,
      status: "UNRECOVERED",
      cumulativeRecovered: cumulative
    };
  }

  // Steady-state monthly ARPU mode
  const monthlyGrossProfit = (input.monthlyArpu ?? 0) * (input.grossMarginRatio ?? 0);
  if (monthlyGrossProfit <= 0) {
    return { months: null, status: "UNRECOVERED", cumulativeRecovered: 0 };
  }

  const months = input.cacAllIn / monthlyGrossProfit;
  return {
    months,
    status: months > input.runwayMonths ? "EXCEEDS_RUNWAY" : "RECOVERED",
    cumulativeRecovered: input.cacAllIn
  };
}
