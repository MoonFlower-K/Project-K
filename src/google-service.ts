import fs from 'fs';
import path from 'path';
import { Task, Subtask, CalendarEvent, DraftEmail } from './types.js';

const CREDS_PATH = path.join(process.cwd(), '.google-creds.json');

export interface GoogleCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken?: string;
  accessToken?: string;
  expiryTime?: number; // timestamp ms
  email?: string;
  spreadsheetId?: string;
}

// Global state for credentials
let creds: GoogleCredentials | null = null;

// In-memory fallback database for Demo Mode
export let mockTasks: Task[] = [
  {
    id: 'mock-1',
    title: 'Prep for quarterly board presentation',
    deadline: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // Tomorrow
    priorityScore: 88,
    status: 'pending',
    taskType: 'flexible',
    startedAt: null,
    subtasks: [
      { id: 'ms-1', title: 'Outline key financial accomplishments', duration: 30, completed: true, assignedStart: new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString(), assignedEnd: new Date(Date.now() + 1.5 * 60 * 60 * 1000).toISOString() },
      { id: 'ms-2', title: 'Create slides for growth projections', duration: 45, completed: false, assignedStart: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(), assignedEnd: new Date(Date.now() + 2.75 * 60 * 60 * 1000).toISOString() },
      { id: 'ms-3', title: 'Rehearse delivery and timing', duration: 20, completed: false, assignedStart: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(), assignedEnd: new Date(Date.now() + 3.33 * 60 * 60 * 1000).toISOString() }
    ]
  },
  {
    id: 'mock-2',
    title: 'Finalize client tax audit review',
    deadline: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(), // 3 days
    priorityScore: 54,
    status: 'pending',
    taskType: 'flexible',
    startedAt: null,
    subtasks: [
      { id: 'ms-4', title: 'Scan deduction receipts', duration: 15, completed: false },
      { id: 'ms-5', title: 'Draft response narrative', duration: 30, completed: false }
    ]
  },
  {
    id: 'mock-3',
    title: 'Clean kitchen and prep weekly meals',
    deadline: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(), // 4 hours
    priorityScore: 92,
    status: 'pending',
    taskType: 'flexible',
    startedAt: null,
    subtasks: [
      { id: 'ms-6', title: 'Wash and sanitize countertops', duration: 15, completed: true, assignedStart: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(), assignedEnd: new Date(Date.now() - 0.75 * 60 * 60 * 1000).toISOString() },
      { id: 'ms-7', title: 'Chop veggies and marinate protein', duration: 30, completed: false, assignedStart: new Date(Date.now() + 0.5 * 60 * 60 * 1000).toISOString(), assignedEnd: new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString() }
    ]
  }
];

export let mockCalendarEvents: CalendarEvent[] = [
  {
    id: 'me-flight-1',
    summary: '✈️ Flight UA-284 to San Francisco (SFO)',
    start: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
    end: new Date(Date.now() + 8.5 * 60 * 60 * 1000).toISOString()
  },
  {
    id: 'me-transit-1',
    summary: '🚇 Airport Express Train Transfer',
    start: new Date(Date.now() + 3.8 * 60 * 60 * 1000).toISOString(),
    end: new Date(Date.now() + 4.5 * 60 * 60 * 1000).toISOString()
  },
  {
    id: 'me-hotel-1',
    summary: '🏨 Hotel Check-in: Grand Hyatt Regency',
    start: new Date(Date.now() + 9.5 * 60 * 60 * 1000).toISOString(),
    end: new Date(Date.now() + 10 * 60 * 60 * 1000).toISOString()
  },
  {
    id: 'me-1',
    summary: '👥 Team Sync & Standup',
    start: new Date(Date.now() + 0.5 * 60 * 60 * 1000).toISOString(),
    end: new Date(Date.now() + 1 * 60 * 60 * 1000).toISOString()
  },
  {
    id: 'me-2',
    summary: '🍽️ Quick Lunch & Walk',
    start: new Date(Date.now() + 2.5 * 60 * 60 * 1000).toISOString(),
    end: new Date(Date.now() + 3.2 * 60 * 60 * 1000).toISOString()
  }
];

