const EXACT_SETTLEMENT_PARTICIPANT_LIMIT = 14;

/**
 * Deterministic comparator matching frontend settlement sorting order.
 */
function compareOutstandingDescending(a, b) {
  if (b.remainingPaise !== a.remainingPaise) {
    return b.remainingPaise > a.remainingPaise ? 1 : -1;
  }
  const nameCompare = a.name.localeCompare(b.name);
  if (nameCompare !== 0) {
    return nameCompare;
  }
  return a.participantId.localeCompare(b.participantId);
}

/**
 * Deterministic comparator for generated settlement transfers.
 */
function compareTransfersDeterministic(a, b) {
  if (b.amountPaise !== a.amountPaise) {
    return b.amountPaise > a.amountPaise ? 1 : -1;
  }
  const fromNameCmp = a.fromName.localeCompare(b.fromName);
  if (fromNameCmp !== 0) {
    return fromNameCmp;
  }
  const toNameCmp = a.toName.localeCompare(b.toName);
  if (toNameCmp !== 0) {
    return toNameCmp;
  }
  const fromIdCmp = a.fromParticipantId.localeCompare(b.fromParticipantId);
  if (fromIdCmp !== 0) {
    return fromIdCmp;
  }
  return a.toParticipantId.localeCompare(b.toParticipantId);
}

/**
 * Greedy two-pointer settlement solver for a single balanced subset.
 */
function runGreedySettlementOnLists(creditorsList, debtorsList) {
  const sortedCreditors = creditorsList
    .map((c) => ({ ...c }))
    .sort(compareOutstandingDescending);
  const sortedDebtors = debtorsList
    .map((d) => ({ ...d }))
    .sort(compareOutstandingDescending);

  const transfers = [];
  let debtorIdx = 0;
  let creditorIdx = 0;

  while (debtorIdx < sortedDebtors.length && creditorIdx < sortedCreditors.length) {
    const debtor = sortedDebtors[debtorIdx];
    const creditor = sortedCreditors[creditorIdx];
    const amountPaise = Math.min(debtor.remainingPaise, creditor.remainingPaise);

    transfers.push({
      fromParticipantId: debtor.participantId,
      fromName: debtor.name,
      toParticipantId: creditor.participantId,
      toName: creditor.name,
      amountPaise,
    });

    debtor.remainingPaise -= amountPaise;
    creditor.remainingPaise -= amountPaise;

    if (debtor.remainingPaise === 0) debtorIdx += 1;
    if (creditor.remainingPaise === 0) creditorIdx += 1;
  }

  return transfers;
}

/**
 * Compute authoritative settlement instructions matching the frontend planner:
 * exact 1-to-1 opposite pair reduction + zero-sum subset DP up to 14 remaining balances,
 * falling back to greedy two-pointer matching beyond 14 unmatched balances.
 */
