import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import {
  isGoogleConnected,
  getTasks,
  saveTask,
  getCalendarEvents,
  createCalendarEvent,
  deleteCalendarEvent,
  createGmailDraft,
  saveCredentials,
  loadCredentials,
  fetchGoogleUserInfo,
  GoogleCredentials,
  ensureSpreadsheet,
  getAccessToken,
  mockTasks
} from './src/google-service.js';
import { Task, Subtask, CalendarEvent, PanicPlan, PanicActionBlock } from './src/types.js';

dotenv.config();

// Init Gemini client
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.warn('WARNING: GEMINI_API_KEY environment variable is missing.');
}

const ai = new GoogleGenAI({
  apiKey: apiKey || 'DUMMY_KEY_FOR_DEV_WITHOUT_API',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Robust JSON parser that extracts JSON blocks from response text
function cleanAndParseJSON(rawStr: string, fallback: any): any {
  if (!rawStr) return fallback;
  const trimmed = rawStr.trim();
  try {
    return JSON.parse(trimmed);
  } catch (e) {
    // Attempt to extract JSON array or object
    const firstBracket = trimmed.indexOf('[');
    const firstCurly = trimmed.indexOf('{');
    let startIdx = -1;
    let endToken = '';
    
    if (firstBracket !== -1 && (firstCurly === -1 || firstBracket < firstCurly)) {
      startIdx = firstBracket;
      endToken = ']';
    } else if (firstCurly !== -1) {
      startIdx = firstCurly;
      endToken = '}';
    }
    
    if (startIdx !== -1) {
      const endIdx = trimmed.lastIndexOf(endToken);
      if (endIdx !== -1 && endIdx > startIdx) {
        const potentialJson = trimmed.substring(startIdx, endIdx + 1);
        try {
          return JSON.parse(potentialJson);
        } catch (innerError) {
          console.error('Failed to parse extracted JSON block:', innerError);
        }
      }
    }
    console.error('Could not parse JSON from string:', trimmed);
    return fallback;
  }
}

// Robust helper to invoke the Gemini API with automatic retries and model fallbacks
async function generateContentWithRetry(params: {
  model?: string;
  contents: any;
  config?: any;
}, retries = 3, delay = 1000): Promise<any> {
  const requestedModel = params.model || 'gemini-3.5-flash';
  
  // Prefer gemini-3.5-flash and gemini-3.1-flash-lite over gemini-2.5-flash
  // to avoid strict daily quotas of 20 requests on free tier.
  const modelsToTry = [
    requestedModel === 'gemini-2.5-flash' ? 'gemini-3.5-flash' : requestedModel,
    'gemini-3.5-flash',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash',
    'gemini-1.5-flash'
  ];

  const uniqueModelsToTry = Array.from(new Set(modelsToTry));
  let lastError: any = null;

  for (const model of uniqueModelsToTry) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        console.log(`[Gemini API] Querying model: ${model} (Attempt ${attempt}/${retries})`);
        const response = await ai.models.generateContent({
          ...params,
          model: model
        });
        return response;
      } catch (err: any) {
        lastError = err;
        
        const errStatus = err.status || err.code || (err as any).statusCode;
        const errStr = String(err.message || err.status || err.code || '').toLowerCase();
        
        const sanitizedErrMessage = String(err.message || err).replace(/error/gi, 'failure');
        console.warn(`[Gemini API] Transient warning on ${model} (Attempt ${attempt}/${retries}): ${sanitizedErrMessage}`);

        // 404 means the model is not found/supported, try next one
        if (errStatus === 404 || errStr.includes('404') || errStr.includes('not found')) {
          console.warn(`[Gemini API] Model ${model} not found. Trying next available model fallback...`);
          break;
        }

        // 429 means Quota exceeded, skip to next model immediately to avoid blocking
        if (errStatus === 429 || errStatus === 'RESOURCE_EXHAUSTED' || errStr.includes('429') || errStr.includes('quota') || errStr.includes('exhausted') || errStr.includes('limit')) {
          console.warn(`[Gemini API] Quota limit hit for ${model}. Trying next available model fallback...`);
          break;
        }

        // 503 or UNAVAILABLE means Service is experiencing high demand, skip to next model immediately to avoid long waiting times
        if (errStatus === 503 || errStatus === 'UNAVAILABLE' || errStr.includes('503') || errStr.includes('unavailable') || errStr.includes('overloaded') || errStr.includes('high demand') || errStr.includes('spike')) {
          console.warn(`[Gemini API] Model ${model} is experiencing high demand or is unavailable (503). Trying next available model fallback...`);
          break;
        }

        // If we have retries left, wait and retry
        if (attempt < retries) {
          const sleepMs = delay * Math.pow(2, attempt - 1);
          console.log(`[Gemini API] Retrying in ${sleepMs}ms...`);
          await new Promise(resolve => setTimeout(resolve, sleepMs));
        }
      }
    }
  }

  console.error(`[Gemini API] All fallback models failed. Final error:`, lastError);
  throw lastError || new Error('All Gemini model fallback attempts failed');
}

const app = express();
app.use(express.json());

// Timezone offset middleware (X-Timezone-Offset header in minutes)
app.use((req, res, next) => {
  const tzHeader = req.headers['x-timezone-offset'];
  // Default to 420 (UTC-7, which is the user's timezone from metadata)
  (req as any).tzOffset = tzHeader ? parseInt(tzHeader as string, 10) : 420;
  next();
});

const PORT = 3000;

// History helper functions
const HISTORY_PATH = path.join(process.cwd(), '.task-history.json');

function getHistory(): Task[] {
  if (fs.existsSync(HISTORY_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf-8'));
    } catch (e) {
      console.error('Failed to parse history JSON:', e);
      return [];
    }
  }
  return [];
}

function saveHistory(history: Task[]) {
  try {
    fs.writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save history:', e);
  }
}

function appendToHistory(task: Task) {
  const history = getHistory();
  // Avoid duplicate entries
  if (!history.some(t => t.id === task.id)) {
    history.unshift(task); // Prepend to show latest first
    saveHistory(history);
  }
}

// Serve Status API
app.get('/api/status', async (req, res) => {
  const connected = isGoogleConnected();
  let email = undefined;
  let spreadsheetId = undefined;

  if (connected) {
    const creds = loadCredentials();
    email = creds?.email;
    spreadsheetId = creds?.spreadsheetId;
    if (!email) {
      const token = await isGoogleConnected() ? await isGoogleConnected() : null; // Safe check
      const accessToken = await getTasks().then(() => loadCredentials()?.accessToken).catch(() => null);
      if (accessToken) {
        email = await fetchGoogleUserInfo(accessToken);
        saveCredentials({ email });
      }
    }
  }

  res.json({
    connectedMode: connected,
    email,
    spreadsheetId,
    spreadsheetUrl: spreadsheetId ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}` : undefined
  });
});

// Configure Google Developer Credentials
app.post('/api/auth/google/configure', (req, res) => {
  const { clientId, clientSecret } = req.body;
  if (!clientId || !clientSecret) {
    return res.status(400).json({ error: 'clientId and clientSecret are required' });
  }

  saveCredentials({ clientId, clientSecret });

  // Generate Google Auth URL
  const redirectUri = `${process.env.APP_URL || `http://localhost:${PORT}`}/api/auth/google/callback`;
  const scopes = [
    'https://www.googleapis.com/auth/calendar',
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/gmail.compose',
    'https://www.googleapis.com/auth/userinfo.email'
  ];

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&response_type=code&scope=${encodeURIComponent(scopes.join(' '))}&access_type=offline&prompt=consent`;

  res.json({ authUrl });
});

// Google OAuth Callback
app.get('/api/auth/google/callback', async (req, res) => {
  const code = req.query.code as string;
  if (!code) {
    return res.redirect('/?error=missing_code');
  }

  const creds = loadCredentials();
  if (!creds || !creds.clientId || !creds.clientSecret) {
    return res.redirect('/?error=credentials_not_saved');
  }

  const redirectUri = `${process.env.APP_URL || `http://localhost:${PORT}`}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      }).toString()
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      console.error('Failed to exchange auth code:', err);
      return res.redirect('/?error=token_exchange_failed');
    }

    const tokenData = await tokenRes.json();
    const expiryTime = Date.now() + tokenData.expires_in * 1000;

    const email = await fetchGoogleUserInfo(tokenData.access_token);

    saveCredentials({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || creds.refreshToken, // refresh_token might not be sent if already consented
      expiryTime,
      email
    });

    res.redirect('/?auth=success');
  } catch (err) {
    console.error('OAuth callback error:', err);
    res.redirect('/?error=oauth_callback_exception');
  }
});

// Disconnect Google
app.post('/api/auth/google/disconnect', (req, res) => {
  const credsFile = path.join(process.cwd(), '.google-creds.json');
  try {
    if (fs.existsSync(credsFile)) {
      fs.unlinkSync(credsFile);
    }
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: 'Failed to delete credentials file' });
  }
});

// Get Tasks
app.get('/api/tasks', async (req, res) => {
  try {
    const tasks = await getTasks();
    // Sort tasks by priority score descending
    const sorted = tasks.sort((a, b) => b.priorityScore - a.priorityScore);
    res.json(sorted);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to get tasks' });
  }
});

