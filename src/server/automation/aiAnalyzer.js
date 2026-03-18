/**
 * aiAnalyzer.js — LLM-powered page analysis for unknown application flows.
 * Analyzes page content, determines next actions, answers questions,
 * and learns playbooks for future visits to the same site.
 */

const fs = require('fs');
const path = require('path');

const configPath = path.join(__dirname, '../../../data/config.json');

class AIAnalyzer {
  constructor(config = {}) {
    this.provider = config.aiProvider || 'openai';
    this.apiKey = config.aiApiKey || '';
    this.client = null;
    this._initClient();
  }

  _initClient() {
    if (!this.apiKey) {
      console.warn('[AI] No API key configured — AI features will be unavailable');
      return;
    }

    try {
      if (this.provider === 'openai') {
        const OpenAI = require('openai');
        this.client = new OpenAI({ apiKey: this.apiKey });
      } else if (this.provider === 'anthropic') {
        const Anthropic = require('@anthropic-ai/sdk');
        this.client = new Anthropic({ apiKey: this.apiKey });
      }
    } catch (err) {
      console.error('[AI] Failed to initialize client:', err.message);
    }
  }

  /**
   * Analyze a page and determine what type of page it is and what to do next
   */
  async analyzePage(pageContent, context = {}) {
    if (!this.client) return this._fallbackAnalysis(pageContent);

    const prompt = `You are an AI assistant helping automate job applications. Analyze this web page and determine:

1. PAGE_TYPE: What type of page is this? (login, signup, job-listing, application-form, multi-step-form, assessment, confirmation, error, other)
2. ACTIONS: What actions should be taken? List specific elements to interact with.
3. FORM_FIELDS: What form fields are visible? List them with their labels and types.
4. NEXT_BUTTON: What is the selector for the "Next", "Continue", or "Submit" button?
5. BLOCKING: Are there any popups, overlays, or CAPTCHAs blocking the page?
6. ASSESSMENT: Does this page contain a personality test, coding challenge, or assessment? (if yes, we should skip)

Context:
- Job title: ${context.jobTitle || 'Unknown'}
- Company: ${context.company || 'Unknown'}
- Current step: ${context.step || 'Unknown'}

Page content (truncated):
${pageContent.substring(0, 8000)}

Respond in JSON format:
{
  "pageType": "...",
  "actions": [{ "type": "click|fill|select|upload|wait", "selector": "...", "value": "...", "description": "..." }],
  "formFields": [{ "label": "...", "type": "...", "required": true/false }],
  "nextButton": "selector or null",
  "hasBlocking": true/false,
  "blockingType": "popup|captcha|overlay|none",
  "isAssessment": true/false,
  "assessmentType": "personality|coding|skills|none",
  "confidence": 0-100,
  "notes": "..."
}`;

    try {
      const result = await this._callLLM(prompt);
      return JSON.parse(result);
    } catch (err) {
      console.error('[AI] Page analysis failed:', err.message);
      return this._fallbackAnalysis(pageContent);
    }
  }

  /**
   * Answer a pre-screening question using the user's profile
   */
  async answerQuestion(question, personalInfo, context = {}) {
    if (!this.client) {
      return { answer: '', confidence: 0, source: 'no-ai' };
    }

    const prompt = `You are filling out a job application for a candidate. Answer the following question based on their profile.

Question: "${question}"

Candidate profile:
${JSON.stringify(personalInfo, null, 2).substring(0, 4000)}

Job context:
- Title: ${context.jobTitle || 'Unknown'}
- Company: ${context.company || 'Unknown'}

Rules:
1. Answer honestly and accurately based on the profile data
2. If the profile doesn't have enough info, provide a reasonable professional answer
3. Keep answers concise but complete
4. For yes/no questions, answer "Yes" or "No" clearly
5. For experience questions, reference specific skills/years from the profile
6. Never lie about qualifications

Respond in JSON:
{
  "answer": "...",
  "confidence": 0-100,
  "reasoning": "..."
}`;

    try {
      const result = await this._callLLM(prompt);
      const parsed = JSON.parse(result);
      return { ...parsed, source: 'ai' };
    } catch (err) {
      console.error('[AI] Question answering failed:', err.message);
      return { answer: '', confidence: 0, source: 'ai-error', error: err.message };
    }
  }

