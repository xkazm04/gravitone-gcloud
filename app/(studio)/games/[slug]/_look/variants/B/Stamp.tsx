// THE APPROVED STAMP (look B): the owner's pick, struck on the proof the way a printer's proof is passed for press.
import s from "./stamp.module.css";

export function Stamp({ label = "approved" }: { readonly label?: string }) {
  return <span className={s.stamp}>{label}</span>;
}
