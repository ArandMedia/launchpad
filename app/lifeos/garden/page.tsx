import SectionHeader from "../section-header";
import GardenWorkspace from "./garden-workspace";

export default function GardenPage() {
  return <>
    <SectionHeader
      eyebrow="Garden"
      title="The Garden"
      description="Where seeds from the Exaptation Engine grow into businesses. Weak seeds stop at a free sieve. Strong ones get a garden plan: the right structure and brand, the five parts of the business, the numbers, and the tests that decide quickly whether they live. Then you nurture what grows and cut what doesn't."
    />
    <GardenWorkspace />
  </>;
}
