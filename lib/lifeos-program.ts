// Andrew's full-body training program (Dec 2026). Static program content, kept in code
// so it is always available in the gym, including on a phone, with no data entry needed.
// It mirrors the "Andrew's full-body workout plan" doc.

export type ProgramDemo = { label: string; url: string };

export type ProgramMove = {
  id: string;
  name: string;
  setup: string;
  steps: string[];
  mistake: string;
  easier: string;
  demo: ProgramDemo;
};

export type ProgramItem = { moveId: string; prescription: string; rest?: string };
export type ProgramBlock = { title: string; note?: string; items: ProgramItem[] };

export const PROGRAM_DAY_KEYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;
export type ProgramDayKey = (typeof PROGRAM_DAY_KEYS)[number];
export type ProgramDayKind = "LIFT" | "MOBILITY" | "REST";

export type ProgramDay = {
  key: ProgramDayKey;
  label: string;
  short: string;
  kind: ProgramDayKind;
  title: string;
  duration: string;
  summary: string;
  blocks: ProgramBlock[];
};

export const PROGRAM_MOVES: ProgramMove[] = [
  // Warm-up
  {
    id: "easy-bike",
    name: "Easy bike",
    setup: "Raise the seat to about hip height. Sitting on it, your knee should stay slightly bent when the pedal is at the very bottom.",
    steps: ["Sit tall and hold the handlebars lightly.", "Pedal at an easy pace with low resistance.", "Keep it easy enough that you could hold a conversation.", "Let your hips and knees loosen up for 3 minutes."],
    mistake: "A seat set too low, which cramps your knees. Raise it until your leg is almost straight at the bottom.",
    easier: "Lower the resistance to the minimum and pedal slower.",
    demo: { label: "How to set up an exercise bike (Hospital for Special Surgery)", url: "https://www.hss.edu/health-library/move-better/set-up-exercise-bike" },
  },
  {
    id: "cat-cow",
    name: "Cat-cow",
    setup: "On a mat on hands and knees. Hands under shoulders, knees under hips.",
    steps: ["Breathe in, let your belly drop and lift your chest and tailbone (cow).", "Breathe out, round your back up toward the ceiling and tuck your chin (cat).", "Move slowly between the two, about 3 seconds each way.", "Repeat 8 times."],
    mistake: "Rushing. Go slow so each part of your spine actually moves.",
    easier: "Do it seated on a bench with your hands on your knees, rounding and arching your back.",
    demo: { label: "Kneeling cat-cow stretch video (Patient.info)", url: "https://patient.info/video/kneeling-cat-cow-stretch" },
  },
  {
    id: "open-book",
    name: "Open book",
    setup: "Lie on your left side, knees bent up toward your belly, arms straight out in front with palms together.",
    steps: ["Keep your knees stacked and touching the floor.", "Lift your top arm and sweep it up and over to the other side, like opening a book.", "Let your head and chest turn to follow your hand.", "Pause 2 seconds, then close the book. Do 6, then switch sides."],
    mistake: "Letting the knees lift off the floor, so the low back twists instead of the upper back.",
    easier: "Only open as far as feels easy, and put a folded towel under your head.",
    demo: { label: "Side-lying thoracic rotation video (Physitrack)", url: "https://us.physitrack.com/home-exercise-video/thoracic-rotation-in-side-lying" },
  },
  {
    id: "worlds-greatest-stretch",
    name: "World's greatest stretch",
    setup: "Stand tall, then take a big step forward with your right foot into a lunge.",
    steps: ["Put both hands on the floor inside your right foot. Lower your back knee to the floor if you need to.", "Drop your right elbow down toward your right ankle and hold a breath.", "Twist and reach your right arm up to the ceiling, eyes following your hand.", "Return your hand to the floor, step back to standing and switch sides."],
    mistake: "Letting the front knee cave in. Keep it pointing over your toes.",
    easier: "Put your hands on a bench or the Smith bar set low instead of the floor, and skip the elbow drop.",
    demo: { label: "World's greatest stretch video (Patient.info)", url: "https://patient.info/video/world-s-greatest-stretch" },
  },
  {
    id: "hip-flexor-stretch",
    name: "Half-kneeling hip flexor stretch",
    setup: "Kneel on your right knee on a mat or folded towel, left foot flat in front, both knees bent about 90 degrees.",
    steps: ["Stand your upper body tall.", "Squeeze your right butt cheek and tuck your tailbone slightly under.", "Shift your hips forward a few inches until you feel a stretch in the front of the right hip.", "Hold 30 seconds while breathing slowly, then switch sides."],
    mistake: "Arching the low back and leaning way forward. The stretch comes from squeezing the glute, not from lunging deeper.",
    easier: "Hold onto the Smith machine frame for balance and only shift forward a little.",
    demo: { label: "Kneeling hip flexor stretch video (Spine-health)", url: "https://www.spine-health.com/video/video-kneeling-hip-flexor-stretch" },
  },
  {
    id: "bodyweight-squat",
    name: "Bodyweight squat",
    setup: "Feet about shoulder width, toes turned out a little, arms straight out in front for balance.",
    steps: ["Push your hips back and bend your knees like you're sitting into a chair.", "Go down as far as you can while your heels stay flat and your chest stays up.", "Keep your knees pointing the same way as your toes.", "Push through your whole foot to stand back up."],
    mistake: "Heels lifting off the floor or knees caving inward.",
    easier: "Squat down to sit lightly on a bench, then stand back up.",
    demo: { label: "Bodyweight squat video (Michigan State University Extension)", url: "https://www.canr.msu.edu/videos/bodyweight-squat" },
  },

  // Lifts
  {
    id: "smith-squat",
    name: "Smith machine squat",
    setup: "Set the safety stoppers just below your lowest point. Set the bar at about shoulder height and step under it so it rests across the meaty part of your upper back, not your neck. Feet about shoulder width and a small step in front of the bar, toes turned out a little. Grip just outside your shoulders.",
    steps: ["Stand up to lift the bar off the hooks and twist your wrists to unhook it.", "Breathe in and brace your stomach like you're about to be poked.", "Push your hips back and bend your knees, lowering until your thighs are about level with the floor or as low as feels comfortable.", "Push through your whole foot to stand back up, breathing out as you rise.", "After the last rep, twist the bar back onto the hooks."],
    mistake: "Feet directly under the bar. With feet slightly forward your knees feel much better.",
    easier: "Only go halfway down, or do bodyweight squats to a bench until the move feels natural.",
    demo: { label: "Smith machine squat (Bodybuilding.com)", url: "https://bodybuilding.com/exercises/smith-machine-squat" },
  },
  {
    id: "smith-bench",
    name: "Smith machine bench press",
    setup: "Put a flat bench under the Smith bar so the bar lines up over your mid-chest (about nipple line). Set the hooks so you can reach the bar with your arms nearly straight, and set the safety stoppers. Grip a little wider than shoulder width.",
    steps: ["Lie down with feet flat on the floor and squeeze your shoulder blades back and down into the bench.", "Push the bar up, twist to unhook it, and hold it with arms straight.", "Breathe in and lower the bar slowly, about 2 seconds, until it lightly touches your chest.", "Press it back up while breathing out, until your arms are straight.", "Twist the bar back onto the hooks when done."],
    mistake: "Elbows flared straight out to the sides. Keep them tucked at about a 45-degree angle to your body to protect your shoulders.",
    easier: "Set the safety stoppers so the bar stops 2 to 3 inches above your chest and press from there.",
    demo: { label: "Smith machine bench press (Bodybuilding.com)", url: "https://bodybuilding.com/exercises/smith-machine-bench-press" },
  },
  {
    id: "dumbbell-row",
    name: "One-arm dumbbell row",
    setup: "Stand beside a flat bench. Put your left knee and left hand on the bench, right foot on the floor, and your back flat like a tabletop. Hold a dumbbell in your right hand with your arm hanging straight down.",
    steps: ["Pull the dumbbell up toward your right hip, leading with your elbow.", "Squeeze your shoulder blade toward your spine at the top.", "Lower it slowly until your arm is straight again.", "Do all your reps, then switch sides."],
    mistake: "Twisting your whole body to swing the weight up. Keep your chest facing the floor.",
    easier: "Stand and lean with one hand on the Smith machine frame instead of kneeling, and use a lighter dumbbell.",
    demo: { label: "Single-arm dumbbell row video (Michigan State University Extension)", url: "https://www.canr.msu.edu/videos/single-arm-dumbbell-row" },
  },
  {
    id: "smith-rdl",
    name: "Smith machine Romanian deadlift",
    setup: "Set the bar at about mid-thigh. Stand close to it, feet hip width, and grip it just outside your legs with palms facing you.",
    steps: ["Stand tall to lift and unhook the bar, holding it against your thighs.", "With knees slightly bent and locked in that bend, push your hips straight back like you're closing a car door with your butt.", "Let the bar slide down your thighs, keeping your back flat, until you feel a strong pull in your hamstrings, usually just below the knees.", "Squeeze your glutes and drive your hips forward to stand tall again."],
    mistake: "Rounding your back to reach lower. Stop where your back would start to round; that's your range for now.",
    easier: "Practice the hip hinge with no weight, hands on your hips, until you feel the stretch without rounding.",
    demo: { label: "Smith machine Romanian deadlift (StrengthLog)", url: "https://www.strengthlog.com/smith-machine-romanian-deadlift/" },
  },
  {
    id: "seated-db-press",
    name: "Seated dumbbell shoulder press",
    setup: "Set an adjustable bench to upright, or nearly upright. Sit with your back against the pad and feet flat. Hold a dumbbell in each hand at shoulder height, palms facing forward.",
    steps: ["Brace your stomach and keep your back against the pad.", "Press both dumbbells straight up until your arms are almost straight overhead.", "Lower them slowly back to shoulder height.", "Breathe out as you press up, in as you lower."],
    mistake: "Arching your low back off the pad to push the weight up. If that happens, the weight is too heavy.",
    easier: "Press one arm at a time, or turn your palms to face each other, which is easier on stiff shoulders.",
    demo: { label: "Seated dumbbell press (Muscle & Strength)", url: "https://www.muscleandstrength.com/exercises/seated-dumbbell-press.html" },
  },

  // Cardio
  {
    id: "rower",
    name: "Rower",
    setup: "Sit on the seat, strap your feet in so the strap crosses the widest part of your foot, and set the resistance low to medium.",
    steps: ["Start with knees bent, shins upright, arms straight, holding the handle.", "Push with your legs first.", "Once your legs are nearly straight, lean back slightly.", "Then pull the handle to your lower ribs. The order is legs, body, arms.", "Return in reverse: arms out, lean forward, then bend the knees."],
    mistake: "Pulling with the arms first. Most of the power should come from your legs.",
    easier: "Row slowly at about 18 to 20 strokes per minute and take a 1-minute break every 5 minutes.",
    demo: { label: "Getting started video (Concept2)", url: "https://concept2.com/training/getting-started-video" },
  },
  {
    id: "incline-walk",
    name: "Incline treadmill walk",
    setup: "Start the belt at a slow walk, then raise the incline to 3 to 6 percent and set the speed around 2.5 to 3.0 mph.",
    steps: ["Walk tall with your chest up and eyes forward.", "Swing your arms naturally.", "Take normal-length steps and land on your whole foot.", "Keep a pace where you're breathing harder but can still talk."],
    mistake: "Holding onto the handrails and leaning back. It makes the walk easier on paper and harder on your back.",
    easier: "Lower the incline to 1 to 2 percent and walk slower.",
    demo: { label: "Incline walking guide (Hinge Health)", url: "https://www.hingehealth.com/resources/articles/incline-walking/" },
  },

  // Mobility
  {
    id: "hip-90-90",
    name: "90/90 hip switch",
    setup: "Sit on the floor with both knees bent at about 90 degrees, feet flat and wider than your hips, hands on the floor behind you.",
    steps: ["Let both knees fall to the right, so the right leg lies in front of you and the left leg behind you, both bent.", "Sit tall and hold for a breath.", "Lift both knees back up through the middle.", "Let them fall to the left. That's one rep each side."],
    mistake: "Forcing the knees all the way to the floor. Only go as far as your hips allow today.",
    easier: "Keep your hands on the floor behind you for support and move only part of the way.",
    demo: { label: "90/90 hip switch video (The Prehab Guys)", url: "https://library.theprehabguys.com/vimeo-video/90-90-hip-switch-stretch" },
  },
  {
    id: "glute-bridge",
    name: "Glute bridge",
    setup: "Lie on your back with knees bent, feet flat and hip width apart, arms by your sides.",
    steps: ["Press your feet into the floor and squeeze your glutes.", "Lift your hips until your body is a straight line from shoulders to knees.", "Pause for 2 seconds at the top.", "Lower slowly. Repeat."],
    mistake: "Arching your low back to lift higher. Stop when your hips line up with your knees and shoulders.",
    easier: "Lift only halfway, or skip the pause.",
    demo: { label: "Glute bridge (StrengthLog)", url: "https://www.strengthlog.com/glute-bridge/" },
  },
  {
    id: "deep-squat-hold",
    name: "Supported deep squat hold",
    setup: "Stand facing the Smith machine frame or another sturdy post, feet a bit wider than your shoulders, and hold on with both hands.",
    steps: ["Hold on and lower yourself into the deepest squat you can manage.", "Keep your heels down and your chest up, and let your knees go out over your toes.", "Hold 20 to 30 seconds, breathing slowly.", "Use your hands to help pull yourself back up."],
    mistake: "Letting your heels lift. Widen your stance or turn your toes out more instead.",
    easier: "Squat only partway down, or put a small weight plate under each heel.",
    demo: { label: "Deep squat with support video (Physitrack)", url: "https://au.physitrack.com/home-exercise-video/deep-squat-with-support" },
  },
  {
    id: "chest-stretch",
    name: "Doorway chest stretch",
    setup: "Stand in a doorway, or beside an upright of the Smith machine. Bend your arm to 90 degrees and place your forearm flat against the frame, elbow at shoulder height.",
    steps: ["Step forward slowly with the leg on the same side.", "Turn your body slightly away until you feel a stretch across the front of your chest and shoulder.", "Hold 30 seconds and breathe.", "Switch sides."],
    mistake: "Pushing into it so hard you feel it in the front of the shoulder joint. Back off to a gentle stretch across the chest.",
    easier: "Put your elbow a little lower, below shoulder height.",
    demo: { label: "Pec stretch video (The Prehab Guys)", url: "https://library.theprehabguys.com/vimeo-video/pec-major-stretch" },
  },
  {
    id: "hamstring-stretch",
    name: "Lying hamstring stretch",
    setup: "Lie on your back with both knees bent. Loop a gym towel around the ball of your right foot.",
    steps: ["Straighten your right leg up toward the ceiling, holding the towel ends.", "Gently pull until you feel a stretch along the back of your thigh.", "Keep the leg as straight as you can without strain and your low back flat.", "Hold 30 seconds, then switch legs."],
    mistake: "Yanking the leg toward you with a rounded back. The stretch should be steady and mild.",
    easier: "Keep the knee slightly bent and the other leg bent with its foot on the floor.",
    demo: { label: "Lying hamstring stretch video (Patient.info)", url: "https://patient.info/video/lying-supine-hamstring-stretch" },
  },
  {
    id: "childs-pose",
    name: "Child's pose",
    setup: "Kneel on a mat with your big toes touching and knees apart about hip width or wider.",
    steps: ["Sit your hips back toward your heels.", "Walk your hands forward and lower your chest toward the floor.", "Rest your forehead on the mat or on your hands.", "Breathe slowly into your back and hold."],
    mistake: "Forcing your hips all the way down. Let them settle as far as they go on their own.",
    easier: "Put a folded towel between your hips and heels, or rest your forehead on stacked fists.",
    demo: { label: "Child's pose video (Patient.info)", url: "https://patient.info/video/child-s-pose" },
  },

  // Core
  {
    id: "dead-bug",
    name: "Dead bug",
    setup: "Lie on your back. Lift your arms straight up toward the ceiling and lift your legs with knees bent at 90 degrees, shins level with the floor.",
    steps: ["Press your low back gently into the floor and keep it there.", "Slowly lower your right arm overhead and straighten your left leg toward the floor at the same time.", "Stop just before your back starts to lift.", "Bring them back and switch sides."],
    mistake: "Letting the low back arch off the floor. Move a shorter distance instead.",
    easier: "Move only your legs, one at a time, keeping your arms still.",
    demo: { label: "Dead bug (NASM)", url: "https://nasm.org/exercise-library/dead-bug" },
  },
  {
    id: "bird-dog",
    name: "Bird dog",
    setup: "On hands and knees, hands under shoulders, knees under hips, back flat.",
    steps: ["Brace your stomach.", "Reach your right arm forward and your left leg straight back at the same time.", "Hold 2 seconds without letting your hips tip or twist.", "Bring them back and switch sides."],
    mistake: "Kicking the leg high and arching your back. Only lift until your leg lines up with your body.",
    easier: "Move just one arm or just one leg at a time.",
    demo: { label: "Bird dog video (Mayo Clinic)", url: "https://www.mayoclinic.org/connected-care/build-core-strength-as-you-balance-in-bird-dog/vid-20307388" },
  },
  {
    id: "plank",
    name: "Plank",
    setup: "Lie face down, forearms on the floor with elbows under your shoulders.",
    steps: ["Tuck your toes and lift your body off the floor.", "Make a straight line from your head to your heels.", "Squeeze your glutes and brace your stomach.", "Breathe steadily and hold."],
    mistake: "Hips sagging toward the floor, which strains your low back. End the set when your form breaks.",
    easier: "Do it on your knees, or with your forearms on a bench.",
    demo: { label: "Plank video (Mayo Clinic)", url: "https://www.mayoclinic.org/connected-care/want-to-strengthen-your-abs-try-a-plank/vid-20307379" },
  },
];

