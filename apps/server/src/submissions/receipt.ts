export interface ReceiptStamp {
  receivedAtNs: bigint;
  sequence: number;
}

export class ReceiptClock {
  private sequence: number;

  constructor(
    lastSequence = 0,
    private readonly now: () => bigint = () => process.hrtime.bigint(),
  ) {
    if (!Number.isSafeInteger(lastSequence) || lastSequence < 0) {
      throw new RangeError("Last submission sequence must be a non-negative safe integer");
    }
    this.sequence = lastSequence;
  }

  next(): ReceiptStamp {
    const receivedAtNs = this.now();
    if (this.sequence >= Number.MAX_SAFE_INTEGER) {
      throw new RangeError("Submission sequence exceeded the safe integer range");
    }
    this.sequence += 1;
    return { receivedAtNs, sequence: this.sequence };
  }
}
