import SectionHeader from "../section-header";
import DepartmentsWorkspace from "./departments-workspace";

export default function DepartmentsPage() {
  return <>
    <SectionHeader
      eyebrow="Departments"
      title="ArandMedia departments"
      description="Each brand's week, department by department: the work orders the orchestrator opened, the content waiting for your yes, and last week's scorecard. Nothing is posted, sent or paid from here. Approving only records your yes."
    />
    <DepartmentsWorkspace />
  </>;
}