const WARM_UP: ProgramBlock = {
  title: "Warm-up · 10 min",
  note: "Every training day. Move slowly; a stretch should pull, never pinch.",
  items: [
    { moveId: "easy-bike", prescription: "3 min easy" },
    { moveId: "cat-cow", prescription: "8 slow reps" },
    { moveId: "open-book", prescription: "6 each side" },
    { moveId: "worlds-greatest-stretch", prescription: "4 each side" },
    { moveId: "hip-flexor-stretch", prescription: "30 sec each side" },
    { moveId: "bodyweight-squat", prescription: "10 reps" },
  ],
};

const LIFT_DAY_BLOCKS: ProgramBlock[] = [
  WARM_UP,
  {
    title: "Lifts · 3 sets of 10",
    note: "Do one light practice set first on each lift. End every set with about 2 reps left in the tank.",
    items: [
      { moveId: "smith-squat", prescription: "3 × 10", rest: "Rest 2 min" },
      { moveId: "smith-bench", prescription: "3 × 10", rest: "Rest 2 min" },
      { moveId: "dumbbell-row", prescription: "3 × 10 each arm", rest: "Rest 90 sec" },
      { moveId: "smith-rdl", prescription: "3 × 10", rest: "Rest 2 min" },
      { moveId: "seated-db-press", prescription: "3 × 10", rest: "Rest 90 sec" },
    ],
  },
  {
    title: "Cool-down · 5 min",
    items: [
      { moveId: "hamstring-stretch", prescription: "30 sec each leg" },
      { moveId: "chest-stretch", prescription: "30 sec each side" },
      { moveId: "childs-pose", prescription: "30 sec" },
    ],
  },
];

