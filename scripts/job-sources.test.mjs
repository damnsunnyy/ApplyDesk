import test from "node:test";
import assert from "node:assert/strict";
import { dedupeJobs, scoreJob } from "./job-sources.mjs";

test("scores role and skill matches and gives a remote bonus", () => {
  const job = {
    title: "Frontend Developer",
    description: "Build products with React and JavaScript",
    location: "Remote - India",
  };
  const score = scoreJob(job, {
    roleTerms: ["frontend developer", "backend developer"],
    skills: ["react", "javascript", "mongodb"],
  });
  assert.equal(score, 62);
});

test("excluded terms produce a zero match score", () => {
  assert.equal(
    scoreJob({ title: "Senior React Developer", description: "" }, {
      excludeTerms: ["senior"],
      skills: ["react"],
    }),
    0,
  );
});

test("deduplicates jobs by URL", () => {
  const jobs = [
    { url: "https://jobs.example/1", title: "Developer" },
    { url: "https://jobs.example/1", title: "Developer (duplicate)" },
    { url: "https://jobs.example/2", title: "Engineer" },
  ];
  assert.equal(dedupeJobs(jobs).length, 2);
});

test("adds configured location and work-mode preferences to the match score", () => {
  const score = scoreJob({
    title: "Data Science Intern",
    description: "Python, SQL and machine learning",
    location: "Pune, India · Hybrid",
    workplaceType: "Hybrid",
  }, {
    roleTerms: ["data science intern"],
    skills: ["python", "sql", "machine learning"],
    preferredLocations: ["India"],
    workModes: ["hybrid"],
  });
  assert.equal(score, 100);
});