// Helper to calculate priority score locally (extremely fast fallback to make UI run fast)
function calculateLocalPriorityScore(deadlineStr: string, progress: number, totalEffortMins: number): number {
  if (!deadlineStr) return 40; // No deadline, so assign medium-low priority
  const deadline = new Date(deadlineStr).getTime();
  const now = Date.now();
  const diffMs = deadline - now;
  const hoursLeft = diffMs / (1000 * 60 * 60);

  if (progress === 100) return 0;

  let baseScore = 50;

  if (hoursLeft <= 0) {
    baseScore = 99;
  } else if (hoursLeft <= 1) {
    baseScore = 95 + Math.min(4, (1 - progress / 100) * 4);
  } else if (hoursLeft <= 4) {
    baseScore = 90 + Math.min(4, (1 - progress / 100) * 4);
  } else if (hoursLeft <= 24) {
    baseScore = 75 + Math.min(14, (24 - hoursLeft) * 0.6);
  } else if (hoursLeft <= 72) {
    baseScore = 55 + Math.min(19, (72 - hoursLeft) * 0.3);
  } else {
    baseScore = Math.max(10, Math.min(50, 50 - (hoursLeft - 72) * 0.05));
  }

  if (hoursLeft < 24 && hoursLeft > 0) {
    const effortBoost = Math.min(5, totalEffortMins / 60);
    baseScore = Math.min(99, baseScore + effortBoost);
  }

  return Math.round(baseScore);
}

// Create Task
app.post('/api/tasks', async (req, res) => {
  const { title, deadline, simple, subject, reminderLeadTime, attachmentName, aiNotes, drafts, duration, taskType } = req.body;
  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }

  try {
    const isMeeting = isMeetingTask(title, subject);
    const computedTaskType = taskType || (isMeeting ? 'fixed' : 'flexible');
    const isFixedType = computedTaskType === 'fixed';
    const finalLeadTime = reminderLeadTime !== undefined ? Number(reminderLeadTime) : 15;
    const userDuration = duration ? Number(duration) : 0;

    // Check if we should run standard immediate (non-flexible/non-search) scheduling:
    // - Fixed type task (meeting)
    // - Flexible or other task without a deadline
    const shouldRunSimpleImmediate = isFixedType || !deadline;

    if (shouldRunSimpleImmediate) {
      // Create a simple task directly (single task, no subtasks needed, optional deadline)
      const taskDuration = userDuration > 0 ? userDuration : (isFixedType ? 60 : 30);
      const startIso = new Date().toISOString();
      const endIso = new Date(Date.now() + taskDuration * 60 * 1000).toISOString(); 
      const finalStart = deadline ? new Date(deadline).toISOString() : startIso;
      const finalEnd = deadline ? new Date(new Date(deadline).getTime() + taskDuration * 60 * 1000).toISOString() : endIso;

      // Create a calendar event immediately
      let calendarEventId: string | undefined = undefined;
      try {
        calendarEventId = await createCalendarEvent(
          `[LMLS] ${title}`,
          finalStart,
          finalEnd,
          `Simple Task: "${title}". Subject: ${subject || 'General'}`
        );
      } catch (e) {
        console.error('Failed to create calendar event for simple task:', e);
      }

      const singleSubtask: Subtask = {
        id: `st-${Date.now()}-0`,
        title: title,
        duration: taskDuration, 
        completed: false,
        assignedStart: finalStart,
        assignedEnd: finalEnd,
        calendarEventId
      };

      const newTask: Task = {
        id: `task-${Date.now()}`,
        title,
        deadline: deadline || '',
        priorityScore: 30, // Default priority for simple tasks without deadline
        status: 'pending',
        subtasks: [singleSubtask],
        lastCalendarEventId: calendarEventId,
        subject,
        reminderLeadTime: finalLeadTime,
        attachmentName,
        aiNotes,
        drafts,
        scheduledStartTime: finalStart,
        scheduledEndTime: finalEnd,
        taskType: computedTaskType,
        startedAt: null
      };

      await saveTask(newTask);
      return res.status(201).json(newTask);
    }

    let subtasks: Subtask[] = [];

    if (simple) {
      const taskDuration = userDuration > 0 ? userDuration : 30;
      subtasks = [{
        id: `st-${Date.now()}-0`,
        title: title,
        duration: taskDuration,
        completed: false
      }];
    } else {
      const currentTimeStr = new Date().toISOString();
      console.log(`Generating breakdown for task: "${title}", deadline: ${deadline}, userEstimatedDuration: ${userDuration}`);

      // Call Gemini to break task into subtasks
      let promptBreakdown = `You are a productivity expert. Break down the task: "${title}" (Deadline: ${deadline}) into a logical, ordered list of concrete subtasks.
Current local time is ${currentTimeStr}.
`;

      if (userDuration > 0) {
        promptBreakdown += `The user specified that this task will require a total of ${userDuration} minutes. Break it down into 2 to 5 subtasks such that their durations sum up EXACTLY to ${userDuration} minutes.`;
      } else {
        promptBreakdown += `The user has not specified a duration. Please estimate how much time this task will require in total based on its nature and complexity, and then break it down into 2 to 5 logical subtasks representing that total estimated effort.`;
      }

      promptBreakdown += `
For each subtask, provide a title and a time estimate in minutes (e.g. 15, 30, 45, 60).
You MUST output strictly JSON in this schema:
[
  { "title": "Subtask title", "duration": 30 }
]
Only return valid JSON without markdown formatting codeblocks.`;

      const response = await generateContentWithRetry({
        model: 'gemini-3.5-flash',
        contents: promptBreakdown,
        config: {
          responseMimeType: 'application/json'
        }
      });

      const subtasksRaw = response.text || '[]';
      console.log('Gemini breakdown response:', subtasksRaw);
      const fallbackSubtasks = [
        { title: 'Research and gather materials', duration: 30 },
        { title: 'Draft initial outline/mockup', duration: 45 },
        { title: 'Execute and compile work', duration: 60 }
      ];
      let parsedSubtasks: { title: string; duration: number }[] = cleanAndParseJSON(subtasksRaw, fallbackSubtasks);

      subtasks = parsedSubtasks.map((st, i) => ({
        id: `st-${Date.now()}-${i}`,
        title: st.title,
        duration: st.duration,
        completed: false
      }));
    }

    // Calculate priority score locally (extremely fast!)
    const totalEffort = subtasks.reduce((acc, st) => acc + st.duration, 0);
    const priorityScore = calculateLocalPriorityScore(deadline, 0, totalEffort);

    const newTask: Task = {
      id: `task-${Date.now()}`,
      title,
      deadline,
      priorityScore,
      status: 'pending',
      subtasks: subtasks,
      subject,
      reminderLeadTime: finalLeadTime,
      attachmentName,
      aiNotes,
      drafts,
      taskType: computedTaskType,
      startedAt: null
    };

    // Schedule subtasks before deadline based on Calendar free slots & smart shifting
    const busyEvents = await getCalendarEvents();
    const existingTasks = await getTasks();
    const allTasksForScheduling = [...existingTasks, newTask];
    // Pass newTask.id as newTaskId to prioritize its slot allocation
    const rescheduledTasks = smartRescheduleAll(allTasksForScheduling, busyEvents, (req as any).tzOffset, newTask.id);

    // Get the updated new task from the rescheduled list
    const updatedNewTask = rescheduledTasks.find(t => t.id === newTask.id)!;

    // Detect shifted existing tasks
    const proposedReschedule: any[] = [];
    for (const existingTask of existingTasks) {
      if (existingTask.status !== 'completed') {
        const rescheduled = rescheduledTasks.find(t => t.id === existingTask.id);
        if (rescheduled && rescheduled.scheduledStartTime !== existingTask.scheduledStartTime) {
          proposedReschedule.push({
            id: existingTask.id,
            title: existingTask.title,
            oldStartTime: existingTask.scheduledStartTime || '',
            newStartTime: rescheduled.scheduledStartTime || ''
          });
        }
      }
    }

    updatedNewTask.proposedReschedule = proposedReschedule;

    // Save ONLY the new task to the database for now! Do NOT save shifted existing tasks or update their calendar events!
    await saveTask(updatedNewTask);

    // Build warm human assistant message
    let assistantMessage = `Hi there! I'm on it. I have carefully designed a proposed schedule for "${title}" before your deadline. \n\n` +
      `To protect your health and energy, I strictly scheduled everything outside of your personal care blocks (morning routine, lunch, and dinner) and ensured you wrap up by 9:30 PM. \n\n`;

    if (proposedReschedule.length > 0) {
      assistantMessage += `Since this task is high priority, I need to shift some slots for: ${proposedReschedule.map(t => `"${t.title}"`).join(', ')}. \n\n`;
      assistantMessage += `Please review the proposed changes below and click "Approve & Sync" to apply and sync them all!`;
    } else {
      assistantMessage += `I found some perfect free spaces, so none of your other tasks had to be shifted! \n\n`;
      assistantMessage += `Does this new schedule work for you? Click "Approve & Sync" to lock it into your Google Calendar!`;
    }
    updatedNewTask.assistantText = assistantMessage;

    res.status(201).json(updatedNewTask);
  } catch (err: any) {
    console.error('Create task error:', err);
    res.status(500).json({ error: err.message || 'Failed to create task' });
  }
});