export let mockDrafts: DraftEmail[] = [];

// Load credentials from file
export function loadCredentials(): GoogleCredentials | null {
  if (creds) return creds;
  try {
    if (fs.existsSync(CREDS_PATH)) {
      const raw = fs.readFileSync(CREDS_PATH, 'utf-8');
      creds = JSON.parse(raw);
      console.log('Google credentials loaded successfully.');
      return creds;
    }
  } catch (err) {
    console.error('Error loading Google credentials:', err);
  }
  return null;
}

// Save credentials to file
export function saveCredentials(newCreds: Partial<GoogleCredentials>) {
  try {
    const current = loadCredentials() || { clientId: '', clientSecret: '' };
    creds = { ...current, ...newCreds };
    fs.writeFileSync(CREDS_PATH, JSON.stringify(creds, null, 2), 'utf-8');
    console.log('Google credentials saved successfully.');
  } catch (err) {
    console.error('Error saving Google credentials:', err);
  }
}

// Check if credentials and tokens are fully configured
export function isGoogleConnected(): boolean {
  const c = loadCredentials();
  return !!(c && c.clientId && c.clientSecret && c.refreshToken);
}

// Fetch active access token, refreshing if expired
export async function getAccessToken(): Promise<string | null> {
  const c = loadCredentials();
  if (!c || !c.clientId || !c.clientSecret || !c.refreshToken) {
    return null;
  }

  // If token exists and is not expired (with 1 min buffer)
  if (c.accessToken && c.expiryTime && c.expiryTime > Date.now() + 60000) {
    return c.accessToken;
  }

  // Refresh token
  console.log('Refreshing Google Access Token...');
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: c.clientId,
        client_secret: c.clientSecret,
        refresh_token: c.refreshToken,
        grant_type: 'refresh_token',
      }).toString()
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Failed to refresh access token:', errText);
      return null;
    }

    const data = await res.json();
    const accessToken = data.access_token;
    const expiresIn = data.expires_in; // seconds
    const expiryTime = Date.now() + expiresIn * 1000;

    saveCredentials({
      accessToken,
      expiryTime
    });

    return accessToken;
  } catch (err) {
    console.error('Exception refreshing access token:', err);
    return null;
  }
}

// Helper to fetch Google User Info
export async function fetchGoogleUserInfo(token: string): Promise<string> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      const data = await res.json();
      return data.email || 'Connected Account';
    }
  } catch (e) {
    console.error('Failed to fetch user email:', e);
  }
  return 'Connected Account';
}

// ==========================================
// GOOGLE SHEETS API
// ==========================================

