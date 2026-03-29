/**
 * coverLetterGen.js — Template-based cover letters per application.
 * Uses the user's template variables and job description to create
 * personalized cover letters.
 */

const fs = require("fs");
const path = require("path");

const coverLetterDir = path.join(__dirname, "../../../data/cover-letters");

class CoverLetterGenerator {
  constructor(personalInfo) {
    this.personalInfo = personalInfo || {};
  }

  /**
   * Generate a cover letter for a specific job
   */
  async generate(job) {
    const template = this.personalInfo.applicationDefaults?.coverLetterTemplate;
    const identity = this.personalInfo.identity || {};
    const professional = this.personalInfo.professional || {};
    const skills = this.personalInfo.skills || {};

    // Use the template with variable substitution
    if (template) {
      return this._generateFromTemplate(template, job, {
        identity,
        professional,
        skills,
      });
    }

    // Last resort: basic cover letter
    return this._generateBasic(job, { identity, professional });
  }

  /**
   * Template-based cover letter with variable substitution
   */
  _generateFromTemplate(template, job, profile) {
    const vars = {
      "{company}": job.company || "[Company]",
      "{jobTitle}": job.title || "[Job Title]",
      "{skills}": profile.skills?.technicalSkills || "[Your Skills]",
      "{name}":
        `${profile.identity?.firstName || ""} ${profile.identity?.lastName || ""}`.trim() ||
        "[Your Name]",
      "{currentTitle}": profile.professional?.currentTitle || "[Current Title]",
      "{currentCompany}":
        profile.professional?.currentCompany || "[Current Company]",
      "{yearsExp}": profile.professional?.yearsExp || "[X]",
      "{frameworks}": profile.skills?.frameworks || "[Frameworks]",
    };

    let text = template;
    for (const [key, value] of Object.entries(vars)) {
      text = text.replace(
        new RegExp(key.replace(/[{}]/g, "\\$&"), "gi"),
        value,
      );
    }

    const saved = this._save(job, text, "template");
    return { text, path: saved, source: "template" };
  }

  /**
   * Basic fallback cover letter
   */
  _generateBasic(job, profile) {
    const name =
      `${profile.identity?.firstName || ""} ${profile.identity?.lastName || ""}`.trim() ||
      "Applicant";
    const title = profile.professional?.currentTitle || "professional";
    const years = profile.professional?.yearsExp || "several";

    const text = `Dear Hiring Manager,

I am writing to express my strong interest in the ${job.title || "open"} position at ${job.company || "your company"}. As an experienced ${title} with ${years} years of professional experience, I am confident in my ability to make a valuable contribution to your team.

Throughout my career, I have developed strong expertise that aligns well with the requirements of this role. I am passionate about delivering high-quality work and am eager to bring my skills and enthusiasm to ${job.company || "your organization"}.

I would welcome the opportunity to discuss how my background and skills would be a great fit for this position. Thank you for considering my application.

Sincerely,
${name}`;

    const saved = this._save(job, text, "basic");
    return { text, path: saved, source: "basic" };
  }

  /**
   * Save generated cover letter to disk
   */
  _save(job, text, source) {
    if (!fs.existsSync(coverLetterDir)) {
      fs.mkdirSync(coverLetterDir, { recursive: true });
    }

    const safeName = (job.company || "unknown")
      .replace(/[^a-zA-Z0-9]/g, "-")
      .substring(0, 30);
    const safeTitle = (job.title || "unknown")
      .replace(/[^a-zA-Z0-9]/g, "-")
      .substring(0, 30);
    const timestamp = new Date().toISOString().slice(0, 10);
    const filename = `${timestamp}_${safeName}_${safeTitle}.txt`;
    const filePath = path.join(coverLetterDir, filename);

    const metadata = `--- Cover Letter ---
Job: ${job.title || "Unknown"}
Company: ${job.company || "Unknown"}
Generated: ${new Date().toISOString()}
Source: ${source}
---

`;
    fs.writeFileSync(filePath, metadata + text);
    console.log(`[COVER] Saved cover letter: ${filename}`);
    return filePath;
  }
}

module.exports = CoverLetterGenerator;