const MOBILITY_DAY_BLOCKS: ProgramBlock[] = [
  WARM_UP,
  {
    title: "Easy cardio · 15–20 min",
    note: "Pick one, or alternate days. Keep a pace where you can talk in full sentences.",
    items: [
      { moveId: "rower", prescription: "15–20 min easy" },
      { moveId: "incline-walk", prescription: "15–20 min" },
    ],
  },
  {
    title: "Mobility · ~10 min",
    note: "Go through the list once, or twice if you have time.",
    items: [
      { moveId: "hip-90-90", prescription: "6 each side" },
      { moveId: "glute-bridge", prescription: "12 reps" },
      { moveId: "deep-squat-hold", prescription: "3 × 20–30 sec" },
      { moveId: "chest-stretch", prescription: "30 sec each side" },
      { moveId: "hamstring-stretch", prescription: "30 sec each leg" },
      { moveId: "childs-pose", prescription: "45 sec" },
    ],
  },
  {
    title: "Core · 2 rounds",
    note: "Very sore from lifting? Skip the core and walk slowly instead.",
    items: [
      { moveId: "dead-bug", prescription: "8 each side" },
      { moveId: "bird-dog", prescription: "8 each side" },
      { moveId: "plank", prescription: "20–30 sec" },
    ],
  },
];

