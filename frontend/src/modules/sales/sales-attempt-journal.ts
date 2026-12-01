import type { Attempt, AttemptJournal } from "./sales-confirmation"

const storeName = "attempts"

export function createSaleAttemptJournal(project: string, cashierId: string): AttemptJournal {
  const key = JSON.stringify([project, cashierId])

  async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, result: (value: T) => void) => void) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("eaglegaming-real-checkout", 1)
      request.onupgradeneeded = () => request.result.createObjectStore(storeName)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise<T>((resolve, reject) => {
        let value: T
        const tx = db.transaction(storeName, mode)
        tx.oncomplete = () => resolve(value)
        tx.onabort = () => reject(tx.error ?? new Error("JOURNAL_ABORTED"))
        run(tx.objectStore(storeName), result => { value = result })
      })
    } finally { db.close() }
  }

  return {
    read: () => transaction<Attempt | undefined>("readonly", (store, result) => {
      const request = store.get(key)
      request.onsuccess = () => {
        const attempt = request.result as Attempt | undefined
        if (attempt && (attempt.cashierId !== cashierId || !attempt.request
            || !Array.isArray(attempt.request.p_items)
            || !attempt.request.p_items.every(line => !!line && typeof line.productId === "string"
              && Number.isSafeInteger(line.quantity))
            || !Number.isSafeInteger(attempt.request.p_expected_total_cents)
            || !Number.isSafeInteger(attempt.request.p_amount_paid_cents))) {
          store.transaction.abort()
          return
        }
        result(attempt)
      }
    }),
    save: attempt => transaction<void>("readwrite", store => {
      if (attempt.cashierId !== cashierId) throw new Error("JOURNAL_WRONG_CASHIER")
      // add es atómico y conserva un intento anterior incluso desde otra pestaña.
      const { p_request_id, p_items, p_shift_id, p_discount_cents, p_expected_total_cents, p_amount_paid_cents } = attempt.request
      store.add({ cashierId, request: { p_request_id, p_shift_id, p_discount_cents, p_expected_total_cents, p_amount_paid_cents,
        p_items: p_items.map(({ productId, quantity, expectedUnitPriceCents }) => ({ productId, quantity, expectedUnitPriceCents })),
      } }, key)
    }),
    clear: requestId => transaction<void>("readwrite", store => {
      const request = store.get(key)
      request.onsuccess = () => {
        if (request.result?.request?.p_request_id === requestId) store.delete(key)
      }
    }),
  }
}
