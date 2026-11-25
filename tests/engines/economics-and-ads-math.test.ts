import { describe, it, expect } from "vitest";
import {
  calcOrderUnitEconomics,
  calcGrossMarginPayback
} from "../../src/engines/economics.js";
import {
  calcAdsBenchmarks,
  evaluateAdAction,
  diagnoseAdsDoctorPattern
} from "../../src/engines/ads-math.js";

describe("Vietnam COD Unit Economics & Gross-Margin Payback", () => {
  it("computes exact expected gross margin per placed order after Shopee/TikTok fees and COD return loss", () => {
    const res = calcOrderUnitEconomics({
      sellingPriceVnd: 250_000,
      cogsVnd: 90_000,
      platformFeeVnd: 45_000,
      taxVnd: 3_750,
      packagingCostVnd: 5_000,
      codReturnRate: 0.2,
      returnShippingFeeVnd: 20_000,
      boxDamageCostVnd: 5_000
    });

    // Successful order net = 250000 - 90000 - 45000 - 3750 - 5000 = 106,250
    // Expected = 0.8 * 106,250 - 0.2 * 25,000 = 85,000 - 5,000 = 80,000
    expect(res.netMarginOnDeliveredVnd).toBe(106_250);
    expect(res.expectedGrossMarginPerPlacedOrderVnd).toBe(80_000);
    expect(res.effectiveMarginRatio).toBeCloseTo(0.32, 4);
  });

  it("computes cohort Gross-Margin Payback and never extrapolates fake recovery when cohort has not paid back", () => {
    const unrecovered = calcGrossMarginPayback({
      cacAllIn: 6_000_000,
      runwayMonths: 6,
      cohortMonthlySeries: [
        { arpu: 1_500_000, grossMarginRatio: 0.8, retainedFraction: 1.0 },
        { arpu: 1_500_000, grossMarginRatio: 0.8, retainedFraction: 0.7 },
        { arpu: 1_500_000, grossMarginRatio: 0.8, retainedFraction: 0.5 }
      ]
    });
    expect(unrecovered.status).toBe("UNRECOVERED");
    expect(unrecovered.months).toBeNull();

    const exceedsRunway = calcGrossMarginPayback({
      cacAllIn: 4_500_000,
      monthlyArpu: 1_000_000,
      grossMarginRatio: 0.5,
      runwayMonths: 6
    });
    // 4.5M / 0.5M = 9 months > 6 months runway
    expect(exceedsRunway.months).toBe(9);
    expect(exceedsRunway.status).toBe("EXCEEDS_RUNWAY");
  });
});

