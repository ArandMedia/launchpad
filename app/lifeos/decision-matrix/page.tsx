import SectionHeader from "../section-header";
import DecisionMatrixWorkspace from "./decision-matrix-workspace";

export default function DecisionMatrixPage() {
  return <>
    <SectionHeader
      eyebrow="Daily focus"
      title="Eisenhower Decision Matrix"
      description="Prioritize open work by urgency and importance. Placements stay with each task until you move it or complete it."
    />
    <DecisionMatrixWorkspace />
  </>;
}
