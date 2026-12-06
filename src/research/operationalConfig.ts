export interface OperationalInputs {
  queueType: string;
  activeCounters: number;
  minCounters: number;
  maxCounters: number;
  availableStaff: number;
  serviceRatePerCounterPerMin: number; // mu per counter (customers/min)
  historicalArrivalRatePerMin: number | null; // explicit or null if missing
  hourlyStaffCost: number; // cost units/hr per active counter
  slaWaitThresholdMin: number; // W_max operational SLA
  operatingHoursLabel: string;
  isWithinOperatingHours: boolean;
  weights: {
    alphaWait: number;
    betaCost: number;
    gammaRisk: number;
  };
}

export const DEFAULT_OPERATIONAL_INPUTS: Record<string, OperationalInputs> = {
  'College Office': {
    queueType: 'College Office',
    activeCounters: 2,
    minCounters: 1,
    maxCounters: 5,
    availableStaff: 4,
    serviceRatePerCounterPerMin: 0.5, // 2 min avg service time
    historicalArrivalRatePerMin: 0.9,
    hourlyStaffCost: 18,
    slaWaitThresholdMin: 12,
    operatingHoursLabel: '08:30 – 17:00',
    isWithinOperatingHours: true,
    weights: { alphaWait: 1.0, betaCost: 0.35, gammaRisk: 2.2 },
  },
  Hospital: {
    queueType: 'Hospital',
    activeCounters: 2,
    minCounters: 1,
    maxCounters: 6,
    availableStaff: 5,
    serviceRatePerCounterPerMin: 0.25, // 4 min avg registration/triage
    historicalArrivalRatePerMin: 0.55,
    hourlyStaffCost: 26,
    slaWaitThresholdMin: 15,
    operatingHoursLabel: '00:00 – 24:00',
    isWithinOperatingHours: true,
    weights: { alphaWait: 1.2, betaCost: 0.25, gammaRisk: 3.0 },
  },
  'Railway Counter': {
    queueType: 'Railway Counter',
    activeCounters: 3,
    minCounters: 1,
    maxCounters: 8,
    availableStaff: 6,
    serviceRatePerCounterPerMin: 0.4, // 2.5 min avg service time
    historicalArrivalRatePerMin: 1.15,
    hourlyStaffCost: 20,
    slaWaitThresholdMin: 10,
    operatingHoursLabel: '05:00 – 23:00',
    isWithinOperatingHours: true,
    weights: { alphaWait: 1.0, betaCost: 0.3, gammaRisk: 2.5 },
  },
  Supermarket: {
    queueType: 'Supermarket',
    activeCounters: 3,
    minCounters: 1,
    maxCounters: 10,
    availableStaff: 7,
    serviceRatePerCounterPerMin: 0.9, // ~1.1 min avg checkout
    historicalArrivalRatePerMin: 2.1,
    hourlyStaffCost: 16,
    slaWaitThresholdMin: 8,
    operatingHoursLabel: '07:00 – 22:00',
    isWithinOperatingHours: true,
    weights: { alphaWait: 1.0, betaCost: 0.4, gammaRisk: 2.0 },
  },
};

export interface OperationalValidationResult {
  valid: boolean;
  warnings: string[];
  errors: string[];
}

export function validateOperationalInputs(
  ops: OperationalInputs
): OperationalValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Number.isFinite(ops.activeCounters) || ops.activeCounters <= 0) {
    errors.push('Active counters must be >= 1 (cannot compute service capacity with 0 counters).');
  }
  if (!Number.isFinite(ops.serviceRatePerCounterPerMin) || ops.serviceRatePerCounterPerMin <= 0) {
    errors.push('Service rate per counter (μ) must be strictly positive.');
  }
  if (ops.maxCounters < ops.minCounters) {
    errors.push('Maximum counters cannot be less than minimum counters.');
  }
  if (ops.availableStaff < ops.minCounters) {
    errors.push('Available staff is below minimum staffing requirement.');
  }
  if (ops.activeCounters > ops.maxCounters || ops.activeCounters > ops.availableStaff) {
    warnings.push('Active counters exceed configured max counters or available staff.');
  }
  if (ops.historicalArrivalRatePerMin === null) {
    warnings.push(
      'Historical arrival rate not provided; relying solely on visually observed arrivals or explicit manual entry.'
    );
  }
  if (!ops.isWithinOperatingHours) {
    warnings.push('Facility marked outside operating hours; staffing expansion suppressed.');
  }

  return {
    valid: errors.length === 0,
    warnings,
    errors,
  };
}

export function parseOperationalCsv(csvText: string): Partial<OperationalInputs> | null {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  const headers = lines[0].split(',').map((h) => h.trim());
  const values = lines[1].split(',').map((v) => v.trim());
  const map: Record<string, string> = {};
  headers.forEach((h, i) => {
    map[h] = values[i] ?? '';
  });

  const num = (key: string): number | undefined => {
    const v = Number(map[key]);
    return Number.isFinite(v) && map[key] !== '' ? v : undefined;
  };

  const result: Partial<OperationalInputs> = {};
  if (map.queueType) result.queueType = map.queueType;

  const assignNum = (
    key:
      | 'activeCounters'
      | 'minCounters'
      | 'maxCounters'
      | 'availableStaff'
      | 'serviceRatePerCounterPerMin'
      | 'hourlyStaffCost'
      | 'slaWaitThresholdMin'
  ) => {
    const val = num(key);
    if (val !== undefined) result[key] = val;
  };

  assignNum('activeCounters');
  assignNum('minCounters');
  assignNum('maxCounters');
  assignNum('availableStaff');
  assignNum('serviceRatePerCounterPerMin');
  assignNum('hourlyStaffCost');
  assignNum('slaWaitThresholdMin');

  if ('historicalArrivalRatePerMin' in map) {
    result.historicalArrivalRatePerMin = num('historicalArrivalRatePerMin') ?? null;
  }

  return Object.keys(result).length > 0 ? result : null;
}