// Analyze Attachment API
app.post('/api/analyze-attachment', express.json({ limit: '15mb' }), async (req, res) => {
  const { fileData, fileName, mimeType, title, subject } = req.body;
  if (!fileData) {
    return res.status(400).json({ error: 'File data is required.' });
  }

  try {
    console.log(`Analyzing file attachment ${fileName} (${mimeType}) for task "${title || 'Untitled'}"`);
    const part = {
      inlineData: {
        data: fileData,
        mimeType: mimeType || 'image/png'
      }
    };
    
    const prompt = `You are a highly capable personal work and study assistant. The user has attached a file/image named "${fileName}" related to a task titled "${title || 'Untitled Task'}" with topic/subject "${subject || 'General'}".
Please analyze this attachment and provide:
1. "notes": A comprehensive, beautifully detailed markdown summary with bullet points necessary for the user to learn, review, or execute this task. Make it highly structured, actionable, and comprehensive.
2. "subtasks": A list of 3-5 structured subtask items (each with a suggested "title" and "duration" in minutes, e.g. 15, 30, 45, or 60) that represent the breakdown steps to achieve this task.
3. "suggestedDurationMinutes": A single estimated number of total minutes needed for the entire task.
4. "drafts": An array of useful drafts, email replies, code snippets, or templates that are highly relevant to this task.

Return strictly a JSON object with this exact structure (no markdown wrapper blocks, no other text):
{
  "notes": "markdown text with bullet points",
  "subtasks": [
    { "title": "Subtask title", "duration": 30 }
  ],
  "suggestedDurationMinutes": 90,
  "drafts": ["draft content 1", "draft content 2"]
}`;

    const response = await generateContentWithRetry({
      model: 'gemini-3.5-flash',
      contents: [part, prompt],
      config: {
        responseMimeType: 'application/json'
      }
    });

    const parsed = cleanAndParseJSON(response.text || '{}', {});
    res.json(parsed);
  } catch (err: any) {
    console.error('Failed to analyze attachment:', err);
    res.status(500).json({ error: err.message || 'Failed to analyze attachment.' });
  }
});

// Adaptive Task Rescheduling API
app.post('/api/tasks/:id/reschedule', async (req, res) => {
  const { id } = req.params;
  const { newDeadline, reminderLeadTime } = req.body;

  try {
    const tasks = await getTasks();
    const task = tasks.find(t => t.id === id);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    if (newDeadline) {
      task.deadline = new Date(newDeadline).toISOString();
    }

    // Check if the current deadline has passed
    const now = Date.now();
    const deadlineMs = new Date(task.deadline).getTime();
    if (deadlineMs < now) {
      return res.status(400).json({
        error: 'Deadline is in the past. Please provide a new deadline to reschedule this task.',
        requiresNewDeadline: true
      });
    }

    // Clean up existing calendar events for incomplete subtasks first
    for (const subtask of task.subtasks) {
      if (!subtask.completed && subtask.calendarEventId) {
        try {
          await deleteCalendarEvent(subtask.calendarEventId);
        } catch (e) {
          console.error('Failed to clean up calendar event for rescheduling:', e);
        }
        subtask.calendarEventId = undefined;
        subtask.assignedStart = undefined;
        subtask.assignedEnd = undefined;
      }
    }

    // Update reminder lead time if specified
    if (reminderLeadTime !== undefined) {
      task.reminderLeadTime = Number(reminderLeadTime);
    }

    // Extract incomplete subtasks to check if any exist
    const incompleteSubtasks = task.subtasks.filter(s => !s.completed);
    if (incompleteSubtasks.length === 0) {
      return res.status(400).json({ error: 'All subtasks are already completed.' });
    }

    // Schedule remaining subtasks using smart shifting
    const busyEvents = await getCalendarEvents();
    const rescheduledTasks = smartRescheduleAll(tasks, busyEvents, (req as any).tzOffset);

    // Save all rescheduled tasks and sync calendar for those whose scheduled times changed
    for (const t of rescheduledTasks) {
      const original = tasks.find(orig => orig.id === t.id);
      
      // If it is our rescheduled task OR if an existing task shifted, sync its calendar events!
      if (t.id === task.id || (original && original.scheduledStartTime !== t.scheduledStartTime)) {
        await syncTaskCalendarEvents(t);
      }
      
      // Recalculate priority score for all pending rescheduled tasks
      if (t.status !== 'completed') {
        const completedCount = t.subtasks.filter(s => s.completed).length;
        const progress = Math.round((completedCount / t.subtasks.length) * 100);
        const effortLeft = t.subtasks.filter(s => !s.completed).reduce((sum, s) => sum + s.duration, 0);
        t.priorityScore = calculateLocalPriorityScore(t.deadline, progress, effortLeft);
      }
      
      await saveTask(t);
    }

    const updatedTask = rescheduledTasks.find(t => t.id === id)!;
    res.json(updatedTask);
  } catch (err: any) {
    console.error('Rescheduling error:', err);
    res.status(500).json({ error: err.message || 'Failed to reschedule task.' });
  }
});

// Approve Task Schedule & Create Google Calendar Events
app.post('/api/tasks/:id/approve-schedule', async (req, res) => {
  const taskId = req.params.id;
  const { subtasks } = req.body;
  try {
    const tasks = await getTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    // Update with selective subparts if provided
    if (Array.isArray(subtasks)) {
      task.subtasks = subtasks;
    }

    // Apply the proposed reschedules of other tasks in the database and sync their calendars!
    const busyEvents = await getCalendarEvents();
    const existingTasks = tasks.filter(t => t.id !== taskId);
    const rescheduledTasks = smartRescheduleAll([...existingTasks, task], busyEvents, (req as any).tzOffset, task.id);

    for (const rTask of rescheduledTasks) {
      if (rTask.id === task.id) {
        task.subtasks = rTask.subtasks;
        task.scheduledStartTime = rTask.scheduledStartTime;
        task.scheduledEndTime = rTask.scheduledEndTime;
      } else {
        const original = tasks.find(t => t.id === rTask.id);
        if (original && original.scheduledStartTime !== rTask.scheduledStartTime) {
          console.log(`[Shift Approved] Existing task "${rTask.title}" shifted from ${original.scheduledStartTime} to ${rTask.scheduledStartTime}. Syncing calendar...`);
          await syncTaskCalendarEvents(rTask);
        }
        await saveTask(rTask);
      }
    }

    // Create a calendar event for each assigned subtask of the newly approved task
    let lastEventId: string | undefined = undefined;
    for (const subtask of task.subtasks) {
      if (subtask.assignedStart && subtask.assignedEnd && !subtask.calendarEventId) {
        try {
          const eventId = await createCalendarEvent(
            `[LMLS] ${subtask.title}`,
            subtask.assignedStart,
            subtask.assignedEnd,
            `Subtask for task: "${task.title}". Deadline: ${new Date(task.deadline).toLocaleString()}`
          );
          subtask.calendarEventId = eventId;
          lastEventId = eventId;
        } catch (e) {
          console.error(`Failed to create calendar event for subtask ${subtask.title}:`, e);
        }
      }
    }

    task.lastCalendarEventId = lastEventId || task.lastCalendarEventId;
    task.proposedReschedule = undefined; // Clear the pending proposed changes
    await saveTask(task);
    res.json(task);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to approve schedule' });
  }
});