  /**
   * Evaluate job relevance against user profile
   */
  async evaluateRelevance(jobDescription, personalInfo, preferences = {}) {
    if (!this.client) {
      return { score: 50, reasons: ['AI unavailable — defaulting to 50'], recommend: true };
    }

    const prompt = `You are evaluating whether a job matches a candidate's profile and preferences.

Job Description:
${jobDescription.substring(0, 4000)}

Candidate Profile:
- Current title: ${personalInfo.professional?.currentTitle || 'N/A'}
- Years experience: ${personalInfo.professional?.yearsExp || 'N/A'}
- Skills: ${personalInfo.skills?.technicalSkills || 'N/A'}
- Desired titles: ${(personalInfo.professional?.desiredTitles || []).join(', ') || 'N/A'}
- Salary range: ${personalInfo.professional?.salaryMin || 'N/A'} - ${personalInfo.professional?.salaryDesired || 'N/A'} ${personalInfo.professional?.salaryCurrency || 'USD'}
- Work mode preference: ${personalInfo.professional?.workMode || 'any'}
- Work authorization: ${personalInfo.legal?.workAuthorization || 'N/A'}

Minimum relevance score to apply: ${preferences.minRelevanceScore || 60}

Evaluate on these criteria (each 0-20 points):
1. Skills match (required skills vs candidate skills)
2. Experience level match (years + seniority)
3. Title/role alignment
4. Salary compatibility (if mentioned)
5. Location/remote compatibility

Respond in JSON:
{
  "score": 0-100,
  "breakdown": {
    "skills": 0-20,
    "experience": 0-20,
    "titleMatch": 0-20,
    "salary": 0-20,
    "location": 0-20
  },
  "reasons": ["..."],
  "missingSkills": ["..."],
  "recommend": true/false
}`;

    try {
      const result = await this._callLLM(prompt);
      return JSON.parse(result);
    } catch (err) {
      console.error('[AI] Relevance evaluation failed:', err.message);
      return { score: 50, reasons: ['AI evaluation failed'], recommend: true };
    }
  }

  /**
   * Call the LLM API
   */
  async _callLLM(prompt) {
    if (this.provider === 'openai') {
      const response = await this.client.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: 2000,
        response_format: { type: 'json_object' }
      });
      return response.choices[0].message.content;
    } else if (this.provider === 'anthropic') {
      const response = await this.client.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }]
      });
      return response.content[0].text;
    }
    throw new Error(`Unknown AI provider: ${this.provider}`);
  }

  /**
   * Fallback analysis when AI is not available
   */
  _fallbackAnalysis(pageContent) {
    const lower = pageContent.toLowerCase();
    const isLogin = /sign.?in|log.?in|password|username/.test(lower);
    const isSignup = /sign.?up|create.?account|register/.test(lower);
    const isForm = /apply|application|submit|resume|cover.?letter/.test(lower);
    const isAssessment = /assessment|personality.?test|coding.?challenge|aptitude/.test(lower);

    return {
      pageType: isAssessment ? 'assessment' : isLogin ? 'login' : isSignup ? 'signup' : isForm ? 'application-form' : 'other',
      actions: [],
      formFields: [],
      nextButton: null,
      hasBlocking: false,
      blockingType: 'none',
      isAssessment,
      assessmentType: isAssessment ? 'unknown' : 'none',
      confidence: 30,
      notes: 'AI unavailable — using keyword-based fallback analysis'
    };
  }

  isAvailable() {
    return !!this.client;
  }
}

module.exports = AIAnalyzer;
