import SectionHeader from "../section-header";
import JournalWorkspace from "./journal-workspace";

export default async function JournalPage({ searchParams }: { searchParams: Promise<{ import?: string }> }) {
  const showImport = (await searchParams).import === "notes";
  return <>
    <SectionHeader eyebrow="Private writing" title="Journal & Notes" description={showImport ? "Import an Apple Notes Markdown export as a private note." : "Write with the keyboard or Apple Pencil and search your entries by words, title, or tags."} />
    <JournalWorkspace showImport={showImport} />
  </>;
}
