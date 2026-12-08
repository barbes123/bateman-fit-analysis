import { ModelEvaluation } from '../types/analysis';

const LN2 = Math.LN2;

/**
 * Numerically stable evaluation of:
 *   (exp(-l1 * t) - exp(-l2 * t)) / (l2 - l1)
 *
 * When |(l2 - l1) * t| < 1e-4 (including exact degeneracy l1 === l2),
 * uses t * exp(-l2 * t) * exprel((l2 - l1) * t) via a 5-term Taylor series
 * to eliminate catastrophic cancellation.
 * For larger separations, uses the bounded difference of decaying exponentials
 * so exp(...) never overflows.
 */
function batemanExpDiffRatio(l1: number, l2: number, t: number): number {
  if (t <= 0) return 0;
  const u = (l2 - l1) * t;
  if (Math.abs(u) < 1e-4) {
    const exprel = 1 + u * (0.5 + u * (1 / 6 + u * (1 / 24 + u / 120)));
    return t * Math.exp(-l2 * t) * exprel;
  }
  return (Math.exp(-l1 * t) - Math.exp(-l2 * t)) / (l2 - l1);
}

/**
 * Analytical nuclear decay Bateman models reproducing the Python reference models.
 * All time coordinates and time-dependent parameters are evaluated in canonical seconds.
 */