export async function ensureSpreadsheet(): Promise<string | null> {
  const c = loadCredentials();
  if (!c) return null;
  if (c.spreadsheetId) return c.spreadsheetId;

  const token = await getAccessToken();
  if (!token) return null;

  try {
    // 1. Search for existing file on Google Drive
    console.log('Searching for existing Google Sheet...');
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        "name = 'Last-Minute Life Saver Tasks' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false"
      )}`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );

    if (searchRes.ok) {
      const searchData = await searchRes.json();
      if (searchData.files && searchData.files.length > 0) {
        const id = searchData.files[0].id;
        saveCredentials({ spreadsheetId: id });
        console.log(`Found existing Google Sheet ID: ${id}`);
        return id;
      }
    }

    // 2. Create a new Spreadsheet
    console.log('Creating new Google Sheet...');
    const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        properties: {
          title: 'Last-Minute Life Saver Tasks'
        },
        sheets: [
          {
            properties: {
              title: 'Tasks'
            }
          }
        ]
      })
    });

    if (!createRes.ok) {
      throw new Error(`Failed to create spreadsheet: ${await createRes.text()}`);
    }

    const sheetData = await createRes.json();
    const spreadsheetId = sheetData.spreadsheetId;

    // 3. Initialize headers
    const headers = [
      'task_id',
      'title',
      'deadline',
      'subtasks', // JSON string
      'status',
      'priority_score',
      'last_calendar_event_id',
      'subject',
      'attachment_name',
      'ai_notes',
      'reminder_lead_time',
      'drafts',
      'scheduled_start_time',
      'scheduled_end_time',
      'task_type',
      'started_at'
    ];

    await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A1:P1?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          values: [headers]
        })
      }
    );

    saveCredentials({ spreadsheetId });
    console.log(`Created and initialized new Google Sheet ID: ${spreadsheetId}`);
    return spreadsheetId;
  } catch (err) {
    console.error('Error in ensureSpreadsheet:', err);
    return null;
  }
}

// Read tasks from sheet
export async function getTasks(): Promise<Task[]> {
  if (!isGoogleConnected()) {
    return mockTasks;
  }

  const spreadsheetId = await ensureSpreadsheet();
  if (!spreadsheetId) return mockTasks;

  const token = await getAccessToken();
  if (!token) return mockTasks;

  try {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:P500`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );

    if (!res.ok) {
      console.error('Error reading sheet:', await res.text());
      return mockTasks;
    }

    const data = await res.json();
    if (!data.values || data.values.length === 0) {
      return [];
    }

    const tasks: Task[] = data.values.map((row: any) => {
      let subtasks: Subtask[] = [];
      try {
        subtasks = JSON.parse(row[3] || '[]');
      } catch (e) {
        console.error('Failed to parse subtasks JSON for row:', row);
      }

      let parsedDrafts: string[] | undefined = undefined;
      try {
        if (row[11]) {
          parsedDrafts = JSON.parse(row[11]);
        }
      } catch (e) {}

      return {
        id: row[0] || '',
        title: row[1] || '',
        deadline: row[2] || '',
        subtasks,
        status: (row[4] || 'pending') as 'pending' | 'completed',
        priorityScore: parseInt(row[5] || '0', 10),
        lastCalendarEventId: row[6] || undefined,
        subject: row[7] || undefined,
        attachmentName: row[8] || undefined,
        aiNotes: row[9] || undefined,
        reminderLeadTime: row[10] ? parseInt(row[10], 10) : undefined,
        drafts: parsedDrafts,
        scheduledStartTime: row[12] || undefined,
        scheduledEndTime: row[13] || undefined,
        taskType: (row[14] || 'flexible') as 'flexible' | 'fixed',
        startedAt: row[15] || null
      };
    });

    // Also sync mockTasks for local caching/fallback
    mockTasks.length = 0;
    mockTasks.push(...tasks);
    return tasks;
  } catch (err) {
    console.error('Failed to get tasks from Google Sheets:', err);
    return mockTasks;
  }
}

// Add or update task in sheet
export async function saveTask(task: Task): Promise<void> {
  // Update in-memory fallback
  const idx = mockTasks.findIndex(t => t.id === task.id);
  if (idx >= 0) {
    mockTasks[idx] = task;
  } else {
    mockTasks.push(task);
  }

  if (!isGoogleConnected()) {
    return;
  }

  const spreadsheetId = await ensureSpreadsheet();
  if (!spreadsheetId) return;

  const token = await getAccessToken();
  if (!token) return;

  try {
    // Read current tasks to check if it exists
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:P500`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );

    const data = res.ok ? await res.json() : { values: [] };
    const rows = data.values || [];
    const existingRowIdx = rows.findIndex((row: any) => row[0] === task.id);

    const rowData = [
      task.id,
      task.title,
      task.deadline,
      JSON.stringify(task.subtasks),
      task.status,
      task.priorityScore.toString(),
      task.lastCalendarEventId || '',
      task.subject || '',
      task.attachmentName || '',
      task.aiNotes || '',
      task.reminderLeadTime !== undefined ? task.reminderLeadTime.toString() : '',
      task.drafts ? JSON.stringify(task.drafts) : '',
      task.scheduledStartTime || '',
      task.scheduledEndTime || '',
      task.taskType || 'flexible',
      task.startedAt || ''
    ];

    if (existingRowIdx >= 0) {
      // Update existing row
      const sheetRowNumber = existingRowIdx + 2; // +2 because 1-indexed and header row
      console.log(`Updating existing row ${sheetRowNumber} for task ${task.id}...`);
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A${sheetRowNumber}:P${sheetRowNumber}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            values: [rowData]
          })
        }
      );
    } else {
      // Append new row
      console.log(`Appending new row for task ${task.id}...`);
      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/Tasks!A2:P2:append?valueInputOption=USER_ENTERED`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            range: 'Tasks!A2:P2',
            majorDimension: 'ROWS',
            values: [rowData]
          })
        }
      );
    }
  } catch (err) {
    console.error('Failed to save task to Google Sheet:', err);
  }
}

