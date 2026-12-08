import { TimeUnitDefinition, TimeUnitId } from '../types/analysis';

/** Julian year in seconds (365.25 days * 86400 s/day) */
const SECONDS_PER_YEAR = 365.25 * 86400;

const TIME_UNITS: Record<TimeUnitId, TimeUnitDefinition> = {
  ns: { id: 'ns', symbol: 'ns', label: 'ns (nanoseconds)', toSeconds: 1e-9 },
  us: { id: 'us', symbol: 'µs', label: 'µs (microseconds)', toSeconds: 1e-6 },
  ms: { id: 'ms', symbol: 'ms', label: 'ms (milliseconds)', toSeconds: 1e-3 },
  s: { id: 's', symbol: 's', label: 's (seconds)', toSeconds: 1 },
  min: { id: 'min', symbol: 'min', label: 'min (minutes)', toSeconds: 60 },
  h: { id: 'h', symbol: 'h', label: 'h (hours)', toSeconds: 3600 },
  d: { id: 'd', symbol: 'd', label: 'd (days)', toSeconds: 86400 },
  yr: { id: 'yr', symbol: 'yr', label: 'yr (years)', toSeconds: SECONDS_PER_YEAR },
};

const UNIT_ORDER: TimeUnitId[] = ['ns', 'us', 'ms', 's', 'min', 'h', 'd', 'yr'];

export const UnitManager = {
  getUnits(): TimeUnitDefinition[] {
    return UNIT_ORDER.map((id) => TIME_UNITS[id]);
  },

  getUnit(id: TimeUnitId): TimeUnitDefinition {
    return TIME_UNITS[id] ?? TIME_UNITS.s;
  },

  getSymbol(id: TimeUnitId): string {
    return (TIME_UNITS[id] ?? TIME_UNITS.s).symbol;
  },

  /** Convert value from canonical seconds to target display unit */
  fromSeconds(seconds: number, targetUnit: TimeUnitId): number {
    const def = TIME_UNITS[targetUnit] ?? TIME_UNITS.s;
    return seconds / def.toSeconds;
  },

  /** Convert value from source display unit to canonical seconds */
  toSeconds(value: number, sourceUnit: TimeUnitId): number {
    const def = TIME_UNITS[sourceUnit] ?? TIME_UNITS.s;
    return value * def.toSeconds;
  },

  /** Convert directly between two time units */
  convert(value: number, fromUnit: TimeUnitId, toUnit: TimeUnitId): number {
    if (fromUnit === toUnit) return value;
    return this.fromSeconds(this.toSeconds(value, fromUnit), toUnit);
  },

  /** Format parameter label with dynamic time unit when parameter kind is 'time' */
  formatParameterLabel(baseLabel: string, kind: string, unit: TimeUnitId): string {
    if (kind === 'time') {
      return `${baseLabel} [${this.getSymbol(unit)}]`;
    }
    return baseLabel;
  },

  /** Format a numeric value concisely for scientific display across wide unit scales */
  formatCompact(value: number, decimals = 3): string {
    if (value === 0) return '0';
    const abs = Math.abs(value);
    if (abs >= 1e5 || abs < 1e-3) {
      return value.toExponential(decimals);
    }
    if (abs >= 100) return value.toFixed(Math.min(2, decimals));
    return Number(value.toPrecision(decimals + 2)).toString();
  },
};
