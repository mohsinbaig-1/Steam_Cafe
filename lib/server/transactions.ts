import mongoose from "mongoose";

function isTransactionUnsupported(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes("replica set") ||
      msg.includes("transactions are not supported") ||
      msg.includes("transaction numbers are only allowed") ||
      ("codeName" in error && (error as { codeName?: string }).codeName === "IllegalOperation") ||
      ("code" in error && (error as { code?: number }).code === 20)
    );
  }
  return false;
}

/**
 * Executes database work inside a MongoDB transaction when running on a replica set,
 * falling back to non-transactional execution on standalone MongoDB instances.
 */
export async function runWithTransactionFallback<T>(
  work: (session?: mongoose.ClientSession) => Promise<T>
): Promise<T> {
  let session: mongoose.ClientSession | null = null;
  try {
    session = await mongoose.startSession();
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session!);
    });
    return result;
  } catch (error) {
    if (isTransactionUnsupported(error)) {
      return work();
    }
    throw error;
  } finally {
    if (session) {
      await session.endSession();
    }
  }
}