// ==========================================
// GOOGLE CALENDAR API
// ==========================================

// Get upcoming events
export async function getCalendarEvents(): Promise<CalendarEvent[]> {
  if (!isGoogleConnected()) {
    // Return mock events filter/sort
    return mockCalendarEvents.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  }

  const token = await getAccessToken();
  if (!token) return mockCalendarEvents;

  try {
    const timeMin = new Date().toISOString();
    const timeMax = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // next 7 days

    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
        timeMin
      )}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime`,
      {
        headers: { Authorization: `Bearer ${token}` }
      }
    );

    if (!res.ok) {
      console.error('Failed to list calendar events:', await res.text());
      return mockCalendarEvents;
    }

    const data = await res.json();
    const events: CalendarEvent[] = (data.items || []).map((e: any) => ({
      id: e.id,
      summary: e.summary || 'Busy Slot',
      start: e.start.dateTime || e.start.date,
      end: e.end.dateTime || e.end.date
    }));

    return events;
  } catch (err) {
    console.error('Failed to get calendar events:', err);
    return mockCalendarEvents;
  }
}

// Create Calendar Event for subtask
export async function createCalendarEvent(
  title: string,
  start: string,
  end: string,
  description: string
): Promise<string> {
  if (!isGoogleConnected()) {
    const mockId = `mock-event-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const newEvent: CalendarEvent = {
      id: mockId,
      summary: title,
      start,
      end
    };
    mockCalendarEvents.push(newEvent);
    return mockId;
  }

  const token = await getAccessToken();
  if (!token) throw new Error('Google authorization missing');

  try {
    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        summary: title,
        description,
        start: { dateTime: start },
        end: { dateTime: end }
      })
    });

    if (!res.ok) {
      throw new Error(`Failed to create calendar event: ${await res.text()}`);
    }

    const data = await res.json();
    return data.id;
  } catch (err) {
    console.error('Failed to create calendar event:', err);
    throw err;
  }
}

// Delete Calendar Event
export async function deleteCalendarEvent(eventId: string): Promise<void> {
  if (!isGoogleConnected()) {
    mockCalendarEvents = mockCalendarEvents.filter(e => e.id !== eventId);
    return;
  }

  const token = await getAccessToken();
  if (!token) return;

  try {
    await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    });
  } catch (err) {
    console.error(`Failed to delete calendar event ${eventId}:`, err);
  }
}

// ==========================================
// GMAIL API DRAFTS
// ==========================================

export async function createGmailDraft(draft: DraftEmail): Promise<void> {
  // Update in-memory fallback
  mockDrafts.push(draft);

  if (!isGoogleConnected()) {
    console.log('Created mock draft in Demo Mode');
    return;
  }

  const token = await getAccessToken();
  if (!token) return;

  try {
    // Generate simple RFC822 mail raw content
    const toHeader = draft.to ? `To: ${draft.to}\r\n` : '';
    const emailContent = [
      toHeader,
      `Subject: ${draft.subject}\r\n`,
      'Content-Type: text/plain; charset="UTF-8"\r\n\r\n',
      draft.body
    ].join('');

    // Base64url encode the message
    const base64Safe = Buffer.from(emailContent)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const res = await fetch('https://www.googleapis.com/gmail/v1/users/me/drafts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: {
          raw: base64Safe
        }
      })
    });

    if (!res.ok) {
      console.error('Failed to create Gmail Draft:', await res.text());
    } else {
      console.log('Gmail Draft created successfully in Connected Mode');
    }
  } catch (err) {
    console.error('Failed to create Gmail Draft:', err);
  }
}
