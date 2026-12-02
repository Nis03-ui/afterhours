export type CharacterArchetype =
  | "PRODIGY"
  | "PREDATOR"
  | "IRON_WALL"
  | "PHANTOM"
  | "AWAKENING";

export type CharacterCondition =
  | "INSUFFICIENT_DATA"
  | "NO_SCHEDULED_QUESTS"
  | "RECOVERING"
  | "BUILDING"
  | "READY"
  | "PEAK";

export type PerformanceCategory =
  | "DISCIPLINE"
  | "FOCUS"
  | "LEARNING"
  | "WELLNESS"
  | "FITNESS"
  | "ORGANIZATION";

export interface QuestPerformanceRecord {
  date: string;
  category: PerformanceCategory;
  completed: boolean;
}

interface RateMetric {
  rate: number | null;
  completed: number;
  opportunities: number;
  activeDays: number;
}

export interface PerformanceMetrics {
  completion: RateMetric;
  consistency: RateMetric;
  discipline: RateMetric;
  focus: RateMetric;
  learning: RateMetric;
  fitness: RateMetric;
  wellness: RateMetric;
  strength: RateMetric;
  intelligence: RateMetric;
  activeDays: number;
  totalOpportunities: number;
  totalCompleted: number;
}

export interface CharacterPerformanceInput {
  current: QuestPerformanceRecord[];
  previous: QuestPerformanceRecord[];
  currentWindowDays: number;
  previousWindowDays: number;
}

export interface CharacterPerformanceResult {
  archetype: CharacterArchetype | null;
  condition: CharacterCondition;
  evidenceLevel: "FORMING" | "EMERGING" | "ESTABLISHED";
  current: PerformanceMetrics;
  previous: PerformanceMetrics | null;
  improvement: number | null;
  archetypeReason: string;
  strongestAttributes: { name: string; rate: number }[];
  needsWork: { name: string; rate: number } | null;
  evolutionAction: string;
  dailyPerformance: {
    date: string;
    rate: number | null;
    completed: number;
    opportunities: number;
  }[];
}

interface Candidate {
  archetype: CharacterArchetype;
  score: number;
  reason: string;
}

const categoryMetrics = [
  { name: "discipline", categories: ["DISCIPLINE"] },
  { name: "focus", categories: ["FOCUS"] },
  { name: "learning", categories: ["LEARNING"] },
  { name: "fitness", categories: ["FITNESS"] },
  { name: "wellness", categories: ["WELLNESS", "ORGANIZATION"] },
] as const;

const domainNames: Record<string, string> = {
  discipline: "Discipline",
  focus: "Focus",
  learning: "Intelligence",
  fitness: "Strength",
  wellness: "Consistency",
};

const tieBreakOrder: CharacterArchetype[] = [
  "AWAKENING",
  "PRODIGY",
  "PREDATOR",
  "IRON_WALL",
  "PHANTOM",
];

function metricForRecords(records: QuestPerformanceRecord[]): RateMetric {
  const completed = records.filter((record) => record.completed).length;
  const activeDays = new Set(records.map((record) => record.date)).size;
  return {
    rate: records.length === 0 ? null : completed / records.length,
    completed,
    opportunities: records.length,
    activeDays,
  };
}