export const PhysicsModels = {
  /**
   * MODEL 1: FitBateman1Iso_py
   * Ordered parameters: [T12, P, B, Tbeam, Tbg]
   */
  bateman1Iso(xValues: number[], params: Record<string, number>): ModelEvaluation {
    const T12 = Math.max(1e-12, params.T12 ?? 2.5);
    const P = params.P ?? 1580.0;
    const B = params.B ?? 19.7;
    const Tbeam = Math.max(0, params.Tbeam ?? 5.0);
    const Tbg = params.Tbg ?? 0.0;

    const lambda = LN2 / T12;
    const N_end = (P / lambda) * (1 - Math.exp(-lambda * Tbeam));

    const total = new Array<number>(xValues.length);
    const isoA = new Array<number>(xValues.length);
    const bg = new Array<number>(xValues.length);

    for (let i = 0; i < xValues.length; i++) {
      const t = xValues[i];
      const tau = t - Tbg;
      let aVal = 0;

      if (t < Tbg) {
        aVal = 0;
      } else if (t <= Tbg + Tbeam) {
        aVal = P * (1 - Math.exp(-lambda * tau));
      } else {
        aVal = lambda * N_end * Math.exp(-lambda * (tau - Tbeam));
      }

      isoA[i] = aVal;
      bg[i] = B;
      total[i] = aVal + B;
    }

    return {
      total,
      components: {
        isoA,
        background: bg,
      },
    };
  },

  /**
   * MODEL 2: FitBateman2IsoIndependent_py
   * Ordered parameters: [T12a, Pa, B, Tbeam, T12b, Pb]
   * Two independent isotopes produced by the beam (Tbg = 0).
   */
  bateman2IsoIndependent(
    xValues: number[],
    params: Record<string, number>
  ): ModelEvaluation {
    const T12a = Math.max(1e-12, params.T12a ?? 2.0);
    const Pa = params.Pa ?? 1200.0;
    const B = params.B ?? 20.0;
    const Tbeam = Math.max(0, params.Tbeam ?? 5.0);
    const T12b = Math.max(1e-12, params.T12b ?? 6.0);
    const Pb = params.Pb ?? 400.0;

    const l1 = LN2 / T12a;
    const l2 = LN2 / T12b;

    const N1_end = (Pa / l1) * (1 - Math.exp(-l1 * Tbeam));
    const N2_end = (Pb / l2) * (1 - Math.exp(-l2 * Tbeam));

    const total = new Array<number>(xValues.length);
    const isoA = new Array<number>(xValues.length);
    const isoB = new Array<number>(xValues.length);
    const bg = new Array<number>(xValues.length);

    for (let i = 0; i < xValues.length; i++) {
      const t = xValues[i];
      let a1 = 0;
      let a2 = 0;

      if (t >= 0 && t <= Tbeam) {
        a1 = Pa * (1 - Math.exp(-l1 * t));
        a2 = Pb * (1 - Math.exp(-l2 * t));
      } else if (t > Tbeam) {
        const dt = t - Tbeam;
        a1 = l1 * N1_end * Math.exp(-l1 * dt);
        a2 = l2 * N2_end * Math.exp(-l2 * dt);
      }

      isoA[i] = a1;
      isoB[i] = a2;
      bg[i] = B;
      total[i] = a1 + a2 + B;
    }

    return {
      total,
      components: {
        isoA,
        isoB,
        background: bg,
      },
    };
  },

  /**
   * MODEL 3: FitBatemanFit2IsoChain_py
   * Ordered parameters: [T12a, Pa, B, Tbeam, T12b, Pb]
   * Coupled 2-isotope chain (Isotope 1 -> Isotope 2) with:
   * - Direct production of isotope 2 (Pb)
   * - Feeding of isotope 2 from decay of isotope 1 (Pa)
   * - Populations N1_end, N2_end at end of irradiation
   * - Continued feeding after beam shutdown
   * - Numerically stable handling when lambda1 ≈ lambda2
   */
  bateman2IsoChain(
    xValues: number[],
    params: Record<string, number>
  ): ModelEvaluation {
    const T12a = Math.max(1e-12, params.T12a ?? 2.0);
    const Pa = params.Pa ?? 1200.0;
    const B = params.B ?? 20.0;
    const Tbeam = Math.max(0, params.Tbeam ?? 5.0);
    const T12b = Math.max(1e-12, params.T12b ?? 6.0);
    const Pb = params.Pb ?? 400.0;

    const l1 = LN2 / T12a;
    const l2 = LN2 / T12b;

    // Population of isotope 1 at end of irradiation
    const N1_end = (Pa / l1) * (1 - Math.exp(-l1 * Tbeam));

    // Activity & population of isotope 2 at end of irradiation (direct + feeding from 1)
    const A2_direct_end = Pb * (1 - Math.exp(-l2 * Tbeam));
    const A2_feed_end =
      Pa * (1 - Math.exp(-l2 * Tbeam) - l2 * batemanExpDiffRatio(l1, l2, Tbeam));
    const N2_end = (A2_direct_end + Math.max(0, A2_feed_end)) / l2;

    const total = new Array<number>(xValues.length);
    const isoA = new Array<number>(xValues.length);
    const isoB = new Array<number>(xValues.length);
    const bg = new Array<number>(xValues.length);

    for (let i = 0; i < xValues.length; i++) {
      const t = xValues[i];
      let a1 = 0;
      let a2 = 0;

      if (t >= 0 && t <= Tbeam) {
        a1 = Pa * (1 - Math.exp(-l1 * t));
        const direct2 = Pb * (1 - Math.exp(-l2 * t));
        const feed2 =
          Pa * (1 - Math.exp(-l2 * t) - l2 * batemanExpDiffRatio(l1, l2, t));
        a2 = direct2 + Math.max(0, feed2);
      } else if (t > Tbeam) {
        const dt = t - Tbeam;
        a1 = l1 * N1_end * Math.exp(-l1 * dt);
        const N2_t =
          N2_end * Math.exp(-l2 * dt) +
          l1 * N1_end * batemanExpDiffRatio(l1, l2, dt);
        a2 = Math.max(0, l2 * N2_t);
      }

      isoA[i] = a1;
      isoB[i] = a2;
      bg[i] = B;
      total[i] = a1 + a2 + B;
    }

    return {
      total,
      components: {
        isoA,
        isoB,
        background: bg,
      },
    };
  },

  /**
   * MODEL 4: Fit2IsoIndependentApp_py
   * Ordered parameters: [T12a, Pa, B, Tbeam, T12b, Pb]
   * Note: Tbeam is present in the parameter signature for compatibility
   * but is intentionally not used in the calculation.
   *
   * term1 = Pa * (1 - exp(-lambda1 * t)) * exp(-lambda1 * t)
   * term2 = Pb * (1 - exp(-lambda2 * t)) * exp(-lambda2 * t)
   * result = term1 + term2 + B
   */
  fit2IsoIndependentApp(
    xValues: number[],
    params: Record<string, number>
  ): ModelEvaluation {
    const T12a = Math.max(1e-12, params.T12a ?? 2.0);
    const Pa = params.Pa ?? 1200.0;
    const B = params.B ?? 20.0;
    // Tbeam intentionally unused in this approximation, preserved in signature:
    void params.Tbeam;
    const T12b = Math.max(1e-12, params.T12b ?? 6.0);
    const Pb = params.Pb ?? 400.0;

    const lambda1 = LN2 / T12a;
    const lambda2 = LN2 / T12b;

    const total = new Array<number>(xValues.length);
    const isoA = new Array<number>(xValues.length);
    const isoB = new Array<number>(xValues.length);
    const bg = new Array<number>(xValues.length);

    for (let i = 0; i < xValues.length; i++) {
      const t = xValues[i];
      const term1 = Pa * (1 - Math.exp(-lambda1 * t)) * Math.exp(-lambda1 * t);
      const term2 = Pb * (1 - Math.exp(-lambda2 * t)) * Math.exp(-lambda2 * t);

      isoA[i] = term1;
      isoB[i] = term2;
      bg[i] = B;
      total[i] = term1 + term2 + B;
    }

    return {
      total,
      components: {
        isoA,
        isoB,
        background: bg,
      },
    };
  },
};