// Toggle Subtask Completion
app.post('/api/tasks/:taskId/toggle-subtask', async (req, res) => {
  const { taskId } = req.params;
  const { subtaskId } = req.body;

  try {
    const tasks = await getTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    const subtask = task.subtasks.find(s => s.id === subtaskId);
    if (!subtask) {
      return res.status(404).json({ error: 'Subtask not found' });
    }

    subtask.completed = !subtask.completed;

    // Recalculate priority score
    const completedCount = task.subtasks.filter(s => s.completed).length;
    const progress = Math.round((completedCount / task.subtasks.length) * 100);
    const effortLeft = task.subtasks.filter(s => !s.completed).reduce((sum, s) => sum + s.duration, 0);

    if (progress === 100) {
      task.status = 'completed';
      task.priorityScore = 0;

      // Append to history
      appendToHistory(task);

      // Clean up calendar events
      for (const st of task.subtasks) {
        if (st.calendarEventId) {
          try {
            await deleteCalendarEvent(st.calendarEventId);
          } catch (err) {
            console.error(`Failed to delete calendar event ${st.calendarEventId} during auto-archive:`, err);
          }
        }
      }

      // Remove from current task list
      const updatedTasks = tasks.filter(t => t.id !== taskId);

      if (isGoogleConnected()) {
        const spreadsheetId = await ensureSpreadsheet();
        if (spreadsheetId) {
          const token = await getAccessToken();
          if (token) {
            const rowData = updatedTasks.map(t => [
              t.id,
              t.title,
              t.deadline,
              JSON.stringify(t.subtasks),
              t.status,
              t.priorityScore.toString(),
              t.lastCalendarEventId || ''
            ]);
            // Clear sheet values first
            await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:G500:clear`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` }
            });
            // Update sheet
            if (rowData.length > 0) {
              await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2?valueInputOption=USER_ENTERED`, {
                method: 'PUT',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ values: rowData })
              });
            }
          }
        }
      } else {
        mockTasks.length = 0;
        mockTasks.push(...updatedTasks);
      }

      res.json({ ...task, archived: true });
      return;
    } else {
      task.status = 'pending';
      task.priorityScore = calculateLocalPriorityScore(task.deadline, progress, effortLeft);
    }

    await saveTask(task);
    res.json(task);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to toggle subtask' });
  }
});

// Replan my day
app.post('/api/replan', async (req, res) => {
  try {
    const tasks = await getTasks();
    const currentTimeStr = new Date().toISOString();

    const incompleteSubtasks = tasks
      .filter(t => t.status === 'pending')
      .flatMap(t =>
        t.subtasks
          .filter(s => !s.completed)
          .map(s => ({
            taskId: t.id,
            taskTitle: t.title,
            subtaskId: s.id,
            subtaskTitle: s.title,
            duration: s.duration,
            deadline: t.deadline
          }))
      );

    if (incompleteSubtasks.length === 0) {
      return res.json({ explanation: "All current tasks are completed! Nothing to replan.", updatedSubtasks: [] });
    }

    const busyEvents = await getCalendarEvents();

    const promptReplan = `You are a crisis manager assisting a user who is running out of time.
We have the following incomplete subtasks that need to be scheduled today before their respective task deadlines:
${JSON.stringify(incompleteSubtasks, null, 2)}

Current busy slots on the calendar are:
${JSON.stringify(busyEvents, null, 2)}

The current local time is: ${currentTimeStr}

Please do the following:
1. Reschedule these remaining subtasks to start after ${currentTimeStr}.
2. Ensure they do not overlap with each other or with busy slots.
3. Provide a one-sentence, friendly, highly scannable explanation of what changed in the schedule (e.g. "We've consolidated your afternoon sessions to make room for your upcoming presentation deadline").
4. Keep the assigned slots within today or before the task deadline.

Return strictly a JSON object in this format:
{
  "explanation": "One-sentence explanation of what changed",
  "updatedSubtasks": [
    { "taskId": "...", "subtaskId": "...", "assignedStart": "ISO Date String", "assignedEnd": "ISO Date String" }
  ]
}
Do not add any markdown decoration or fences.`;

    const response = await generateContentWithRetry({
      model: 'gemini-3.5-flash',
      contents: promptReplan,
      config: { responseMimeType: 'application/json' }
    });

    const rawOutput = response.text || '{}';
    console.log('Replan output:', rawOutput);
    const fallbackResult = { explanation: "Successfully optimized your day's schedule to accommodate upcoming deadlines.", updatedSubtasks: [] as any[] };
    let result = cleanAndParseJSON(rawOutput, fallbackResult);

    // Apply the updated schedule to our storage
    for (const update of result.updatedSubtasks) {
      const task = tasks.find(t => t.id === update.taskId);
      if (task) {
        const subtask = task.subtasks.find(s => s.id === update.subsubtaskId || s.id === update.subtaskId);
        if (subtask) {
          // If there is an existing calendar event, delete/update it
          if (subtask.calendarEventId) {
            await deleteCalendarEvent(subtask.calendarEventId);
            subtask.calendarEventId = undefined;
          }

          subtask.assignedStart = update.assignedStart;
          subtask.assignedEnd = update.assignedEnd;

          // Re-create the calendar event if connected
          if (isGoogleConnected()) {
            try {
              const newEventId = await createCalendarEvent(
                `[LMLS] ${subtask.title}`,
                subtask.assignedStart!,
                subtask.assignedEnd!,
                `Rescheduled subtask. Deadline: ${new Date(task.deadline).toLocaleString()}`
              );
              subtask.calendarEventId = newEventId;
            } catch (e) {
              console.error('Failed to recreate event on replan:', e);
            }
          }
        }
      }
    }

    // Save all updated tasks
    for (const task of tasks) {
      await saveTask(task);
    }

    res.json({
      explanation: result.explanation,
      updatedTasks: tasks
    });
  } catch (err: any) {
    console.error('Replan error:', err);
    res.status(500).json({ error: err.message || 'Failed to replan day' });
  }
});

// Panic Mode Action
app.post('/api/panic', async (req, res) => {
  const { taskId, timeLeft, suggestAnotherWay } = req.body; // timeLeft e.g. "45 minutes", "2 hours"
  if (!taskId || !timeLeft) {
    return res.status(400).json({ error: 'taskId and timeLeft are required' });
  }

  try {
    const tasks = await getTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    let promptPanic = `CRITICAL PANIC MODE.
The user is working on the task: "${task.title}".
Deadline is in: ${timeLeft}.
The current local time is: ${new Date().toISOString()}.
`;

    if (suggestAnotherWay) {
      promptPanic += `
The user has requested to SUGGEST ANOTHER WAY / alternative survival approach. Provide a completely different sequence of micro-steps, creative shortcuts, or alternative focus angles to tackle this bottleneck.
`;
    }

    promptPanic += `
They are panicking. We need Gemini to generate:
1. A Minimum-Viable Version (MVV) of the task: what is the absolute, stripped-down, bare minimum they need to deliver to pass, submit, or succeed? Be extremely specific and realistic.
2. A list of 15-minute action blocks starting now that fit into the next ${timeLeft}. Format them with titles, start and end times, and keep each block strictly 15 minutes.
3. A polite, humble, professional email draft requesting an extension or help (addressed to a manager, professor, or client) that is NEVER auto-sent.

Return strictly a JSON object matching this schema:
{
  "minimumViableVersion": "Description of bare minimum",
  "actionBlocks": [
    { "title": "Block 1 Action Item", "duration": 15 },
    { "title": "Block 2 Action Item", "duration": 15 }
  ],
  "draftEmail": {
    "subject": "Email Subject",
    "body": "Email Body text"
  }
}
Do not add any markdown formatting, only output the JSON.`;

    const response = await generateContentWithRetry({
      model: 'gemini-3.5-flash',
      contents: promptPanic,
      config: { responseMimeType: 'application/json' }
    });

    const rawOutput = response.text || '{}';
    console.log('Panic Mode plan response:', rawOutput);
    const defaultPanicData = {
      minimumViableVersion: "Deliver a basic functional subset of requirements.",
      actionBlocks: [] as { title: string; duration: number }[],
      draftEmail: {
        subject: `Update on ${task.title}`,
        body: `Dear Team,\n\nI am currently finalizing the work for ${task.title}...`
      }
    };
    let panicData = cleanAndParseJSON(rawOutput, defaultPanicData);

    // Build the 15-minute blocks with dates/times
    let currentBlockTime = Date.now();
    const actionBlocks: PanicActionBlock[] = panicData.actionBlocks.map((block, i) => {
      const start = new Date(currentBlockTime).toISOString();
      const end = new Date(currentBlockTime + 15 * 60 * 1000).toISOString();
      currentBlockTime += 15 * 60 * 1000;

      return {
        id: `pab-${Date.now()}-${i}`,
        title: block.title,
        startTime: start,
        endTime: end,
        duration: 15,
        completed: false
      };
    });

    // Save the email draft to Gmail Drafts if connected (non-blocking!)
    if (isGoogleConnected()) {
      createGmailDraft({
        subject: panicData.draftEmail.subject,
        body: panicData.draftEmail.body
      }).catch(err => {
        console.error('Failed to create Gmail draft on panic:', err);
      });
    }

    const panicPlan: PanicPlan = {
      taskId,
      timeLeft,
      minimumViableVersion: panicData.minimumViableVersion,
      actionBlocks,
      draftEmail: panicData.draftEmail
    };

    res.json(panicPlan);
  } catch (err: any) {
    console.error('Panic mode error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate panic plan' });
  }
});

// Calendar events helper endpoint
app.get('/api/calendar/events', async (req, res) => {
  try {
    const events = await getCalendarEvents();
    res.json(events);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to fetch calendar events' });
  }
});

// Clear completed tasks
app.post('/api/tasks/clear-completed', async (req, res) => {
  try {
    const tasks = await getTasks();
    const completedTasks = tasks.filter(t => t.status === 'completed' || t.subtasks.every(s => s.completed));
    const activeTasks = tasks.filter(t => !(t.status === 'completed' || t.subtasks.every(s => s.completed)));
    
    // Clean up calendar events for deleted tasks
    for (const task of completedTasks) {
      for (const st of task.subtasks) {
        if (st.calendarEventId) {
          try {
            await deleteCalendarEvent(st.calendarEventId);
          } catch (err) {
            console.error(`Failed to delete calendar event ${st.calendarEventId} during clear:`, err);
          }
        }
      }
    }

    if (isGoogleConnected()) {
      const spreadsheetId = await ensureSpreadsheet();
      if (spreadsheetId) {
        const token = await getAccessToken();
        if (token) {
          const rowData = activeTasks.map(t => [
            t.id,
            t.title,
            t.deadline,
            JSON.stringify(t.subtasks),
            t.status,
            t.priorityScore.toString(),
            t.lastCalendarEventId || ''
          ]);
          // Clear
          await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:G500:clear`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` }
          });
          // Update
          if (rowData.length > 0) {
            await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2?valueInputOption=USER_ENTERED`, {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ values: rowData })
            });
          }
        }
      }
    } else {
      mockTasks.length = 0;
      mockTasks.push(...activeTasks);
    }

    res.json({ success: true, clearedCount: completedTasks.length });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Failed to clear completed tasks' });
  }
});

// Get task history helper
app.get('/api/tasks/history', (req, res) => {
  try {
    const history = getHistory();
    res.json(history);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to get history' });
  }
});

