export interface Buckets {
  bounds: number[];
  counts: number[];
}

export interface Sample extends Buckets {
  time: number;
  startTime: number;
  value: number;
  count: number;
  min: number | null;
  max: number | null;
}

export interface Change extends Sample {
  seconds: number;
}

const BOUND_TOLERANCE = 1e-9;

export function changesOf(samples: Sample[], isDelta: boolean): Change[] {
  const writers = isDelta ? [samples] : Map.groupBy(samples, ({ startTime }) => startTime).values();
  return [...writers]
    .flatMap((own) => changesOfWriter(own, isDelta))
    .toSorted((a, b) => a.time - b.time);
}

function changesOfWriter(samples: Sample[], isDelta: boolean): Change[] {
  return samples.flatMap((sample, i) => {
    const previous = samples[i - 1];
    const sinceStart = (sample.time - sample.startTime) / 1000;
    if (isDelta) {
      const seconds =
        sample.startTime > 0 ? sinceStart : (sample.time - (previous?.time ?? sample.time)) / 1000;
      return [{ ...sample, seconds }];
    }

    const hasRestarted =
      previous !== undefined &&
      (sample.count < previous.count || (sample.count === 0 && sample.value < previous.value));
    if (previous === undefined || hasRestarted) {
      return sample.startTime > 0 && sinceStart > 0 ? [{ ...sample, seconds: sinceStart }] : [];
    }

    const seconds = (sample.time - previous.time) / 1000;
    const before = rebin(previous, sample.bounds);
    return [
      {
        ...sample,
        seconds,
        value: sample.value - previous.value,
        count: sample.count - previous.count,
        counts: sample.counts.map((count, j) => Math.max(count - (before[j] ?? 0), 0)),
      },
    ];
  });
}

export function spreadOverSteps(
  change: Change,
  { from: earliest, to: latest, step }: { from: number; to: number; step: number },
): Change[] {
  const start = change.time - change.seconds * 1000;
  if (Math.floor(start / step) === Math.floor(change.time / step))
    return [{ ...change, time: start }];

  const parts: Change[] = [];
  const end = Math.min(change.time, latest);
  for (let from = Math.max(start, earliest); from < end;) {
    const to = Math.min((Math.floor(from / step) + 1) * step, end);
    parts.push({ ...portion(change, (to - from) / 1000), time: from });
    from = to;
  }
  return parts;
}

export function portion(change: Change, seconds: number): Change {
  const share = seconds / change.seconds;
  return {
    ...change,
    seconds,
    value: change.value * share,
    count: change.count * share,
    counts: change.counts.map((count) => count * share),
  };
}

export function mergeBuckets(all: Buckets[]): Buckets {
  const totals = new Map<number, number>();
  for (const { bounds, counts } of all) {
    for (const [i, count] of counts.entries()) {
      const upper = bounds[i] ?? Infinity;
      totals.set(upper, (totals.get(upper) ?? 0) + count);
    }
  }
  const uppers = [...totals.keys()].toSorted((a, b) => a - b);
  return {
    bounds: uppers.filter((upper) => upper !== Infinity),
    counts: uppers.map((upper) => totals.get(upper) ?? 0),
  };
}

export function percentile(
  { bounds, counts }: Buckets,
  share: number,
  min: number | null,
  max: number | null,
) {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0 || bounds.length === 0) return null;

  let before = 0;
  for (const [i, count] of counts.entries()) {
    if (count > 0 && before + count >= share * total) {
      const lower = bounds[i - 1] ?? min ?? Math.min(0, bounds[0]!);
      const upper = bounds[i] ?? max ?? bounds.at(-1)!;
      const value = lower + (Math.max(upper, lower) - lower) * ((share * total - before) / count);
      return Math.min(Math.max(value, min ?? -Infinity), max ?? Infinity);
    }
    before += count;
  }
  return null;
}

function rebin({ bounds, counts }: Buckets, target: number[]) {
  const result = Array.from({ length: target.length + 1 }, () => 0);
  for (const [i, count] of counts.entries()) {
    const upper = bounds[i] ?? Infinity;
    const index = target.findIndex((bound) => bound >= upper - Math.abs(upper) * BOUND_TOLERANCE);
    result[index === -1 ? target.length : index]! += count;
  }
  return result;
}
