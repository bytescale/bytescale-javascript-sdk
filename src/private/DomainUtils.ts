export class DomainUtils {
  /**
   * A hostname of two or more labels: letters, digits and hyphens, with no scheme, port, path or trailing dot.
   */
  static isValid(domain: unknown): domain is string {
    return (
      typeof domain === "string" &&
      domain.length <= 253 &&
      /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(domain)
    );
  }
}
