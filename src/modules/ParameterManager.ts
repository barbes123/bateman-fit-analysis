import { ParameterState, PhysicsModelDefinition, TimeUnitId } from '../types/analysis';
import { UnitManager } from './UnitManager';

export type ParameterLimitHit = 'upper' | 'lower' | null;
export const MAX_SCAN_PARAMETERS = 9;

/** Shared scale-aware test for whether a fitted value has reached an active bound. */
export function getParameterLimitHit(
  parameter: Pick<ParameterState, 'fit' | 'value' | 'min' | 'max'>
): ParameterLimitHit {
  if (!parameter.fit) return null;
  const tolerance = Math.max(1e-8, (parameter.max - parameter.min) * 1e-8);
  if (parameter.value <= parameter.min + tolerance) return 'lower';
  if (parameter.value >= parameter.max - tolerance) return 'upper';
  return null;
}

export const ParameterManager = {
  createInitialState(model: PhysicsModelDefinition): ParameterState[] {
    return model.parameters.map((def) => ({
      name: def.name,
      label: def.label,
      kind: def.kind,
      unit: def.unit,
      initialValue: def.defaultValue,
      value: def.defaultValue,
      min: def.defaultMin,
      max: def.defaultMax,
      fit: def.defaultFit,
      scan: def.scan,
      scanStep: def.scanStep,
    }));
  },

  snapshotInitialValues(params: ParameterState[]): ParameterState[] {
    return params.map((p) => ({
      ...p,
      initialValue: p.value,
    }));
  },

  toRecord(params: ParameterState[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of params) {
      out[p.name] = p.value;
    }
    return out;
  },

  updateParameter(
    params: ParameterState[],
    name: string,
    patch: Partial<ParameterState>
  ): ParameterState[] {
    return params.map((p) => {
      if (p.name !== name) return p;
      if (
        patch.scanStep !== undefined &&
        (!Number.isFinite(patch.scanStep) || patch.scanStep <= 0)
      ) return p;
      const updated = { ...p, ...patch };
      if (updated.min > updated.max) {
        if (patch.min !== undefined) {
          updated.max = updated.min;
        } else if (patch.max !== undefined) {
          updated.min = updated.max;
        }
      }
      return updated;
    });
  },

  /**
   * Convert time-valued parameters between two time units.
   */
  convertTimeUnit(
    params: ParameterState[],
    fromUnit: TimeUnitId,
    toUnit: TimeUnitId
  ): ParameterState[] {
    if (fromUnit === toUnit) return params;
    return params.map((p) => {
      if (p.kind !== 'time') return p;
      return {
        ...p,
        unit: toUnit,
        initialValue: UnitManager.convert(p.initialValue, fromUnit, toUnit),
        value: UnitManager.convert(p.value, fromUnit, toUnit),
        min: UnitManager.convert(p.min, fromUnit, toUnit),
        max: UnitManager.convert(p.max, fromUnit, toUnit),
        scanStep: UnitManager.convert(p.scanStep, fromUnit, toUnit),
      };
    });
  },
};
