import test from "node:test";
import assert from "node:assert/strict";
import { classifyJob, dedupeJobs, rankJob, scoreJob, postingAgeDays, partitionJobsByAge } from "./job-sources.mjs";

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

test("keeps generic remote and anywhere jobs in review until India eligibility is explicit", () => {
  const profile = { experiencePolicy: { allowedTerms: ["intern"] }, locationPolicy: { allowWorldwideRemote: false } };
  for (const description of ["Remote role", "Work from anywhere", "Anywhere in the world"]) {
    const result = classifyJob({ title: "Software Engineer Intern", location: "Remote", description }, profile);
    assert.equal(result.status, "review");
    assert.match(result.reasons.join(" "), /India is an eligible location/);
  }
});

test("accepts remote roles only when India eligibility is explicitly stated", () => {
  const profile = { experiencePolicy: { allowedTerms: ["intern"] } };
  for (const description of ["Remote - India", "This role is remote from India.", "Candidates must be located in India.", "Open to applicants based in India."]) {
    assert.equal(classifyJob({ title: "Software Engineer Intern", location: "Remote", description }, profile).status, "eligible");
  }
});

test("recognizes Indian states and additional cities", () => {
  const profile = { experiencePolicy: { allowedTerms: ["junior"] } };
  assert.equal(classifyJob({ title: "Junior Developer", location: "Pune, Maharashtra" }, profile).status, "eligible");
  assert.equal(classifyJob({ title: "Junior Developer", location: "Indore, Madhya Pradesh" }, profile).status, "eligible");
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

test("ranks Pune, full-time, six-month matches higher without changing eligibility", () => {
  const profile = {
    roleTerms: ["software engineer intern"], skills: ["javascript"],
    preferences: { preferredLocations: ["pune"], fullTimeTerms: ["full-time", "full time"], internshipDurationMonths: 6 },
    experiencePolicy: { allowedTerms: ["intern"] }
  };
  const preferred = { title: "Software Engineer Intern", location: "Pune, India", employmentType: "Full-time", description: "Six month internship. JavaScript." };
  const unknown = { title: "Software Engineer Intern", location: "India", description: "JavaScript." };
  assert.equal(classifyJob(preferred, profile).status, "eligible");
  assert.equal(classifyJob(unknown, profile).status, "eligible");
  assert.ok(rankJob(preferred, profile).rankScore > rankJob(unknown, profile).rankScore);
  assert.equal(rankJob(unknown, profile).preferenceScore, 0);
});

test("does not promote generic remote jobs into India-eligible results", () => {
  const profile = {
    roleTerms: ["software engineer intern"], skills: ["javascript"],
    preferences: { preferredLocations: ["pune"] }, experiencePolicy: { allowedTerms: ["intern"] }
  };
  const job = { title: "Software Engineer Intern", location: "Remote", description: "Work from anywhere. JavaScript." };
  assert.equal(classifyJob(job, profile).status, "review");
  assert.equal(rankJob(job, profile).preferenceScore, 0);
});


test("posting age handles ISO dates, epoch milliseconds, missing and future dates", () => {
  const now = Date.parse("2026-12-21T12:00:00.000Z");
  assert.equal(postingAgeDays({ publishedAt: "2026-12-20T12:00:00.000Z" }, now), 1);
  assert.equal(postingAgeDays({ publishedAt: now - 3 * 86_400_000 }, now), 3);
  assert.equal(postingAgeDays({ publishedAt: null }, now), null);
  assert.equal(postingAgeDays({ publishedAt: "2027-01-01T00:00:00.000Z" }, now), null);
});

test("age filter separates stale roles but preserves unknown dates", () => {
  const now = Date.parse("2026-12-21T12:00:00.000Z");
  const jobs = [
    { id: "fresh", publishedAt: "2026-12-20T12:00:00.000Z" },
    { id: "stale", publishedAt: "2026-10-01T12:00:00.000Z" },
    { id: "unknown", publishedAt: null },
  ];
  const result = partitionJobsByAge(jobs, 30, now);
  assert.deepEqual(result.recent.map((job) => job.id), ["fresh"]);
  assert.deepEqual(result.stale.map((job) => job.id), ["stale"]);
  assert.deepEqual(result.unknown.map((job) => job.id), ["unknown"]);
});

test("age filter is a no-op when no maximum age is configured", () => {
  const jobs = [{ id: "old", publishedAt: "2020-01-01T00:00:00.000Z" }];
  assert.deepEqual(partitionJobsByAge(jobs, null).recent, jobs);
});