function solveMinimumSettlements(creditors, debtors) {
  if (creditors.length === 0 || debtors.length === 0) {
    return [];
  }

  const sortedCreditors = [...creditors].sort(compareOutstandingDescending);
  const sortedDebtors = [...debtors].sort(compareOutstandingDescending);

  const matchedCreditorIds = new Set();
  const matchedDebtorIds = new Set();
  const settlements = [];

  for (const debtor of sortedDebtors) {
    for (const creditor of sortedCreditors) {
      if (matchedCreditorIds.has(creditor.participantId)) {
        continue;
      }
      if (creditor.remainingPaise === debtor.remainingPaise) {
        matchedDebtorIds.add(debtor.participantId);
        matchedCreditorIds.add(creditor.participantId);
        settlements.push({
          fromParticipantId: debtor.participantId,
          fromName: debtor.name,
          toParticipantId: creditor.participantId,
          toName: creditor.name,
          amountPaise: debtor.remainingPaise,
        });
        break;
      }
    }
  }

  const remainingCreditors = sortedCreditors.filter((c) => !matchedCreditorIds.has(c.participantId));
  const remainingDebtors = sortedDebtors.filter((d) => !matchedDebtorIds.has(d.participantId));
  const remainingNodes = [
    ...remainingCreditors.map((c) => ({
      ...c,
      role: 'creditor',
      signedPaise: c.remainingPaise,
    })),
    ...remainingDebtors.map((d) => ({
      ...d,
      role: 'debtor',
      signedPaise: -d.remainingPaise,
    })),
  ];

  const remainingCount = remainingNodes.length;

  if (remainingCount > 0 && remainingCount <= EXACT_SETTLEMENT_PARTICIPANT_LIMIT) {
    const totalMasks = 1 << remainingCount;
    const subsetSum = new Array(totalMasks).fill(0);
    const bitCount = new Uint8Array(totalMasks);
    const zeroMasks = [];

    for (let mask = 1; mask < totalMasks; mask += 1) {
      const lsb = mask & -mask;
      const bitIndex = Math.clz32(lsb) ^ 31;
      const prevMask = mask ^ lsb;
      bitCount[mask] = bitCount[prevMask] + 1;
      const nextSum = subsetSum[prevMask] + remainingNodes[bitIndex].signedPaise;
      if (!Number.isSafeInteger(nextSum)) {
        throw new Error('Subset balance calculation exceeds safe integer limits');
      }
      subsetSum[mask] = nextSum;
      if (nextSum === 0) {
        zeroMasks.push(mask);
      }
    }

    zeroMasks.sort((a, b) => bitCount[a] - bitCount[b] || a - b);

    const minimalZeroMasks = [];
    const minimalByFirstBit = Array.from({ length: remainingCount }, () => []);

    for (const mask of zeroMasks) {
      let hasSubmask = false;
      for (const existing of minimalZeroMasks) {
        if ((existing & mask) === existing) {
          hasSubmask = true;
          break;
        }
      }
      if (!hasSubmask) {
        minimalZeroMasks.push(mask);
        const firstBit = Math.clz32(mask & -mask) ^ 31;
        minimalByFirstBit[firstBit].push(mask);
      }
    }

    const memo = new Map();
    const solveMaxSubsets = (mask) => {
      if (mask === 0) {
        return { count: 0, components: [] };
      }
      if (memo.has(mask)) {
        return memo.get(mask);
      }

      const firstBit = Math.clz32(mask & -mask) ^ 31;
      const candidates = minimalByFirstBit[firstBit];
      let best = null;

      for (const candidate of candidates) {
        if ((candidate & mask) === candidate) {
          const rest = solveMaxSubsets(mask ^ candidate);
          if (rest && (!best || 1 + rest.count > best.count)) {
            best = {
              count: 1 + rest.count,
              components: [candidate, ...rest.components],
            };
          }
        }
      }

      const resolved = best || { count: 1, components: [mask] };
      memo.set(mask, resolved);
      return resolved;
    };

    const partition = solveMaxSubsets(totalMasks - 1);

    for (const componentMask of partition.components) {
      const compCreditors = [];
      const compDebtors = [];

      for (let i = 0; i < remainingCount; i += 1) {
        if ((componentMask & (1 << i)) === 0) {
          continue;
        }
        const node = remainingNodes[i];
        if (node.role === 'creditor') {
          compCreditors.push({
            participantId: node.participantId,
            name: node.name,
            remainingPaise: node.remainingPaise,
          });
        } else {
          compDebtors.push({
            participantId: node.participantId,
            name: node.name,
            remainingPaise: node.remainingPaise,
          });
        }
      }

      settlements.push(...runGreedySettlementOnLists(compCreditors, compDebtors));
    }
  } else if (remainingCount > EXACT_SETTLEMENT_PARTICIPANT_LIMIT) {
    settlements.push(...runGreedySettlementOnLists(remainingCreditors, remainingDebtors));
  }

  settlements.sort(compareTransfersDeterministic);
  return settlements;
}

module.exports = {
  EXACT_SETTLEMENT_PARTICIPANT_LIMIT,
  solveMinimumSettlements,
};
