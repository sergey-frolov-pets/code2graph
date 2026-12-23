export class LocalizedAppError extends Error {
  constructor(
    public key: string,
    public params: Record<string, string> = {},
  ) {
    super(key + (Object.keys(params).length ? " " + JSON.stringify(params) : ""));
    this.name = "LocalizedAppError";
  }
}