const liftDay = (key: ProgramDayKey, label: string, short: string): ProgramDay => ({ key, label, short, kind: "LIFT", title: "Full-body lifting", duration: "About 50 min", summary: "Warm-up, five lifts for 3 sets of 10, then a short stretch.", blocks: LIFT_DAY_BLOCKS });
const mobilityDay = (key: ProgramDayKey, label: string, short: string): ProgramDay => ({ key, label, short, kind: "MOBILITY", title: "Mobility, core and easy cardio", duration: "About 40 min", summary: "Warm-up, easy rower or incline walk, mobility and light core.", blocks: MOBILITY_DAY_BLOCKS });

export const PROGRAM_DAYS: ProgramDay[] = [
  liftDay("MON", "Monday", "Mon"),
  mobilityDay("TUE", "Tuesday", "Tue"),
  liftDay("WED", "Wednesday", "Wed"),
  mobilityDay("THU", "Thursday", "Thu"),
  liftDay("FRI", "Friday", "Fri"),
  mobilityDay("SAT", "Saturday", "Sat"),
  { key: "SUN", label: "Sunday", short: "Sun", kind: "REST", title: "Rest day", duration: "Off", summary: "Full rest. A relaxed walk is fine.", blocks: [] },
];

export const PROGRAM_STARTING_WEIGHTS: { lift: string; start: string }[] = [
  { lift: "Smith machine squat", start: "Empty bar" },
  { lift: "Smith machine bench press", start: "Empty bar" },
  { lift: "One-arm dumbbell row", start: "20–25 lb dumbbell" },
  { lift: "Smith machine Romanian deadlift", start: "Empty bar" },
  { lift: "Seated dumbbell shoulder press", start: "10–15 lb dumbbells" },
];

