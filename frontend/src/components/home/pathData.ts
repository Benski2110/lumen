// A real Computer Systems plan from the audit engine (2024-2025 catalog, 134 SCH, no
// summers), used by the Home page scroll animation. Edges are true prerequisites between
// CS, maths, physics and engineering courses. Regenerate with services/audit if rules change.

export type PathCourse = [code: string, title: string, credits: number];

export const PATH_SEMESTERS: { label: string; courses: PathCourse[] }[] = [
  { label: "Fall 2026", courses: [
    ["CSC1401", "Computer Programming", 4],
    ["FREE1", "Free elective 1", 3],
    ["FREE2", "Free elective 2", 3],
    ["MTH1303", "Calculus I: Differential and Integral Calculus", 3],
    ["MTH1304", "Discrete Mathematics for Engineers", 3],
    ["SLP1101", "Service Learning Project", 1],
  ] },
  { label: "Spring 2027", courses: [
    ["CSC2302", "Data Structures", 3],
    ["ENG1301", "English Composition I", 3],
    ["FYE1101", "First Year Experience Seminar I", 1],
    ["MINOR1", "Minor course 1", 3],
    ["MTH2301", "Calculus II: Multivariable Calculus", 3],
    ["PHY1401", "Physics I", 4],
  ] },
  { label: "Fall 2027", courses: [
    ["COM1301", "Public Speaking", 3],
    ["CSC2306", "Object Oriented Programming", 3],
    ["FYE1102", "First Year Experience Seminar II", 1],
    ["MINOR2", "Minor course 2", 3],
    ["MTH2320", "Linear and Matrix Algebra", 3],
    ["PHY1402", "Physics II", 4],
  ] },
  { label: "Spring 2028", courses: [
    ["CSC2305", "Computer Organization and Architecture", 3],
    ["CSC3324", "Software Engineering", 3],
    ["EGR2302", "Engineering Economics", 3],
    ["FAS1220", "Introduction to Critical Thinking", 2],
    ["MINOR3", "Minor course 3", 3],
    ["MTH3301", "Probability and Statistics for Engineers", 3],
  ] },
  { label: "Fall 2028", courses: [
    ["ARB1241", "Arabic Literature", 2],
    ["CSC3323", "Analysis of Algorithms", 3],
    ["CSC3326", "Database Systems", 3],
    ["CSC3351", "Operating Systems", 3],
    ["CSC3371", "Computer Communications and Networks", 3],
    ["CSC4306", "Software Project Management", 3],
  ] },
  { label: "Spring 2029", courses: [
    ["ART1302", "Design Thinking and Practice", 3],
    ["CSC3328", "Embedded Systems", 3],
    ["CSC3373", "Cloud Computing", 3],
    ["FRN3210", "Advanced French Writing and Speaking Skills", 2],
    ["HUM2307", "History of Islamic Technology", 3],
    ["PSC2301", "Comparative Political Systems", 3],
  ] },
  { label: "Fall 2029", courses: [
    ["CSC3315", "Languages and Compilers", 3],
    ["CSC3374", "Advanced and Distributed Programming Paradigms", 3],
    ["CSC3376", "Systems Programming", 3],
    ["ENG2303", "Technical Writing", 3],
    ["MINOR4", "Minor course 4", 3],
  ] },
  { label: "Spring 2030", courses: [
    ["BIO1401", "Principles of Biology", 4],
    ["EGR4300", "Internship", 3],
    ["EGR4402", "Capstone Design", 4],
    ["MINOR5", "Minor course 5", 3],
    ["SSC1310", "Introduction to Anthropology", 3],
  ] },
];

export const PATH_EDGES: [from: string, to: string][] = [
  ["CSC1401", "CSC2302"],
  ["CSC2302", "CSC2305"],
  ["CSC2302", "CSC2306"],
  ["CSC2302", "CSC3323"],
  ["CSC2305", "CSC3351"],
  ["CSC2305", "CSC3371"],
  ["CSC2306", "CSC3315"],
  ["CSC2306", "CSC3324"],
  ["CSC2306", "CSC3326"],
  ["CSC3324", "CSC4306"],
  ["CSC3326", "CSC3374"],
  ["CSC3351", "CSC3328"],
  ["CSC3351", "CSC3373"],
  ["CSC3351", "CSC3374"],
  ["CSC3351", "CSC3376"],
  ["CSC3371", "CSC3373"],
  ["MTH1303", "EGR2302"],
  ["MTH1303", "MTH2301"],
  ["MTH1303", "PHY1401"],
  ["MTH1304", "CSC2306"],
  ["MTH2301", "MTH2320"],
  ["MTH2301", "MTH3301"],
  ["PHY1401", "PHY1402"],
  ["PHY1402", "CSC2305"],
];
