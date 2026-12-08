/** Who speaks, with their sheet's picture at a grid width when it is drawn and here. Read by the Look department. */
export type PlayerRole = {
  readonly id: string;
  readonly name: string;
  readonly face?: string;
  /** Whether a voice is cast for it. */
  readonly cast: boolean;
};
