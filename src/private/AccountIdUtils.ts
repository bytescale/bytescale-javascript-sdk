export class AccountIdUtils {
  static isValid(accountId: unknown): accountId is string {
    // Sync with AccountIdSyntax in the Bytescale backend. This includes legacy account IDs.
    return typeof accountId === "string" && /^[1-9A-HJ-NP-Za-km-z]{7}$/.test(accountId);
  }
}