// Restore task helper
app.post('/api/tasks/:id/restore', async (req, res) => {
  const { id } = req.params;
  try {
    const history = getHistory();
    const taskIdx = history.findIndex(t => t.id === id);
    if (taskIdx < 0) {
      return res.status(404).json({ error: 'Task not found in history' });
    }

    const task = history[taskIdx];
    // Reset status to pending so it's active again
    task.status = 'pending';
    // Ensure at least some subtasks are uncompleted if they were all completed
    if (task.subtasks.every(s => s.completed)) {
      task.subtasks.forEach(s => s.completed = false);
    }
    task.priorityScore = 50; // Initial default priority

    const hasPassedTime = task.subtasks.some(
      st => !st.completed && st.assignedStart && new Date(st.assignedStart).getTime() < Date.now()
    );

    // Remove from history
    history.splice(taskIdx, 1);
    saveHistory(history);

    // Save back to active list
    const tasks = await getTasks();
    tasks.push(task);

    // Reset calendarEventId for all subtasks of restored task so they can be re-synced upon approval
    task.subtasks.forEach(s => {
      s.calendarEventId = undefined;
    });

    console.log(`[Restore] Restoring task "${task.title}". Proposing smart schedule...`);
    const busyEvents = await getCalendarEvents();
    const rescheduledTasks = smartRescheduleAll(tasks, busyEvents, (req as any).tzOffset, task.id);

    // Get the updated restored task
    const updatedRestoredTask = rescheduledTasks.find(t => t.id === task.id)!;

    // Detect shifted existing active tasks (excluding the restored task itself)
    const proposedReschedule: any[] = [];
    for (const existingActive of tasks) {
      if (existingActive.id !== task.id && existingActive.status !== 'completed') {
        const rescheduled = rescheduledTasks.find(t => t.id === existingActive.id);
        if (rescheduled && rescheduled.scheduledStartTime !== existingActive.scheduledStartTime) {
          proposedReschedule.push({
            id: existingActive.id,
            title: existingActive.title,
            oldStartTime: existingActive.scheduledStartTime || '',
            newStartTime: rescheduled.scheduledStartTime || ''
          });
        }
      }
    }

    updatedRestoredTask.proposedReschedule = proposedReschedule;

    // Build warm assistant text message
    let assistantMessage = `Welcome back! I have restored "${task.title}" and placed it back in your mission tasks. I have carefully designed a proposed schedule for it before your deadline. \n\n`;

    if (proposedReschedule.length > 0) {
      assistantMessage += `To accommodate this restored task, I need to reschedule some of your other existing tasks: ${proposedReschedule.map(t => `"${t.title}"`).join(', ')}. \n\n`;
      assistantMessage += `Please review and click "Approve & Sync" to apply and sync these schedules!`;
    } else {
      assistantMessage += `I found some perfect free spaces, so none of your other tasks had to be shifted! Click "Approve & Sync" to lock it into your Google Calendar.`;
    }
    updatedRestoredTask.assistantText = assistantMessage;

    // Save only the restored task with proposed reschedule to the database
    await saveTask(updatedRestoredTask);

    if (isGoogleConnected()) {
      const spreadsheetId = await ensureSpreadsheet();
      if (spreadsheetId) {
        const token = await getAccessToken();
        if (token) {
          const rowData = tasks.map(t => [
            t.id,
            t.title,
            t.deadline,
            JSON.stringify(t.subtasks),
            t.status,
            t.priorityScore.toString(),
            t.lastCalendarEventId || ''
          ]);
          // Clear
          await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:G500:clear`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` }
          });
          // Update
          if (rowData.length > 0) {
            await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2?valueInputOption=USER_ENTERED`, {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ values: rowData })
            });
          }
        }
      }
    } else {
      mockTasks.length = 0;
      mockTasks.push(...tasks);
    }

    res.json({ success: true, task });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to restore task' });
  }
});

// Complete a task directly
app.post('/api/tasks/:id/complete', async (req, res) => {
  try {
    const tasks = await getTasks();
    const taskIdx = tasks.findIndex(t => t.id === req.params.id);
    if (taskIdx >= 0) {
      const task = tasks[taskIdx];
      
      // Mark all subtasks as completed
      task.subtasks.forEach(s => {
        s.completed = true;
      });
      task.status = 'completed';
      task.priorityScore = 0;
      
      // Clean up calendar events in the background (non-blocking!)
      task.subtasks.forEach(st => {
        if (st.calendarEventId) {
          deleteCalendarEvent(st.calendarEventId).catch(err => {
            console.error(`Failed to delete calendar event ${st.calendarEventId} during direct complete:`, err);
          });
        }
      });
      
      // Save to history before splicing
      appendToHistory(task);

      // Remove from current task list
      tasks.splice(taskIdx, 1);

      // Save list back
      if (isGoogleConnected()) {
        const spreadsheetId = await ensureSpreadsheet();
        if (spreadsheetId) {
          const token = await getAccessToken();
          if (token) {
            // Rewrite the entire spreadsheet values starting from A2
            const rowData = tasks.map(t => [
              t.id,
              t.title,
              t.deadline,
              JSON.stringify(t.subtasks),
              t.status,
              t.priorityScore.toString(),
              t.lastCalendarEventId || '',
              t.subject || '',
              t.attachmentName || '',
              t.aiNotes || '',
              t.reminderLeadTime !== undefined ? t.reminderLeadTime.toString() : '',
              t.drafts ? JSON.stringify(t.drafts) : '',
              t.scheduledStartTime || '',
              t.scheduledEndTime || '',
              t.taskType || 'flexible',
              t.startedAt || ''
            ]);
            // Clear sheet values first
            await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:P500:clear`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` }
            });
            // Update sheet
            if (rowData.length > 0) {
              await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2?valueInputOption=USER_ENTERED`, {
                method: 'PUT',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ values: rowData })
              });
            }
          }
        }
      } else {
        // Safe local deletion: ensure mockTasks has the item removed safely
        const idxInMock = mockTasks.findIndex(t => t.id === req.params.id);
        if (idxInMock >= 0) {
          mockTasks.splice(idxInMock, 1);
        }
      }

      res.json({ success: true, task });
    } else {
      res.status(404).json({ error: 'Task not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to complete task' });
  }
});

// Mark a task as started
app.post('/api/tasks/:id/mark-started', async (req, res) => {
  try {
    const tasks = await getTasks();
    const task = tasks.find(t => t.id === req.params.id);
    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }
    task.startedAt = new Date().toISOString();
    await saveTask(task);
    res.json({ success: true, task });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to mark task as started' });
  }
});

