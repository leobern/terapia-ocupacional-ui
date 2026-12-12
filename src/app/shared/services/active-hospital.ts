/** Hospital em que o profissional está trabalhando. Porta para `shared/` não depender de `features/`. */
export abstract class ActiveHospital {
  /** `null` = nenhum hospital escolhido. */
  abstract id(): number | null;
}
