export class ProspectNotFoundError extends Error {
  constructor() {
    super("Prospecto no encontrado.");
    this.name = "ProspectNotFoundError";
  }
}
