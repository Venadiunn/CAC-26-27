const minimumCases = 10;
const sha256 = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export function usableObservation(item, actual) {
  const fields = Object.entries(item.expected.fields);
  return actual?.outcome === item.expected.outcome && (!fields.length || actual.traceVerified)
    && fields.every(([name, expected]) => actual.fields?.[name] === expected);
}

function median(values) {
  if (!values.length) return null;
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

export function compareAdapters(cases, baseline, candidate, mode) {
  if (mode !== 'acquisition' && mode !== 'extraction') throw new Error('Select acquisition or extraction.');
  const formats = mode === 'acquisition' ? ['javascript'] : ['pdf-text', 'pdf-scan'];
  const eligible = cases.filter((item) => item.kind === 'official' && item.split === 'holdout'
    && item.expected.outcome === 'review' && formats.includes(item.format));
  const pairs = eligible.map((item) => {
    const before = baseline.get(item.id);
    const after = candidate.get(item.id);
    const sameSource = sha256(before?.sourceHash) && before.sourceHash === after?.sourceHash;
    // Rendered acquisition outputs can differ; extractors must receive identical text.
    const sameInput = mode === 'acquisition'
      || sha256(before?.inputHash) && before.inputHash === after?.inputHash;
    const comparable = Boolean(before && after && sameSource && sameInput);
    return {
      id: item.id,
      attempted: Boolean(before && after),
      comparable,
      exclusion: !before || !after ? 'missing-observation'
        : !sameSource ? 'source-version-unverified-or-different'
          : !sameInput ? 'extraction-input-unverified-or-different' : null,
      baselineUsable: usableObservation(item, before),
      candidateUsable: usableObservation(item, after),
      baselineElapsedMs: before?.elapsedMs ?? null,
      candidateElapsedMs: after?.elapsedMs ?? null,
      baselineReviewSeconds: before?.reviewSeconds ?? null,
      candidateReviewSeconds: after?.reviewSeconds ?? null,
    };
  });
  const paired = pairs.filter(({ comparable }) => comparable);
  const baselineUsable = pairs.filter((row) => row.baselineUsable).length;
  const candidateUsable = pairs.filter((row) => row.candidateUsable).length;
  const lostUsable = pairs.filter((row) => row.baselineUsable && !row.candidateUsable).map(({ id }) => id);
  const recallGain = pairs.length ? (candidateUsable - baselineUsable) / pairs.length : null;
  const pairedTimes = paired.filter((row) => row.baselineUsable && row.candidateUsable
    && row.baselineReviewSeconds !== null && row.candidateReviewSeconds !== null);
  const baselineMedianReviewSeconds = median(pairedTimes.map((row) => row.baselineReviewSeconds));
  const candidateMedianReviewSeconds = median(pairedTimes.map((row) => row.candidateReviewSeconds));
  const reviewTimeReduction = baselineMedianReviewSeconds > 0
    ? (baselineMedianReviewSeconds - candidateMedianReviewSeconds) / baselineMedianReviewSeconds : null;
  const complete = pairs.length >= minimumCases && paired.length === pairs.length;
  const meetsThreshold = mode === 'acquisition' ? recallGain !== null && recallGain >= 0.1
    : pairedTimes.length >= minimumCases && reviewTimeReduction !== null && reviewTimeReduction >= 0.25;
  return {
    mode, eligible: pairs.length, attemptedByBoth: pairs.filter(({ attempted }) => attempted).length,
    comparablePairs: paired.length, excludedPairs: pairs.filter(({ comparable }) => !comparable)
      .map(({ id, exclusion }) => ({ id, reason: exclusion })),
    minimumCases, baselineUsable, candidateUsable,
    lostUsable, recallGain, timedPairs: pairedTimes.length, baselineMedianReviewSeconds, candidateMedianReviewSeconds,
    reviewTimeReduction, pairs, meetsToolThreshold: complete && lostUsable.length === 0 && meetsThreshold,
  };
}