export function calculatePerformanceMetrics(
  records: QuestPerformanceRecord[],
): PerformanceMetrics {
  const byCategory = new Map<string, QuestPerformanceRecord[]>();
  const byDay = new Map<string, QuestPerformanceRecord[]>();
  for (const record of records) {
    const categoryRecords = byCategory.get(record.category) ?? [];
    categoryRecords.push(record);
    byCategory.set(record.category, categoryRecords);

    const dayRecords = byDay.get(record.date) ?? [];
    dayRecords.push(record);
    byDay.set(record.date, dayRecords);
  }

  const consistencyRecords = [...byDay.values()].map((dayRecords) => ({
    date: dayRecords[0]?.date ?? "",
    category: "DISCIPLINE" as const,
    completed: dayRecords.every((record) => record.completed),
  }));
  const completion = metricForRecords(records);
  const consistency = metricForRecords(consistencyRecords);
  const categoryMetric = (categoryNames: readonly string[]) =>
    metricForRecords(
      categoryNames.flatMap((category) => byCategory.get(category) ?? []),
    );

  return {
    completion,
    consistency,
    discipline: categoryMetric(["DISCIPLINE"]),
    focus: categoryMetric(["FOCUS"]),
    learning: categoryMetric(["LEARNING"]),
    fitness: categoryMetric(["FITNESS"]),
    wellness: categoryMetric(["WELLNESS", "ORGANIZATION"]),
    intelligence: categoryMetric(["LEARNING"]),
    strength: categoryMetric(["FITNESS"]),
    activeDays: byDay.size,
    totalOpportunities: records.length,
    totalCompleted: completion.completed,
  };
}

function roundedScore(score: number): number {
  return Math.round(score * 10_000) / 10_000;
}

function rate(metric: RateMetric): number {
  return metric.rate ?? 0;
}

function hasDomainEvidence(metric: RateMetric): boolean {
  return metric.opportunities >= 5 && metric.activeDays >= 4;
}

function selectArchetype(
  metrics: PerformanceMetrics,
  previousMetrics: PerformanceMetrics | null,
  windowDays: number,
  previousWindowDays: number,
): Candidate | null {
  if (
    windowDays < 7 ||
    metrics.totalOpportunities < 5 ||
    metrics.activeDays < 4 ||
    metrics.completion.rate === null
  ) {
    return null;
  }

  const candidates: Candidate[] = [];
  const overall = rate(metrics.completion);

  if (
    hasDomainEvidence(metrics.learning) &&
    rate(metrics.learning) >= 0.75
  ) {
    candidates.push({
      archetype: "PRODIGY",
      score: roundedScore(rate(metrics.learning)),
      reason: `Learning quests are ${Math.round(rate(metrics.learning) * 100)}% complete across ${metrics.learning.opportunities} scheduled opportunities, above the 75% evidence threshold.`,
    });
  }

  if (
    hasDomainEvidence(metrics.focus) &&
    rate(metrics.focus) >= 0.72 &&
    overall >= 0.65
  ) {
    candidates.push({
      archetype: "PREDATOR",
      score: roundedScore(0.6 * rate(metrics.focus) + 0.4 * overall),
      reason: `Focus quests are ${Math.round(rate(metrics.focus) * 100)}% complete and overall completion is ${Math.round(overall * 100)}%, showing sustained execution.`,
    });
  }

  if (
    hasDomainEvidence(metrics.discipline) &&
    rate(metrics.discipline) >= 0.7 &&
    rate(metrics.consistency) >= 0.65
  ) {
    candidates.push({
      archetype: "IRON_WALL",
      score: roundedScore(
        0.55 * rate(metrics.discipline) + 0.45 * rate(metrics.consistency),
      ),
      reason: `Discipline quests are ${Math.round(rate(metrics.discipline) * 100)}% complete, with ${Math.round(rate(metrics.consistency) * 100)}% of active training days fully completed.`,
    });
  }

  const domainMetrics = categoryMetrics.map(({ name }) => ({
    name,
    metric: metrics[name],
  }));
  const evidencedDomains = domainMetrics.filter(
    ({ metric }) => metric.opportunities >= 3 && metric.activeDays >= 3,
  );
  if (evidencedDomains.length >= 3) {
    const domainRates = evidencedDomains.map(({ metric }) => rate(metric));
    const average =
      domainRates.reduce((sum, value) => sum + value, 0) /
      domainRates.length;
    const spread = Math.max(...domainRates) - Math.min(...domainRates);
    if (average >= 0.62 && spread <= 0.2 && overall >= 0.6) {
      candidates.push({
        archetype: "PHANTOM",
        score: roundedScore(0.6 * average + 0.4 * (1 - spread)),
        reason: `${evidencedDomains.length} measured attributes average ${Math.round(average * 100)}% completion with only ${Math.round(spread * 100)} percentage points between strongest and weakest.`,
      });
    }
  }

  if (
    previousMetrics &&
    previousWindowDays >= 7 &&
    previousMetrics.totalOpportunities >= 5 &&
    previousMetrics.activeDays >= 4 &&
    metrics.completion.opportunities >= 5 &&
    metrics.completion.activeDays >= 4 &&
    previousMetrics.completion.rate !== null
  ) {
    const improvement = overall - rate(previousMetrics.completion);
    if (improvement >= 0.15 && overall >= 0.55) {
      candidates.push({
        archetype: "AWAKENING",
        score: roundedScore(Math.min(1, 0.7 + improvement)),
        reason: `Completion improved from ${Math.round(rate(previousMetrics.completion) * 100)}% to ${Math.round(overall * 100)}% across two measured 14-day periods.`,
      });
    }
  }

  candidates.sort((left, right) => {
    const scoreDifference = right.score - left.score;
    if (scoreDifference !== 0) return scoreDifference;
    return (
      tieBreakOrder.indexOf(left.archetype) -
      tieBreakOrder.indexOf(right.archetype)
    );
  });
  return candidates[0] ?? null;
}