describe("TCPL Benchmarks, 2-Stage Kill/Scale Tree & Ads Doctor", () => {
  it("calculates Breakeven CPL, TCPL, Max Active Ads ceiling, and 80/20 budget split", () => {
    const bench = calcAdsBenchmarks({
      averageContractOrOrderValue: 2_000_000,
      leadToCloseRate: 0.25,
      grossMarginRatio: 0.6,
      targetProfitKeepRatio: 0.3333333333,
      dailyAdBudget: 1_000_000
    });

    // Breakeven CPL = 2,000,000 * 0.25 * 0.6 = 300,000
    // TCPL = 300,000 * (2/3) = 200,000
    // Max Active Ads = floor((1,000,000 * 14) / (2 * 200,000)) = floor(14,000,000 / 400,000) = 35
    expect(bench.breakevenCpl).toBeCloseTo(300_000, 0);
    expect(bench.tcpl).toBeCloseTo(200_000, 0);
    expect(bench.maxActiveAds).toBe(35);
    expect(bench.scalingDailyBudget).toBe(800_000);
    expect(bench.testingDailyBudget).toBe(200_000);
  });

  it("enforces all branches of the 2-Stage Kill & Scale Tree including Never-Pause-Without-Replacement", () => {
    const tcpl = 100_000;

    // 1. Delivery Kill on Day 7 when starved of spend
    expect(
      evaluateAdAction(
        {
          adId: "ad-1",
          cellId: "MA-H1-A",
          daysRunning: 7,
          spend: 40_000,
          dailySetBudget: 400_000,
          activeAdsInSet: 2,
          impressions: 500,
          outboundClicks: 5,
          video3sViews: 100,
          leads: 0,
          qualifiedLeads: 0,
          recent7dQualifiedLeads: 0,
          frequency: 1.1
        },
        tcpl,
        true
      ).action
    ).toBe("DELIVERY_KILL");

    // 2. Under 3x TCPL -> Wait for statistical confidence
    expect(
      evaluateAdAction(
        {
          adId: "ad-2",
          cellId: "MA-H1-B",
          daysRunning: 5,
          spend: 220_000,
          dailySetBudget: 400_000,
          activeAdsInSet: 4,
          impressions: 5000,
          outboundClicks: 60,
          video3sViews: 1500,
          leads: 1,
          qualifiedLeads: 1,
          recent7dQualifiedLeads: 1,
          frequency: 1.3
        },
        tcpl,
        true
      ).action
    ).toBe("WAIT_MORE_DATA_UNDER_3X_TCPL");

    // 3. >= 3x TCPL and 0 Leads -> Abandon Concept
    expect(
      evaluateAdAction(
        {
          adId: "ad-3",
          cellId: "MA-H2-A",
          daysRunning: 10,
          spend: 320_000,
          dailySetBudget: 400_000,
          activeAdsInSet: 4,
          impressions: 9000,
          outboundClicks: 90,
          video3sViews: 2000,
          leads: 0,
          qualifiedLeads: 0,
          recent7dQualifiedLeads: 0,
          frequency: 1.5
        },
        tcpl,
        true
      ).action
    ).toBe("ABANDON_CONCEPT");

    // 4. Cost > 1.5x TCPL with active conversions BUT no replacement ready -> Hold!
    expect(
      evaluateAdAction(
        {
          adId: "ad-4",
          cellId: "MA-H2-B",
          daysRunning: 14,
          spend: 680_000,
          dailySetBudget: 400_000,
          activeAdsInSet: 4,
          impressions: 18000,
          outboundClicks: 220,
          video3sViews: 5500,
          leads: 5,
          qualifiedLeads: 4,
          recent7dQualifiedLeads: 2,
          frequency: 1.8
        },
        tcpl,
        false
      ).action
    ).toBe("HOLD_NO_REPLACEMENT_YET");

    // 5. Meets all 5 Graduation Criteria -> Graduate to Scaling CBO (+20% per 5 days cap)
    const grad = evaluateAdAction(
      {
        adId: "ad-5",
        cellId: "MA-H3-A",
        daysRunning: 15,
        spend: 540_000,
        dailySetBudget: 400_000,
        activeAdsInSet: 4,
        impressions: 25000,
        outboundClicks: 450,
        video3sViews: 9000,
        leads: 8,
        qualifiedLeads: 6,
        recent7dQualifiedLeads: 3,
        frequency: 1.6
      },
      tcpl,
      true
    );
    expect(grad.action).toBe("GRADUATE_TO_SCALING_CBO");
    expect(grad.maxSafeScaleStepPct).toBe(0.2);
  });

  it("handles zero impressions/clicks safely without NaN and detects Creative Fatigue when frequency >= 3.5", () => {
    const zeroDiag = diagnoseAdsDoctorPattern({
      impressions: 0,
      outboundClicks: 0,
      video3sViews: 0,
      leads: 0,
      spend: 0,
      frequency: 0,
      tcpl: 100_000
    });
    expect(zeroDiag.pattern).toBe("INSUFFICIENT_DATA");
    expect(zeroDiag.outboundCtr).toBeNull();
    expect(zeroDiag.hookRate3s).toBeNull();

    const fatigueDiag = diagnoseAdsDoctorPattern({
      impressions: 40_000,
      outboundClicks: 280,
      video3sViews: 10_000,
      leads: 3,
      spend: 600_000,
      frequency: 3.8,
      tcpl: 100_000
    });
    expect(fatigueDiag.pattern).toBe("AUDIENCE_SATURATION_FATIGUE");
  });
});
