import test from "node:test";
import assert from "node:assert/strict";
import { classifyJob, dedupeJobs, scoreJob } from "./job-sources.mjs";

test("scores role and skill matches", () => {
  const score = scoreJob({ title: "Frontend Developer", description: "React and JavaScript" }, {
    roleTerms: ["frontend developer", "backend developer"], skills: ["react", "javascript", "mongodb"]
  });
  assert.equal(score, 87);
});

test("deduplicates jobs by URL", () => {
  assert.equal(dedupeJobs([
    { url: "https://jobs.example/1" }, { url: "https://jobs.example/1" }, { url: "https://jobs.example/2" }
  ]).length, 2);
});

test("accepts explicit India internships and entry-level hybrid roles", () => {
  const profile = { experiencePolicy: { allowedTerms: ["intern", "entry level", "junior"] } };
  assert.equal(classifyJob({ title: "Data Science Intern", location: "Pune, India", workplaceType: "Hybrid" }, profile).status, "eligible");
  assert.equal(classifyJob({ title: "Junior React Developer", location: "Bengaluru, India" }, profile).status, "eligible");
});

test("keeps generic remote jobs in review until India eligibility is confirmed", () => {
  const result = classifyJob({ title: "Software Engineer Intern", location: "Remote" }, {
    experiencePolicy: { allowedTerms: ["intern"] }, locationPolicy: { allowWorldwideRemote: false }
  });
  assert.equal(result.status, "review");
  assert.match(result.reasons.join(" "), /India is an eligible location/);
});

test("excludes explicitly overseas-only and senior/management roles", () => {
  const profile = { experiencePolicy: { allowedTerms: ["intern", "junior"] } };
  assert.equal(classifyJob({ title: "Junior Developer", location: "US only" }, profile).status, "excluded");
  assert.equal(classifyJob({ title: "Senior Developer", location: "Pune, India" }, profile).status, "excluded");
  assert.equal(classifyJob({ title: "Engineering Manager", location: "India" }, profile).status, "excluded");
});

test("keeps unclear location or experience in the review queue", () => {
  const result = classifyJob({ title: "Data Analyst", location: "Location not specified" }, {});
  assert.equal(result.status, "review");
  assert.equal(result.reasons.length, 2);
});
