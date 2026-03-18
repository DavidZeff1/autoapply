/**
 * coverLetterGen.js — AI-generated cover letters per application.
 * Uses the user's template variables and job description to create
 * personalized cover letters.
 */

const fs = require('fs');
const path = require('path');

const coverLetterDir = path.join(__dirname, '../../../data/cover-letters');

class CoverLetterGenerator {
  constructor(aiAnalyzer, personalInfo) {
    this.ai = aiAnalyzer;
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

    // If AI is available, generate a fully custom letter
    if (this.ai?.isAvailable()) {
      return this._generateWithAI(job, { identity, professional, skills, template });
    }

    // Otherwise, use the template with variable substitution
    if (template) {
      return this._generateFromTemplate(template, job, { identity, professional, skills });
    }

    // Last resort: basic cover letter
    return this._generateBasic(job, { identity, professional });
  }

  /**
   * AI-powered cover letter generation
   */
  async _generateWithAI(job, profile) {
    const prompt = `Write a professional cover letter for a job application.

Job Details:
- Title: ${job.title || 'Unknown'}
- Company: ${job.company || 'Unknown'}
- Description: ${(job.description || '').substring(0, 2000)}

Candidate:
- Name: ${profile.identity.firstName || ''} ${profile.identity.lastName || ''}
- Current Title: ${profile.professional.currentTitle || ''}
- Years of Experience: ${profile.professional.yearsExp || ''}
- Key Skills: ${profile.skills.technicalSkills || ''}
- Frameworks: ${profile.skills.frameworks || ''}

${profile.template ? 'Use this as a rough template/style guide:\n' + profile.template : ''}

Rules:
1. Keep it concise (3-4 paragraphs max)
2. Reference specific skills that match the job
3. Show enthusiasm for the specific company and role
4. Include specific examples or achievements when possible
5. Professional but personable tone
6. Do NOT include the candidate's address or the company's address
7. Start with "Dear Hiring Manager," unless a name is provided

Return ONLY the cover letter text, no JSON or metadata.`;

    try {
      let text;
      if (this.ai.provider === 'openai') {
        const response = await this.ai.client.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          max_tokens: 1500
        });
        text = response.choices[0].message.content;
      } else if (this.ai.provider === 'anthropic') {
        const response = await this.ai.client.messages.create({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1500,
          messages: [{ role: 'user', content: prompt }]
        });
        text = response.content[0].text;
      }

      const saved = this._save(job, text, 'ai');
      return { text, path: saved, source: 'ai' };
    } catch (err) {
      console.error('[COVER] AI generation failed:', err.message);
      // Fall back to template
      if (profile.template) {
        return this._generateFromTemplate(profile.template, job, profile);
      }
      return this._generateBasic(job, profile);
    }
  }

  /**
   * Template-based cover letter with variable substitution
   */
  _generateFromTemplate(template, job, profile) {
    const vars = {
      '{company}': job.company || '[Company]',
      '{jobTitle}': job.title || '[Job Title]',
      '{skills}': profile.skills?.technicalSkills || '[Your Skills]',
      '{name}': `${profile.identity?.firstName || ''} ${profile.identity?.lastName || ''}`.trim() || '[Your Name]',
      '{currentTitle}': profile.professional?.currentTitle || '[Current Title]',
      '{currentCompany}': profile.professional?.currentCompany || '[Current Company]',
      '{yearsExp}': profile.professional?.yearsExp || '[X]',
      '{frameworks}': profile.skills?.frameworks || '[Frameworks]',
    };

    let text = template;
    for (const [key, value] of Object.entries(vars)) {
      text = text.replace(new RegExp(key.replace(/[{}]/g, '\\$&'), 'gi'), value);
    }

    const saved = this._save(job, text, 'template');
    return { text, path: saved, source: 'template' };
  }

  /**
   * Basic fallback cover letter
   */
  _generateBasic(job, profile) {
    const name = `${profile.identity?.firstName || ''} ${profile.identity?.lastName || ''}`.trim() || 'Applicant';
    const title = profile.professional?.currentTitle || 'professional';
    const years = profile.professional?.yearsExp || 'several';

    const text = `Dear Hiring Manager,

I am writing to express my strong interest in the ${job.title || 'open'} position at ${job.company || 'your company'}. As an experienced ${title} with ${years} years of professional experience, I am confident in my ability to make a valuable contribution to your team.

Throughout my career, I have developed strong expertise that aligns well with the requirements of this role. I am passionate about delivering high-quality work and am eager to bring my skills and enthusiasm to ${job.company || 'your organization'}.

I would welcome the opportunity to discuss how my background and skills would be a great fit for this position. Thank you for considering my application.

Sincerely,
${name}`;

    const saved = this._save(job, text, 'basic');
    return { text, path: saved, source: 'basic' };
  }

  /**
   * Save generated cover letter to disk
   */
  _save(job, text, source) {
    if (!fs.existsSync(coverLetterDir)) {
      fs.mkdirSync(coverLetterDir, { recursive: true });
    }

    const safeName = (job.company || 'unknown').replace(/[^a-zA-Z0-9]/g, '-').substring(0, 30);
    const safeTitle = (job.title || 'unknown').replace(/[^a-zA-Z0-9]/g, '-').substring(0, 30);
    const timestamp = new Date().toISOString().slice(0, 10);
    const filename = `${timestamp}_${safeName}_${safeTitle}.txt`;
    const filePath = path.join(coverLetterDir, filename);

    const metadata = `--- Cover Letter ---
Job: ${job.title || 'Unknown'}
Company: ${job.company || 'Unknown'}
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