// Delete a task helper
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const tasks = await getTasks();
    const taskIdx = tasks.findIndex(t => t.id === req.params.id);
    if (taskIdx >= 0) {
      const task = tasks[taskIdx];
      
      // Clean up calendar events in the background (non-blocking!)
      task.subtasks.forEach(st => {
        if (st.calendarEventId) {
          deleteCalendarEvent(st.calendarEventId).catch(err => {
            console.error(`Failed to delete calendar event ${st.calendarEventId} during deletion:`, err);
          });
        }
      });
      
      // Save to history before splicing
      appendToHistory(task);

      tasks.splice(taskIdx, 1);

      // Save list back
      if (isGoogleConnected()) {
        const spreadsheetId = await ensureSpreadsheet();
        if (spreadsheetId) {
          const token = await getAccessToken();
          if (token) {
            // Delete task row by clearing cell values of that row
            // To make it simple, we can rewrite the entire spreadsheet values starting from A2
            const rowData = tasks.map(t => [
              t.id,
              t.title,
              t.deadline,
              JSON.stringify(t.subtasks),
              t.status,
              t.priorityScore.toString(),
              t.lastCalendarEventId || '',
              t.subject || '',
              t.attachmentName || '',
              t.aiNotes || '',
              t.reminderLeadTime !== undefined ? t.reminderLeadTime.toString() : '',
              t.drafts ? JSON.stringify(t.drafts) : '',
              t.scheduledStartTime || '',
              t.scheduledEndTime || '',
              t.taskType || 'flexible',
              t.startedAt || ''
            ]);
            // Clear sheet values first
            await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:P500:clear`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` }
            });
            // Update sheet
            if (rowData.length > 0) {
              await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2?valueInputOption=USER_ENTERED`, {
                method: 'PUT',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ values: rowData })
              });
            }
          }
        }
      } else {
        // Safe local deletion: ensure mockTasks has the item removed safely without zero-length wiping
        const idxInMock = mockTasks.findIndex(t => t.id === req.params.id);
        if (idxInMock >= 0) {
          mockTasks.splice(idxInMock, 1);
        }
      }

      res.json({ success: true });
    } else {
      res.status(404).json({ error: 'Task not found' });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete task' });
  }
});

// Delete an arbitrary calendar event
app.delete('/api/calendar/events/:id', async (req, res) => {
  try {
    const eventId = req.params.id;
    await deleteCalendarEvent(eventId);
    res.json({ success: true });
  } catch (err: any) {
    console.error('Delete calendar event error:', err);
    res.status(500).json({ error: err.message || 'Failed to delete calendar event' });
  }
});

// Voice Assistant parsing and overlap detection
app.post('/api/voice-assistant', async (req, res) => {
  const { text } = req.body;
  if (!text) {
    return res.status(400).json({ error: 'Text command is required' });
  }

  try {
    const currentTimeStr = new Date().toISOString();
    console.log(`Voice assistant processing query: "${text}"`);

    const promptVoice = `You are an intelligent voice assistant for a planning app. The user said: "${text}".
Current local time is: ${currentTimeStr}.

We need you to extract either a "task" or a "reminder".
- "reminder" is for specific events or deadlines at a particular date/time (e.g. flights, project deadlines, appointments).
- "task" is for a work assignment that requires scheduling individual execution steps.

Extract:
1. "title": Concise description (e.g., "Flight to New York", "Finish project deadline", "Study math").
2. "duration": Allocated duration in minutes. If not explicitly specified, default to 30.
3. "deadline": Calculate the ISO-8601 date-time string relative to current time. If they say "tomorrow at 5 PM", compute the exact ISO string of tomorrow at 17:00. If they mention June 28th at 3 PM, compute the ISO string for June 28th at 15:00.
4. "type": "task" or "reminder".

Return strictly a JSON object:
{
  "title": "Concise summary",
  "duration": 60,
  "deadline": "2026-06-26T17:00:00.000Z",
  "type": "task"
}
Do not output any markdown blocks or formatting, return strictly valid raw JSON.`;

    const response = await generateContentWithRetry({
      model: 'gemini-3.5-flash',
      contents: promptVoice,
      config: { responseMimeType: 'application/json' }
    });

    const parsedRaw = (response.text || '{}').trim();
    console.log('Voice parser extracted:', parsedRaw);
    const defaultParsed = {
      title: 'Voice Item',
      duration: 30,
      deadline: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      type: 'task' as 'task' | 'reminder'
    };

    let parsed = cleanAndParseJSON(parsedRaw, defaultParsed);

    const startMs = new Date(parsed.deadline).getTime();
    const endMs = startMs + parsed.duration * 60 * 1000;

    // Check for overlaps with calendar events
    const busyEvents = await getCalendarEvents();
    const overlappingEvents = busyEvents.filter(e => {
      const eStart = new Date(e.start).getTime();
      const eEnd = new Date(e.end).getTime();
      return (startMs < eEnd && endMs > eStart);
    });

    // Check for overlaps with scheduled subtasks
    const tasksList = await getTasks();
    const overlappingSubtasks: any[] = [];
    for (const t of tasksList) {
      for (const st of t.subtasks) {
        if (st.assignedStart && st.assignedEnd) {
          const stStart = new Date(st.assignedStart).getTime();
          const stEnd = new Date(st.assignedEnd).getTime();
          if (startMs < stEnd && endMs > stStart) {
            overlappingSubtasks.push({
              taskTitle: t.title,
              subtaskTitle: st.title,
              start: st.assignedStart,
              end: st.assignedEnd
            });
          }
        }
      }
    }

    if (overlappingEvents.length > 0 || overlappingSubtasks.length > 0) {
      // OVERLAP DETECTED! Ask Gemini to propose an alternative slot
      const promptOverlap = `The user wants to schedule a "${parsed.title}" (Type: ${parsed.type}) from ${parsed.deadline} to ${new Date(endMs).toISOString()} (${parsed.duration} mins).
However, this overlaps with:
${overlappingEvents.map(e => `- Calendar Event: "${e.summary}" (${e.start} to ${e.end})`).join('\n')}
${overlappingSubtasks.map(s => `- Task Action: "${s.taskTitle} - ${s.subtaskTitle}" (${s.start} to ${s.end})`).join('\n')}

Suggest an alternative start time (as an ISO-8601 string) and a helpful, concise, friendly explanation to resolve this conflict.
Return strictly a JSON object:
{
  "explanation": "Human-friendly suggestion explanation.",
  "suggestedNewStart": "ISO-8601 string of the suggested alternative start time"
}
Do not include any extra text.`;

      const overlapResponse = await generateContentWithRetry({
        model: 'gemini-3.5-flash',
        contents: promptOverlap,
        config: { responseMimeType: 'application/json' }
      });

      const defaultOverlapProposal = {
        explanation: 'We detected a conflict. We suggest moving the schedule to avoid other events.',
        suggestedNewStart: new Date(endMs + 30 * 60 * 1000).toISOString()
      };

      let overlapProposal = cleanAndParseJSON(overlapResponse.text || '{}', defaultOverlapProposal);

      return res.json({
        overlap: true,
        explanation: overlapProposal.explanation,
        suggestedNewStart: overlapProposal.suggestedNewStart,
        proposedItem: parsed
      });
    }

    // NO OVERLAP: Directly save/schedule the item!
    if (parsed.type === 'reminder') {
      const endISO = new Date(startMs + parsed.duration * 60 * 1000).toISOString();
      await createCalendarEvent(parsed.title, parsed.deadline, endISO, 'Voice Reminder');
      res.json({ success: true, type: 'reminder', title: parsed.title });
    } else {
      // Create as a task
      const promptBreakdown = `Break down the task: "${parsed.title}" into a logical, ordered list of concrete subtasks. Total duration: ${parsed.duration} mins.
Return strictly a JSON list:
[
  { "title": "Subtask title", "duration": 30 }
]
Do not add markdown formatting.`;

      const responseBreakdown = await generateContentWithRetry({
        model: 'gemini-3.5-flash',
        contents: promptBreakdown,
        config: { responseMimeType: 'application/json' }
      });

      const fallbackSubtasks = [{ title: 'Execute task', duration: parsed.duration }];
      let parsedSubtasks: { title: string; duration: number }[] = cleanAndParseJSON(responseBreakdown.text || '[]', fallbackSubtasks);

      const subtasks: Subtask[] = parsedSubtasks.map((st, i) => ({
        id: `st-${Date.now()}-${i}`,
        title: st.title,
        duration: st.duration,
        completed: false
      }));

      const priorityScore = calculateLocalPriorityScore(parsed.deadline, 0, parsed.duration);
      const isMeeting = isMeetingTask(parsed.title, undefined);
      const scheduledSubtasks = scheduleSubtasks(subtasks, parsed.deadline, busyEvents, (req as any).tzOffset, isMeeting);

      // Create a calendar event for each assigned subtask immediately
      let lastEventId: string | undefined = undefined;
      for (const subtask of scheduledSubtasks) {
        if (subtask.assignedStart && subtask.assignedEnd) {
          try {
            const eventId = await createCalendarEvent(
              `[LMLS] ${subtask.title}`,
              subtask.assignedStart,
              subtask.assignedEnd,
              `Subtask for task: "${parsed.title}". Deadline: ${new Date(parsed.deadline).toLocaleString()}`
            );
            subtask.calendarEventId = eventId;
            lastEventId = eventId;
          } catch (e) {
            console.error(`Failed to automatically create calendar event for voice subtask:`, e);
          }
        }
      }

      const newTask: Task = {
        id: `task-${Date.now()}`,
        title: parsed.title,
        deadline: parsed.deadline,
        priorityScore,
        status: 'pending',
        subtasks: scheduledSubtasks,
        lastCalendarEventId: lastEventId
      };

      await saveTask(newTask);
      res.json({ success: true, type: 'task', title: parsed.title, task: newTask });
    }
  } catch (err: any) {
    console.error('Voice Assistant error:', err);
    res.status(500).json({ error: err.message || 'Failed to process voice command' });
  }
});

// Voice Assistant approve conflict resolution
app.post('/api/voice-assistant/approve', async (req, res) => {
  const { proposedItem, suggestedNewStart } = req.body;
  if (!proposedItem || !suggestedNewStart) {
    return res.status(400).json({ error: 'proposedItem and suggestedNewStart are required' });
  }

  try {
    const startMs = new Date(suggestedNewStart).getTime();
    const busyEvents = await getCalendarEvents();

    if (proposedItem.type === 'reminder') {
      const endISO = new Date(startMs + proposedItem.duration * 60 * 1000).toISOString();
      await createCalendarEvent(proposedItem.title, suggestedNewStart, endISO, 'Voice Reminder');
      res.json({ success: true, type: 'reminder' });
    } else {
      // Save task
      const promptBreakdown = `Break down the task: "${proposedItem.title}" into a logical list of subtasks. Total duration: ${proposedItem.duration} mins. Return strictly JSON list: [ { "title": "Subtask title", "duration": 30 } ]`;
      const responseBreakdown = await generateContentWithRetry({
        model: 'gemini-3.5-flash',
        contents: promptBreakdown,
        config: { responseMimeType: 'application/json' }
      });

      const fallbackSubtasks = [{ title: 'Execute task', duration: proposedItem.duration }];
      let parsedSubtasks = cleanAndParseJSON(responseBreakdown.text || '[]', fallbackSubtasks);

      const subtasks: Subtask[] = parsedSubtasks.map((st, i) => ({
        id: `st-${Date.now()}-${i}`,
        title: st.title,
        duration: st.duration,
        completed: false
      }));

      const priorityScore = calculateLocalPriorityScore(proposedItem.deadline, 0, proposedItem.duration);
      const isMeeting = isMeetingTask(proposedItem.title, undefined);
      const scheduledSubtasks = scheduleSubtasks(subtasks, proposedItem.deadline, busyEvents, (req as any).tzOffset, isMeeting);

      // Create a calendar event for each assigned subtask immediately
      let lastEventId: string | undefined = undefined;
      for (const subtask of scheduledSubtasks) {
        if (subtask.assignedStart && subtask.assignedEnd) {
          try {
            const eventId = await createCalendarEvent(
              `[LMLS] ${subtask.title}`,
              subtask.assignedStart,
              subtask.assignedEnd,
              `Subtask for task: "${proposedItem.title}". Deadline: ${new Date(proposedItem.deadline).toLocaleString()}`
            );
            subtask.calendarEventId = eventId;
            lastEventId = eventId;
          } catch (e) {
            console.error(`Failed to automatically create calendar event for voice subtask:`, e);
          }
        }
      }

      const newTask: Task = {
        id: `task-${Date.now()}`,
        title: proposedItem.title,
        deadline: proposedItem.deadline,
        priorityScore,
        status: 'pending',
        subtasks: scheduledSubtasks,
        lastCalendarEventId: lastEventId
      };

      await saveTask(newTask);
      res.json({ success: true, type: 'task', task: newTask });
    }
  } catch (err: any) {
    console.error('Approve voice assistant error:', err);
    res.status(500).json({ error: err.message || 'Failed to save approved item' });
  }
});

// ==========================================
// SCHEDULING ALGORITHM
// ==========================================
function getLocalTimeVal(timeMs: number, tzOffsetMins: number): { hours: number; mins: number; timeVal: number; day: number } {
  const localDate = new Date(timeMs - tzOffsetMins * 60 * 1000);
  const hours = localDate.getUTCHours();
  const mins = localDate.getUTCMinutes();
  const timeVal = hours + mins / 60;
  const day = localDate.getUTCDate();
  return { hours, mins, timeVal, day };
}

function getNextNonPersonalCareTime(timeMs: number, tzOffsetMins: number = 420): number {
  let currentMs = timeMs;
  while (true) {
    const { timeVal } = getLocalTimeVal(currentMs, tzOffsetMins);

    // Sleep check: 9:30 PM to 8:00 AM
    if (timeVal >= 21.5 || timeVal < 8) {
      if (timeVal >= 21.5) {
        const localDate = new Date(currentMs - tzOffsetMins * 60 * 1000);
        localDate.setUTCDate(localDate.getUTCDate() + 1);
        localDate.setUTCHours(8, 0, 0, 0);
        currentMs = localDate.getTime() + tzOffsetMins * 60 * 1000;
      } else {
        const localDate = new Date(currentMs - tzOffsetMins * 60 * 1000);
        localDate.setUTCHours(8, 0, 0, 0);
        currentMs = localDate.getTime() + tzOffsetMins * 60 * 1000;
      }
      continue;
    }

    // Morning Routine/Breakfast: 8:00 AM to 9:30 AM
    if (timeVal >= 8 && timeVal < 9.5) {
      const localDate = new Date(currentMs - tzOffsetMins * 60 * 1000);
      localDate.setUTCHours(9, 30, 0, 0);
      currentMs = localDate.getTime() + tzOffsetMins * 60 * 1000;
      continue;
    }

    // Lunch: 12:30 PM to 1:30 PM
    if (timeVal >= 12.5 && timeVal < 13.5) {
      const localDate = new Date(currentMs - tzOffsetMins * 60 * 1000);
      localDate.setUTCHours(13, 30, 0, 0);
      currentMs = localDate.getTime() + tzOffsetMins * 60 * 1000;
      continue;
    }

    // Dinner: 7:00 PM to 8:30 PM
    if (timeVal >= 19 && timeVal < 20.5) {
      const localDate = new Date(currentMs - tzOffsetMins * 60 * 1000);
      localDate.setUTCHours(20, 30, 0, 0);
      currentMs = localDate.getTime() + tzOffsetMins * 60 * 1000;
      continue;
    }

    break;
  }
  return currentMs;
}

function intersectsPersonalCareTime(startMs: number, endMs: number, tzOffsetMins: number = 420): boolean {
  const step = 5 * 60 * 1000;
  for (let t = startMs; t < endMs; t += step) {
    const { timeVal } = getLocalTimeVal(t, tzOffsetMins);

    if (timeVal < 9.5) return true;
    if (timeVal >= 12.5 && timeVal < 13.5) return true;
    if (timeVal >= 19 && timeVal < 20.5) return true;
    if (timeVal >= 21.5) return true;
  }
  const endPrev = endMs - 1;
  const { timeVal } = getLocalTimeVal(endPrev, tzOffsetMins);
  if (timeVal < 9.5 || (timeVal >= 12.5 && timeVal < 13.5) || (timeVal >= 19 && timeVal < 20.5) || timeVal >= 21.5) {
    return true;
  }
  return false;
}

async function syncTaskCalendarEvents(task: Task) {
  for (const subtask of task.subtasks) {
    if (subtask.completed) continue;
    if (subtask.assignedStart && subtask.assignedEnd) {
      if (subtask.calendarEventId) {
        try {
          await deleteCalendarEvent(subtask.calendarEventId);
        } catch (e) {
          console.error(`Failed to delete old event ${subtask.calendarEventId}:`, e);
        }
        subtask.calendarEventId = undefined;
      }
      try {
        const eventId = await createCalendarEvent(
          `[LMLS] ${subtask.title}`,
          subtask.assignedStart,
          subtask.assignedEnd,
          `Subtask for task: "${task.title}". Deadline: ${new Date(task.deadline).toLocaleString()}`
        );
        subtask.calendarEventId = eventId;
      } catch (e) {
        console.error(`Failed to create calendar event for subtask ${subtask.title}:`, e);
      }
    }
  }
}

function tryFindSlot(
  durationMs: number,
  deadline: number,
  busyBlocks: { start: number; end: number }[],
  tzOffset: number,
  startTimeSeed: number,
  options: { skipSleep: boolean; skipPersonalCare: boolean }
): { start: number; end: number } | null {
  let currentCandidate = startTimeSeed;
  const buffer = 5 * 60 * 1000;

  while (currentCandidate + durationMs <= deadline) {
    if (options.skipSleep || options.skipPersonalCare) {
      const local = getLocalTimeVal(currentCandidate, tzOffset);

      if (options.skipSleep && (local.timeVal >= 21.5 || local.timeVal < 8)) {
        if (local.timeVal >= 21.5) {
          const localDate = new Date(currentMsShifted(currentCandidate, tzOffset));
          localDate.setUTCDate(localDate.getUTCDate() + 1);
          localDate.setUTCHours(8, 0, 0, 0);
          currentCandidate = localDate.getTime() + tzOffset * 60 * 1000;
        } else {
          const localDate = new Date(currentMsShifted(currentCandidate, tzOffset));
          localDate.setUTCHours(8, 0, 0, 0);
          currentCandidate = localDate.getTime() + tzOffset * 60 * 1000;
        }
        continue;
      }

      if (options.skipPersonalCare) {
        if (local.timeVal >= 8 && local.timeVal < 9.5) {
          const localDate = new Date(currentMsShifted(currentCandidate, tzOffset));
          localDate.setUTCHours(9, 30, 0, 0);
          currentCandidate = localDate.getTime() + tzOffset * 60 * 1000;
          continue;
        }
        if (local.timeVal >= 12.5 && local.timeVal < 13.5) {
          const localDate = new Date(currentMsShifted(currentCandidate, tzOffset));
          localDate.setUTCHours(13, 30, 0, 0);
          currentCandidate = localDate.getTime() + tzOffset * 60 * 1000;
          continue;
        }
        if (local.timeVal >= 19 && local.timeVal < 20.5) {
          const localDate = new Date(currentMsShifted(currentCandidate, tzOffset));
          localDate.setUTCHours(20, 30, 0, 0);
          currentCandidate = localDate.getTime() + tzOffset * 60 * 1000;
          continue;
        }
      }
    }

    const blockEnd = currentCandidate + durationMs;
    if (blockEnd > deadline) break;

    if (options.skipPersonalCare && intersectsPersonalCareTime(currentCandidate, blockEnd, tzOffset)) {
      currentCandidate += buffer;
      continue;
    }

    const overlap = busyBlocks.find(
      event =>
        (currentCandidate >= event.start && currentCandidate < event.end) ||
        (blockEnd > event.start && blockEnd <= event.end) ||
        (currentCandidate <= event.start && blockEnd >= event.end)
    );

    if (!overlap) {
      return { start: currentCandidate, end: blockEnd };
    } else {
      currentCandidate = overlap.end + buffer;
    }
  }

  return null;
}

function currentMsShifted(ms: number, tzOffset: number): number {
  return ms - tzOffset * 60 * 1000;
}

function allocateSubtaskSlot(
  durationMs: number,
  deadline: number,
  busyBlocks: { start: number; end: number }[],
  tzOffset: number,
  startTimeSeed: number
): { start: number; end: number } {
  // Strategy 1: Healthy & Optimal
  let res = tryFindSlot(durationMs, deadline, busyBlocks, tzOffset, startTimeSeed, {
    skipSleep: true,
    skipPersonalCare: true
  });
  if (res) return res;

  // Strategy 2: Relaxed Personal Care
  res = tryFindSlot(durationMs, deadline, busyBlocks, tzOffset, startTimeSeed, {
    skipSleep: true,
    skipPersonalCare: false
  });
  if (res) return res;

  // Strategy 3: Urgent (Relax sleep too, respect only busy calendar events)
  res = tryFindSlot(durationMs, deadline, busyBlocks, tzOffset, startTimeSeed, {
    skipSleep: false,
    skipPersonalCare: false
  });
  if (res) return res;

  // Strategy 4: Fallback to avoid scheduling past deadline if there is ANY possible space
  const latestStart = deadline - durationMs;
  const start = Math.max(startTimeSeed, latestStart);
  return { start, end: start + durationMs };
}

function isMeetingTask(taskTitle: string, taskSubject?: string): boolean {
  const titleLower = (taskTitle || '').toLowerCase();
  const subjectLower = (taskSubject || '').toLowerCase();
  const meetingKeywords = ['meeting', 'class', 'seminar', 'webinar', 'appointment', 'interview', 'sync', 'call', 'lecture', 'conference', 'session'];
  return meetingKeywords.some(kw => titleLower.includes(kw) || subjectLower.includes(kw));
}

function smartRescheduleAll(allTasks: Task[], busyEvents: CalendarEvent[], tzOffset: number = 420, newTaskId?: string): Task[] {
  const completedOrArchived = allTasks.filter(t => t.status === 'completed');
  
  // Exclude fixed-type tasks completely from the scheduling slot search and sorting pool
  const fixedPending = allTasks.filter(t => t.status !== 'completed' && t.taskType === 'fixed');
  const pending = allTasks.filter(t => t.status !== 'completed' && t.taskType !== 'fixed');

  const sortedPending = [...pending].sort((a, b) => {
    const priorityA = a.priorityScore || 0;
    const priorityB = b.priorityScore || 0;
    return priorityB - priorityA; // Purely by priorityScore descending
  });

  const fixedBusy: { start: number; end: number }[] = [];

  for (const e of busyEvents) {
    if (!e.summary.startsWith('[LMLS]')) {
      fixedBusy.push({
        start: new Date(e.start).getTime(),
        end: new Date(e.end).getTime()
      });
    }
  }

  for (const t of completedOrArchived) {
    for (const st of t.subtasks) {
      if (st.assignedStart && st.assignedEnd) {
        fixedBusy.push({
          start: new Date(st.assignedStart).getTime(),
          end: new Date(st.assignedEnd).getTime()
        });
      }
    }
  }

  for (const t of sortedPending) {
    for (const st of t.subtasks) {
      if (st.completed && st.assignedStart && st.assignedEnd) {
        fixedBusy.push({
          start: new Date(st.assignedStart).getTime(),
          end: new Date(st.assignedEnd).getTime()
        });
      }
    }
  }

  fixedBusy.sort((a, b) => a.start - b.start);

  for (const task of sortedPending) {
    const incompleteSubtasks = task.subtasks.filter(s => !s.completed);
    if (incompleteSubtasks.length === 0) continue;

    const deadline = task.deadline ? new Date(task.deadline).getTime() : (Date.now() + 7 * 24 * 60 * 60 * 1000);
    const isMeeting = isMeetingTask(task.title, task.subject);
    let searchStart = Date.now() + 10 * 60 * 1000;
    
    if (isMeeting) {
      searchStart = Math.max(searchStart, deadline);
    }

    for (const subtask of incompleteSubtasks) {
      const durationMs = subtask.duration * 60 * 1000;
      const taskDeadline = isMeeting ? (deadline + 7 * 24 * 60 * 60 * 1000) : deadline;
      const slot = allocateSubtaskSlot(durationMs, taskDeadline, fixedBusy, tzOffset, searchStart);

      subtask.assignedStart = new Date(slot.start).toISOString();
      subtask.assignedEnd = new Date(slot.end).toISOString();

      fixedBusy.push({ start: slot.start, end: slot.end });
      fixedBusy.sort((a, b) => a.start - b.start);
      searchStart = slot.end + 5 * 60 * 1000;
    }

    const starts = task.subtasks.map(s => s.assignedStart).filter(Boolean) as string[];
    const ends = task.subtasks.map(s => s.assignedEnd).filter(Boolean) as string[];
    task.scheduledStartTime = starts.length > 0 ? new Date(Math.min(...starts.map(d => new Date(d).getTime()))).toISOString() : undefined;
    task.scheduledEndTime = ends.length > 0 ? new Date(Math.max(...ends.map(d => new Date(d).getTime()))).toISOString() : undefined;
  }

  return [...completedOrArchived, ...fixedPending, ...sortedPending];
}

function scheduleSubtasks(subtasks: Subtask[], deadlineStr: string, busyEvents: CalendarEvent[], tzOffset: number = 420, isMeeting: boolean = false): Subtask[] {
  const deadline = deadlineStr ? new Date(deadlineStr).getTime() : (Date.now() + 7 * 24 * 60 * 60 * 1000);
  let searchStart = Date.now() + 10 * 60 * 1000;
  if (isMeeting) {
    searchStart = Math.max(searchStart, deadline);
  }

  const sortedBusy = [...busyEvents]
    .map(e => ({
      start: new Date(e.start).getTime(),
      end: new Date(e.end).getTime()
    }))
    .sort((a, b) => a.start - b.start);

  const scheduled: Subtask[] = [];

  for (const subtask of subtasks) {
    if (subtask.completed) {
      scheduled.push(subtask);
      continue;
    }
    const durationMs = subtask.duration * 60 * 1000;
    const taskDeadline = isMeeting ? (deadline + 7 * 24 * 60 * 60 * 1000) : deadline;
    const slot = allocateSubtaskSlot(durationMs, taskDeadline, sortedBusy, tzOffset, searchStart);

    subtask.assignedStart = new Date(slot.start).toISOString();
    subtask.assignedEnd = new Date(slot.end).toISOString();

    sortedBusy.push({ start: slot.start, end: slot.end });
    sortedBusy.sort((a, b) => a.start - b.start);
    searchStart = slot.end + 5 * 60 * 1000;

    scheduled.push(subtask);
  }

  return scheduled;
}

// AI Weekly Prep: analyzes upcoming week, free times, and allocates study blocks
app.post('/api/weekly-prep', async (req, res) => {
  const { userPrompt } = req.body;
  if (!userPrompt) {
    return res.status(400).json({ error: 'Please say or type something about what you want to study or do this week.' });
  }

  try {
    const busyEvents = await getCalendarEvents();
    const now = Date.now();
    const upcomingBusyEvents = busyEvents.filter(e => {
      const t = new Date(e.start).getTime();
      return t >= now && t <= now + 7 * 24 * 60 * 60 * 1000;
    });

    const promptText = `You are an elite academic productivity coach.
The user wants to plan their upcoming study or task schedule. Here is what they described:
"${userPrompt}"

Current local time is: ${new Date().toISOString()} (${new Date().toLocaleDateString('en-US', { weekday: 'long' })}).

Here are the user's existing commitments/busy slots in the upcoming 7 days (do not overlap blocks with these):
${upcomingBusyEvents.map(e => `- ${e.summary} (${new Date(e.start).toLocaleDateString('en-US', { weekday: 'short' })}, ${e.start} to ${e.end})`).join('\n')}

Task:
1. Identify the academic subjects or tasks mentioned.
2. Distribute appropriate study or execution sessions for these subjects over the next 7 days in their free gaps.
3. Keep individual blocks healthy and realistic (e.g., 60 to 120 minutes per block), scheduling during active hours (08:00 AM to 09:00 PM).
4. For each study goal or task, assign an importance category ('High', 'Medium', 'Low').
5. Flag those with urgent deadlines or high priority as urgent candidates (isUrgentCandidate: true) so the user can verify.
6. Provide a friendly, motivating, highly scannable introductory sentence ('explanation') of the plan.

Return strictly a JSON object conforming to this exact schema:
{
  "explanation": "Motivating summary of how this schedule organizes their academic week and balances their workload.",
  "tasks": [
    {
      "id": "wp-task-1",
      "subject": "Mathematics",
      "title": "Calculus integration problem sets",
      "estimatedDuration": 120,
      "importance": "High",
      "suggestedDay": "Monday",
      "isUrgentCandidate": true
    }
  ],
  "timeBlocks": [
    {
      "id": "wp-block-1",
      "subject": "Mathematics",
      "title": "Practice Calculus Integrals",
      "date": "2026-06-29",
      "startTime": "14:00",
      "endTime": "16:00",
      "description": "Deep study session on Calculus derivatives and integrals to prep for upcoming deadlines."
    }
  ]
}

Ensure the 'date' field uses YYYY-MM-DD format for calendar dates in the next 7 days.
Only output the raw JSON object without any markdown formatting, fences, or text wrapper.`;

    const response = await generateContentWithRetry({
      model: 'gemini-3.5-flash',
      contents: promptText,
      config: { responseMimeType: 'application/json' }
    });

    const rawOutput = (response.text || '{}').trim();
    console.log('Gemini weekly-prep raw response:', rawOutput);
    let prepPlan = cleanAndParseJSON(rawOutput, null);
    if (!prepPlan) {
      return res.status(500).json({ error: 'Could not generate weekly preparation plan. Please try again with different inputs.' });
    }

    res.json(prepPlan);
  } catch (err: any) {
    console.error('Weekly Prep API error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate weekly preparation plan' });
  }
});

// Apply Weekly Prep: saves confirmed tasks and creates Google Calendar events for study slots
app.post('/api/weekly-prep/apply', async (req, res) => {
  const { tasks, timeBlocks, selectedUrgentTaskIds } = req.body;
  if (!tasks || !timeBlocks) {
    return res.status(400).json({ error: 'tasks and timeBlocks are required' });
  }

  try {
    // Clean up old weekly prep history tasks and calendar events first
    const existingTasks = await getTasks();
    const remainingTasks = existingTasks.filter(t => !t.title.includes('📚 [Prep]'));

    if (isGoogleConnected()) {
      const spreadsheetId = await ensureSpreadsheet();
      if (spreadsheetId) {
        const token = await getAccessToken();
        if (token) {
          const rowData = remainingTasks.map(t => [
            t.id,
            t.title,
            t.deadline,
            JSON.stringify(t.subtasks),
            t.status,
            t.priorityScore.toString(),
            t.lastCalendarEventId || ''
          ]);
          // Clear Tasks sheet
          await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:G500:clear`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` }
          });
          // Write back non-prep tasks
          if (rowData.length > 0) {
            await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2?valueInputOption=USER_ENTERED`, {
              method: 'PUT',
              headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({ values: rowData })
            });
          }
        }
      }
    } else {
      mockTasks.length = 0;
      mockTasks.push(...remainingTasks);
    }

    // Delete old Study Block calendar events
    try {
      const calendarEvents = await getCalendarEvents();
      const prepEvents = calendarEvents.filter(e => e.summary.includes('📚 [Study Block]'));
      for (const ev of prepEvents) {
        await deleteCalendarEvent(ev.id);
      }
    } catch (e) {
      console.error('Failed to clean up old calendar study blocks:', e);
    }

    // 1. Create main tasks
    for (const prepTask of tasks) {
      const isUrgentSelected = selectedUrgentTaskIds.includes(prepTask.id);
      
      const singleSubtask: Subtask = {
        id: `st-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        title: prepTask.title,
        duration: prepTask.estimatedDuration,
        completed: false
      };

      let priorityScore = 30;
      if (isUrgentSelected) {
        priorityScore = 95;
      } else if (prepTask.importance === 'High') {
        priorityScore = 75;
      } else if (prepTask.importance === 'Medium') {
        priorityScore = 50;
      }

      // Deadline associated with the last block for this subject
      const associatedBlocks = timeBlocks.filter((b: any) => b.subject.toLowerCase() === prepTask.subject.toLowerCase());
      let deadlineIso = '';
      if (associatedBlocks.length > 0) {
        // Use the latest block
        const lastBlock = associatedBlocks[associatedBlocks.length - 1];
        deadlineIso = new Date(`${lastBlock.date}T${lastBlock.endTime}:00`).toISOString();
      } else {
        deadlineIso = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
      }

      const newTask: Task = {
        id: `task-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        title: `📚 [Prep] ${prepTask.subject}: ${prepTask.title}`,
        deadline: deadlineIso,
        priorityScore,
        status: 'pending',
        subtasks: [singleSubtask]
      };

      await saveTask(newTask);
    }

    // 2. Create actual calendar events for study time-blocks
    for (const block of timeBlocks) {
      const startIso = new Date(`${block.date}T${block.startTime}:00`).toISOString();
      const endIso = new Date(`${block.date}T${block.endTime}:00`).toISOString();
      await createCalendarEvent(
        `📚 [Study Block] ${block.subject} - ${block.title}`,
        startIso,
        endIso,
        block.description
      );
    }

    res.json({ success: true });
  } catch (err: any) {
    console.error('Apply weekly prep error:', err);
    res.status(500).json({ error: err.message || 'Failed to apply weekly preparation' });
  }
});

// Vite and static files setup
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