function conditionFor(
  metrics: PerformanceMetrics,
  windowDays: number,
): CharacterCondition {
  if (windowDays >= 7 && metrics.totalOpportunities === 0) {
    return "NO_SCHEDULED_QUESTS";
  }
  if (
    windowDays < 7 ||
    metrics.totalOpportunities < 5 ||
    metrics.activeDays < 4
  ) {
    return "INSUFFICIENT_DATA";
  }
  if (metrics.completion.rate === null) return "NO_SCHEDULED_QUESTS";

  const completionRate = rate(metrics.completion);
  if (completionRate >= 0.9 && rate(metrics.consistency) >= 0.8) return "PEAK";
  if (completionRate >= 0.75 && rate(metrics.consistency) >= 0.6) return "READY";
  if (completionRate >= 0.55) return "BUILDING";
  return "RECOVERING";
}

function metricsForWindow(
  records: QuestPerformanceRecord[],
  startDay: string,
  endDay: string,
): QuestPerformanceRecord[] {
  return records.filter(
    (record) => record.date >= startDay && record.date <= endDay,
  );
}

export function evaluateCharacterPerformance(
  input: CharacterPerformanceInput,
): CharacterPerformanceResult {
  const current = calculatePerformanceMetrics(input.current);
  const previous =
    input.previousWindowDays > 0
      ? calculatePerformanceMetrics(input.previous)
      : null;
  const previousCandidate =
    previous &&
    input.previousWindowDays >= 7 &&
    previous.totalOpportunities >= 5 &&
    previous.activeDays >= 4
      ? selectArchetype(previous, null, input.previousWindowDays, 0)
      : null;
  const currentCandidate = selectArchetype(
    current,
    previous,
    input.currentWindowDays,
    input.previousWindowDays,
  );

  let selected = currentCandidate;
  let archetypeReason = currentCandidate?.reason ?? "";
  if (currentCandidate && previousCandidate) {
    if (
      currentCandidate.archetype !== previousCandidate.archetype &&
      currentCandidate.archetype !== "AWAKENING"
    ) {
      selected = previousCandidate;
      archetypeReason = `The current window favors ${currentCandidate.archetype.replace("_", " ")}, but ${previousCandidate.archetype.replace("_", " ")} remains the stable identity until a different archetype is supported by consecutive 14-day windows or clear improvement.`;
    }
  } else if (
    currentCandidate &&
    !previousCandidate &&
    input.currentWindowDays < 14
  ) {
    selected = null;
    archetypeReason =
      "A full 14-day performance window is needed to establish an archetype; current results are still forming.";
  } else if (!currentCandidate && previousCandidate) {
    selected = previousCandidate;
    archetypeReason = `Recent scheduled-quest evidence is still forming; ${previousCandidate.archetype.replace("_", " ")} is held from the previous measured window rather than being changed on incomplete data.`;
  } else if (!currentCandidate && input.currentWindowDays >= 7) {
    archetypeReason =
      current.totalOpportunities === 0
        ? "There are no scheduled quests in this window; no performance value is inferred from an empty schedule."
        : "No archetype threshold has enough supporting evidence yet. Current rates are measured without treating unobserved categories as perfect.";
  } else if (!currentCandidate) {
    archetypeReason =
      "A minimum seven-day history and scheduled quest sample are needed before performance can be evaluated.";
  }

  const availableDomains = categoryMetrics
    .map(({ name }) => ({
      name: domainNames[name] ?? name,
      metric: current[name],
    }))
    .filter(
      ({ metric }) =>
        metric.rate !== null &&
        metric.opportunities >= 3 &&
        metric.activeDays >= 3,
    );
  const strongestAttributes = [...availableDomains]
    .sort(
      (left, right) =>
        rate(right.metric) - rate(left.metric) ||
        right.metric.opportunities - left.metric.opportunities ||
        left.name.localeCompare(right.name),
    )
    .slice(0, 2)
    .map(({ name, metric }) => ({
      name,
      rate: Math.round(rate(metric) * 100),
    }));
  const needsWork = [...availableDomains]
    .sort(
      (left, right) =>
        rate(left.metric) - rate(right.metric) ||
        right.metric.opportunities - left.metric.opportunities ||
        left.name.localeCompare(right.name),
    )
    .map(({ name, metric }) => ({
      name,
      rate: Math.round(rate(metric) * 100),
    }))[0] ?? null;

  const improvement =
    current.completion.rate !== null &&
    previous !== null &&
    previous.completion.rate !== null &&
    input.currentWindowDays >= 7 &&
    input.previousWindowDays >= 7 &&
    current.totalOpportunities >= 5 &&
    current.activeDays >= 4 &&
    previous.totalOpportunities >= 5 &&
    previous.activeDays >= 4
      ? roundedScore(current.completion.rate - previous.completion.rate)
      : null;

  let evolutionAction: string;
  if (current.totalOpportunities === 0 && input.currentWindowDays >= 7) {
    evolutionAction =
      "No quests were scheduled in this window. Keep your plan aligned with practices you genuinely want to maintain.";
  } else if (input.currentWindowDays < 7 || current.totalOpportunities < 5) {
    evolutionAction =
      "Keep a few scheduled practices active so a meaningful performance window can form.";
  } else if (needsWork && needsWork.rate < 100) {
    evolutionAction = `A scheduled ${needsWork.name.toLowerCase()} quest is the clearest next opportunity; current completion is ${needsWork.rate}% in that domain.`;
  } else if (current.completion.rate === 1) {
    evolutionAction =
      "Maintain the current schedule; every measured opportunity is complete, so no additional habits are needed for progression.";
  } else {
    evolutionAction =
      "Complete the scheduled quests already on your plan; the current evidence does not justify adding more habits.";
  }

  const evidenceLevel =
    conditionFor(current, input.currentWindowDays) === "INSUFFICIENT_DATA"
      ? "FORMING"
      : selected
        ? "ESTABLISHED"
        : "EMERGING";

  const dates = [...new Set(input.current.map((record) => record.date))].sort();
  const dailyPerformance = dates.map((date) => {
    const dayRecords = metricsForWindow(input.current, date, date);
    const dayCompleted = dayRecords.filter((record) => record.completed).length;
    return {
      date,
      rate:
        dayRecords.length === 0 ? null : dayCompleted / dayRecords.length,
      completed: dayCompleted,
      opportunities: dayRecords.length,
    };
  });

  return {
    archetype: selected?.archetype ?? null,
    condition: conditionFor(current, input.currentWindowDays),
    evidenceLevel,
    current,
    previous,
    improvement,
    archetypeReason,
    strongestAttributes,
    needsWork,
    evolutionAction,
    dailyPerformance,
  };
}

