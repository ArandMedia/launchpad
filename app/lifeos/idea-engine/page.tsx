import SectionHeader from "../section-header";
import IdeaEngineWorkspace from "./idea-engine-workspace";

export default function IdeaEnginePage() {
  return <>
    <SectionHeader
      eyebrow="Exaptation"
      title="Idea Engine"
      description="Describe a problem by the job it needs done. The engine searches other fields for things that already do that job, shows the math and evidence for using them here, and gives you a cheap test for each one."
    />
    <IdeaEngineWorkspace />
  </>;
}