export const PROGRAM_PROGRESSION: string[] = [
  "Week 1: if a set leaves 5 or more reps in the tank, add 5–10 lb for the next set. If you can't finish 10 with good form, go lighter.",
  "When all 3 sets of 10 leave about 2 reps in the tank, add weight next session: 5 lb total on Smith lifts, one dumbbell size up (usually 5 lb).",
  "If the new weight only gets you 8 reps, stay there and add a rep each session until you hit 10 on every set.",
  "Every 6–8 weeks, or when you feel worn down, do an easy week: 2 sets instead of 3 at the same weights.",
  "Smith bars often weigh 15–25 lb and some are counterbalanced. Check the label on your machine.",
];

export const PROGRAM_SAFETY: string[] = [
  "Show this plan to your doctor or VA provider before week 1.",
  "Start lighter than you think. The first two weeks are for learning the moves.",
  "Stop right away for sharp or joint pain, numbness, dizziness or chest pain.",
  "Breathe out on the hard part of each rep. Never hold your breath through a set.",
];

export const PROGRAM_DAILY_HABITS: string[] = [
  "Steps: about 10,000 a day to start, adding about 2,000 a week toward 15,000–20,000.",
  "Sleep: with a 4 a.m. alarm, aim to be asleep by about 9 p.m.",
  "Sunday is full rest.",
];

const MOVE_INDEX = new Map(PROGRAM_MOVES.map((move) => [move.id, move]));

export function programMove(id: string): ProgramMove | undefined {
  return MOVE_INDEX.get(id);
}

// JS Date#getDay(): 0 = Sunday … 6 = Saturday.
export function programDayForDate(date: Date): ProgramDay {
  const key = (["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const)[date.getDay()];
  return PROGRAM_DAYS.find((day) => day.key === key)!;
}
