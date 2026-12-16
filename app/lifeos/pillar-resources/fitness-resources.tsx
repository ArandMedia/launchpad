"use client";

import { useState } from "react";
import ExercisePlanner from "./exercise-planner";
import MyProgram from "./my-program";
import WorkoutTracker from "./workout-tracker";
import type { PlannedWorkoutHandoff } from "@/lib/lifeos-exercises";
import ViewSwitch from "../view-switch";

const views = [["program", "My Program"], ["week", "Week Plan"], ["catalog", "Exercises"], ["log", "Workout Log"]] as const;
type WorkoutView = (typeof views)[number][0];

export default function FitnessResources() {
  const [plannedWorkout, setPlannedWorkout] = useState<PlannedWorkoutHandoff | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [view, setView] = useState<WorkoutView>("program");
  const [logOpened, setLogOpened] = useState(false);

  function changeView(next: WorkoutView) {
    if (next === "log") setLogOpened(true);
    setView(next);
  }

  return <div className="mt-4 space-y-4">
    <ViewSwitch label="Workout views" views={views} current={view} onChange={changeView} />
    {view === "program" && <MyProgram />}
    <div hidden={view === "log" || view === "program"}>
      <ExercisePlanner view={view === "catalog" ? "catalog" : "week"} refreshKey={refreshKey}
        onBrowse={() => setView("catalog")}
        onLogPlan={(plan) => { setPlannedWorkout(plan); changeView("log"); }}
      />
    </div>
    {logOpened && <div hidden={view !== "log"}>
      <WorkoutTracker plannedWorkout={plannedWorkout} onWorkoutSaved={() => { setPlannedWorkout(null); setRefreshKey((value) => value + 1); }} />
    </div>}
  </div>;
}
